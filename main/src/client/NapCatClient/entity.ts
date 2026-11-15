import { Friend, MessageRet, QQEntity, QQUser, Quotable, Sendable, SendableElem } from '../QQClient';
import { NapCatClient } from './client';
import { messageElemToNapCatSendable, napCatForwardMultiple } from './convert';
import { getLogger, Logger } from 'log4js';
import posthog from '../../models/posthog';
import type { Send } from 'node-napcat-ts';
import { FileResult } from 'tmp-promise';

const createSpoilerExtra = (chain: Sendable) => {
  if (!Array.isArray(chain)) throw new Error('喵喵喵？（!Array.isArray(chain)）');
  const rChain = chain.filter(it => typeof it === 'object' && it.type === 'node');
  return {
    prompt: '[Spoiler 图片]',
    summary: 'Powered by Q2TG',
    source: `${rChain[0]?.nickname || 'Q2TG'}:`,
  };
};

export abstract class NapCatEntity implements QQEntity {
  protected logger: Logger;

  protected constructor(public readonly client: NapCatClient) {
    this.logger = getLogger('NapCatEntity');
  }

  abstract dm: boolean;

  async getForwardMsg(resid: string, fileName?: string) {
    const data = await this.client.callApi('get_forward_msg', { message_id: resid });
    return napCatForwardMultiple(data.messages);
  }

  async getVideoUrl(fid: string, md5?: string | Buffer): Promise<string> {
    return fid;
  }

  async recallMsg(paramOrMessageId: number, rand?: number, timeOrPktNum?: number): Promise<boolean> {
    try {
      await this.client.callApi('delete_msg', { message_id: paramOrMessageId });
      return true;
    }
    catch (e) {
      this.logger.error('消息撤回失败', e);
      posthog.capture('NapCat 消息撤回失败', { error: e });
      return false;
    }
  }

  protected abstract sendMsgImpl(message: Send[keyof Send][], extra?: Record<string, any>): Promise<MessageRet>;

  async sendMsg(content: Sendable, source?: Quotable, isSpoiler?: boolean): Promise<MessageRet> {
    if (!Array.isArray(content)) {
      content = [content];
    }
    content = content.map(it => {
      if (typeof it === 'string') {
        return { type: 'text', text: it };
      }
      return it;
    });

    const tmpFiles: FileResult[] = [];
    try {
      let message: Send[keyof Send][] = [];
      for (const item of content) {
        const { elem, tempFiles } = await messageElemToNapCatSendable(item as SendableElem);
        tmpFiles.push(...tempFiles);
        message.push(elem);
      }
      if (!message.length) throw new Error('不能发送空消息');
      const isForward = message.some(elem => elem.type === 'node');
      if (isForward) {
        message = message.map(elem => {
          if (elem.type === 'node') return elem;
          const node = {
            type: 'node' as const,
            data: { user_id: this.client.uin, nickname: this.client.nickname, content: [elem] },
          };
          return node;
        });
      }
      if (source) {
        const reply: Send['reply'] = { type: 'reply', data: { id: source.seq.toString() } };
        const first = message[0];
        if (isForward && first.type === 'node' && 'content' in first.data) {
          first.data.content.unshift(reply);
        }
        else {
          message.unshift(reply);
        }
      }
      return await this.sendMsgImpl(message, isSpoiler && isForward ? createSpoilerExtra(content) : {});
    }
    finally {
      await Promise.all(tmpFiles.map(file => file.cleanup()));
    }
  }

  // 文件会被下载，返回的是绝对路径
  async getFileUrl(fid: string): Promise<string> {
    const data = await this.client.callApi('get_file', { file_id: fid });
    return data.file;
  }
}

export abstract class NapCatUser extends NapCatEntity implements QQUser {
  public readonly dm = true;
  nickname: string;

  protected constructor(client: NapCatClient,
                        public readonly uin: number) {
    super(client);
  }

  protected async sendMsgImpl(message: Send[keyof Send][], extra = {}): Promise<MessageRet> {
    const nodes = message.filter(elem => elem.type === 'node');
    const data = nodes.length === message.length
      ? await this.client.callApi('send_private_forward_msg', { user_id: this.uin, messages: nodes, ...extra })
      : await this.client.callApi('send_private_msg', { user_id: this.uin, message, ...extra });
    return {
      message_id: data.message_id.toString(),
      seq: data.message_id,
      time: Date.now() / 1000,
      rand: 0,
    };
  }

  async poke(self?: boolean): Promise<boolean> {
    if (self) {
      throw new Error('NapCat 不支持自己戳自己');
    }
    try {
      await this.client.callApi('friend_poke', { user_id: this.uin });
      return true;
    }
    catch (e) {
      this.logger.error('戳一戳失败', e);
      posthog.capture('NapCat 戳一戳失败', { error: e });
      return false;
    }
  }
}

export class NapCatFriend extends NapCatUser implements Friend {
  remark: string;

  private constructor(client: NapCatClient, uid: number) {
    super(client, uid);
  }

  public static async create(client: NapCatClient, uid: number): Promise<NapCatFriend> {
    const instance = new this(client, uid);
    await instance.renew();
    return instance;
  }

  public static createExisted(client: NapCatClient, info: { nickname: string, remark: string, uid: number }) {
    const instance = new this(client, info.uid);
    instance.nickname = info.nickname;
    instance.remark = info.remark;
    return instance;
  }

  async renew() {
    const data = await this.client.callApi('get_stranger_info', { user_id: this.uin });
    this.nickname = data.nickname;
    this.remark = data.remark;
    return data;
  }

  async sendFile(file: string, filename: string): Promise<string> {
    await this.client.callApi('upload_private_file', {
      user_id: this.uin,
      file,
      name: filename,
    });
    return filename;
  }
}
