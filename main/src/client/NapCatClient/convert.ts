import type { Receive, Send } from 'node-napcat-ts';
import { FaceElem, ForwardMessage, ImageElem, MessageElem, SendableElem } from '../QQClient';
import { file as createTempFileBase, FileResult } from 'tmp-promise';
import fsP from 'fs/promises';
import env from '../../models/env';
import fs from 'fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const createTempFile = (options: Parameters<typeof createTempFileBase>[0] = {}) => createTempFileBase({
  tmpdir: env.CACHE_DIR,
  ...options,
});

export const messageElemToNapCatSendable = async (elem: SendableElem): Promise<{ elem: Send[keyof Send], tempFiles: FileResult[] }> => {
  const noTmp = (elem: Send[keyof Send]) => ({
    elem,
    tempFiles: [],
  });
  switch (elem.type) {
    case 'at':
    case 'text':
    case 'face':
      return noTmp({
        type: elem.type,
        data: elem,
      } as any);
    case 'rps':
    case 'dice':
      return noTmp({
        type: elem.type,
        data: {
          result: elem.id,
        },
      });
    case 'image':
    case 'record':
    case 'video': {
      const tempFiles: FileResult[] = [];
      let mediaFile = elem.file;
      try {
        if (Buffer.isBuffer(mediaFile)) {
          const file = await createTempFile({ postfix: '.tmp' });
          tempFiles.push(file);
          await fsP.writeFile(file.path, mediaFile);
          mediaFile = file.path;
        }
        else if (mediaFile instanceof Readable) {
          const file = await createTempFile({ postfix: '.tmp' });
          tempFiles.push(file);
          await pipeline(mediaFile, fs.createWriteStream(file.path));
          mediaFile = file.path;
        }
        if (!/^(https?|file):\/\//.test(mediaFile) && mediaFile.startsWith('/')) {
          mediaFile = `file://${mediaFile}`;
        }
        return {
          elem: {
            type: elem.type,
            data: {
              ...elem,
              file: mediaFile,
              summary: ('brief' in elem && elem.brief) || env.IMAGE_SUMMARY || (`[Q2TG ${elem.type}]`),
              name: elem.type,
              sub_type: ('asface' in elem && elem.asface) ? 7 : 0,
            },
          } as any,
          tempFiles,
        };
      }
      catch (error) {
        await Promise.all(tempFiles.map(file => file.cleanup()));
        throw error;
      }
    }
    case 'node': {
      let message = elem.message;
      if (!Array.isArray(message)) {
        message = [message];
      }
      const tempFiles: FileResult[] = [];
      try {
        const content: Send[keyof Send][] = [];
        for (const item of message) {
          const converted = await messageElemToNapCatSendable(typeof item === 'string' ? { type: 'text', text: item } : item);
          content.push(converted.elem);
          tempFiles.push(...converted.tempFiles);
        }
        const node = {
          type: 'node',
          data: {
            user_id: elem.user_id,
            nickname: elem.nickname,
            content,
          },
        } as const;
        return { elem: node, tempFiles };
      }
      catch (error) {
        await Promise.all(tempFiles.map(file => file.cleanup()));
        throw error;
      }
    }
    case 'sface':
    default:
      throw new Error('不支持此元素');
  }
};

export type NapCatForwardElem = {
  type: 'forward',
  id: string,
  content: ForwardMessage[],
}

export type FaceElemEx = FaceElem & {
  resultId?: string,
  chainCount?: number,
}

export type ImageElemEx = ImageElem & {
  brief?: string,
}

export type OneBotForwardMessage = {
  message_type?: string;
  group_id?: number;
  sender: { user_id: number; nickname: string; card?: string };
  time: number;
  message_id?: number;
  raw_message?: string;
  content?: OneBotReceive[];
  message?: OneBotReceive[];
};

export type OneBotReceive = Exclude<Receive[keyof Receive], { type: 'forward' | 'mface' }> | {
  type: 'forward';
  data: { id: string | number; content?: OneBotForwardMessage[] };
} | {
  type: 'mface';
  data: { url: string };
};

export const napCatReceiveToMessageElem = (data: OneBotReceive): MessageElem | NapCatForwardElem | FaceElemEx => {
  switch (data.type) {
    case 'text':
    case 'face':
    case 'image':
    case 'record':
    case 'json':
    case 'markdown':
      return {
        ...data.data,
        type: data.type,
        asface: 'sub_type' in data.data && parseInt(data.data.sub_type) > 0,
      } as any;
    case 'mface':
      return {
        type: 'image',
        url: data.data.url,
        file: data.data.url,
      };
    case 'at':
      const qqNum = Number(data.data.qq);
      return {
        type: data.type,
        qq: isNaN(qqNum) ? data.data.qq as any : qqNum,
      };
    case 'file':
      return {
        ...data.data,
        type: 'file',
        duration: 0,
        name: data.data.file,
        fid: data.data.file_id,
        size: Number(data.data.file_size),
        md5: '',
      };
    case 'video':
      return {
        type: data.type,
        // 我们不需要 fileId，直接能拿到 url，url 进 getVideoUrl 转一圈拿回来自己，保持兼容性
        fid: data.data.url,
        file: data.data.url,
      };
    case 'dice':
    case 'rps':
      return {
        id: Number(data.data.result),
        type: data.type,
      };
    case 'forward':
      return {
        type: 'forward',
        id: String(data.data.id),
        content: data.data.content === undefined ? undefined : napCatForwardMultiple(data.data.content),
      };
    case 'reply':
      return {
        type: 'reply',
        id: data.data.id,
      };
    default:
      throw new Error('不支持此元素');
  }
};

export const napCatForwardMultiple = (messages: OneBotForwardMessage[]): ForwardMessage[] => {
  if (!Array.isArray(messages)) throw new Error('OneBot 合并转发 messages 必须是数组');
  return messages.map(item => {
    const content = item.content ?? item.message;
    if (!Array.isArray(content)) throw new Error('OneBot 合并转发节点缺少 content/message 数组');
    const message = content.map(napCatReceiveToMessageElem);
    return {
      group_id: item.group_id,
      nickname: item.sender.card || item.sender.nickname,
      time: item.time,
      user_id: item.sender.user_id,
      seq: item.message_id ?? 0,
      raw_message: item.raw_message ?? message.filter(elem => elem.type === 'text').map(elem => elem.text).join(''),
      message,
    };
  });
};
