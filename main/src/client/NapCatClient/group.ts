import { Group, GroupFs, GroupMember, MessageRet, UserProfile } from '../QQClient';
import type { Send, WSSendReturn } from 'node-napcat-ts';
import type { NapCatClient } from './client';
import { NapCatEntity, NapCatUser } from './entity';
import { getLogger } from 'log4js';
import posthog from '../../models/posthog';
import z from 'zod';

class NapCatGFS implements GroupFs {
  public constructor(private client: NapCatClient, private gid: number) {
  }

  async upload(file: string | Buffer | Uint8Array, pid?: string, name?: string, callback?: (percentage: string) => void) {
    if (typeof file !== 'string') {
      throw new Error('TODO');
    }
    return await this.client.callApi('upload_group_file', {
      group_id: this.gid,
      file,
      name,
      folder_id: pid,
    });
  }
}

export class NapCatGroup extends NapCatEntity implements Group {
  readonly dm = false;
  name: string;
  fs: GroupFs;

  is_owner = false;
  is_admin = false;

  private constructor(client: NapCatClient,
                      public readonly gid: number) {
    super(client);
    this.logger = getLogger(`NapCatGroup - ${client.id} - ${gid}`);
    this.fs = new NapCatGFS(client, gid);
  }

  public static async create(client: NapCatClient, gid: number) {
    const instance = new this(client, gid);
    await instance.renew();
    return instance;
  }

  public static createExisted(client: NapCatClient, info: { gid: number, name: string }) {
    const instance = new this(client, info.gid);
    instance.name = info.name;
    return instance;
  }

  async renew() {
    const data = await this.client.callApi('get_group_info', { group_id: this.gid });
    this.name = data.group_name;
    const memberData = await this.client.callApi('get_group_member_info', {
      group_id: this.gid,
      user_id: this.client.uin,
    });
    this.is_owner = memberData.role === 'owner';
    this.is_admin = memberData.role === 'admin';
    return data;
  }

  protected async sendMsgImpl(message: Send[keyof Send][], extra = {}): Promise<MessageRet> {
    const nodes = message.filter(elem => elem.type === 'node');
    const data = nodes.length === message.length
      ? await this.client.callApi('send_group_forward_msg', { group_id: this.gid, messages: nodes, ...extra })
      : await this.client.callApi('send_group_msg', { group_id: this.gid, message, ...extra });
    return {
      message_id: data.message_id.toString(),
      seq: data.message_id,
      time: Date.now() / 1000,
      rand: 0,
    };
  }

  pickMember(uid: number, strict?: boolean): GroupMember {
    return new NapCatGroupMember(this.client, this.gid, uid);
  }

  async muteMember(uid: number, duration = 600): Promise<void> {
    await this.client.callApi('set_group_ban', {
      group_id: this.gid,
      user_id: uid,
      duration: duration,
    });
  }

  async setCard(uid: number, card?: string): Promise<boolean> {
    try {
      await this.client.callApi('set_group_card', {
        group_id: this.gid,
        user_id: uid,
        card: card,
      });
      return true;
    }
    catch (e) {
      this.logger.error('设置群名片失败', e);
      posthog.capture('NapCat 设置群名片失败', { error: e });
      return false;
    }
  }

  async getAllMemberInfo() {
    return await this.client.callApi('get_group_member_list', { group_id: this.gid }) as unknown as WSSendReturn['get_group_member_info'][];
  }

  async announce(content: string): Promise<unknown> {
    return await this.client.callApi('_send_group_notice', {
      group_id: this.gid,
      content,
    });
  }

  async pokeMember(uid: number): Promise<boolean> {
    try {
      await this.client.callApi('group_poke', {
        group_id: this.gid,
        user_id: uid,
      });
      return true;
    }
    catch (e) {
      this.logger.error('戳一戳失败', e);
      posthog.capture('NapCat 戳一戳失败', { error: e });
      return false;
    }
  }

  override async getFileUrl(fid: string): Promise<string> {
    const data = await this.client.callApi('get_group_file_url', { group_id: this.gid, file_id: fid });
    return data.url;
  }
}

export class NapCatGroupMember extends NapCatUser implements GroupMember {
  public constructor(client: NapCatClient,
                     public readonly gid: number,
                     uid: number) {
    super(client, uid);
  }

  async renew() {
    return await this.client.callApi('get_group_member_info', {
      group_id: this.gid,
      user_id: this.uin,
    });
  }

  async getProfile(): Promise<UserProfile> {
    const info = z.object({
      birthday_year: z.number().optional(),
      birthday_month: z.number().optional(),
      birthday_day: z.number().optional(),
      eMail: z.string().optional(),
      nickname: z.string(),
      city: z.string().optional(),
      qid: z.string().optional(),
      country: z.string().optional(),
      province: z.string().optional(),
      regTime: z.union([z.number(), z.string()]).optional(),
      detail: z.object({
        commonExt: z.object({
          city: z.string().optional(),
          country: z.string().optional(),
          province: z.string().optional(),
          regTime: z.union([z.number(), z.string()]).optional(),
        }).optional(),
      }).optional(),
    }).parse(await this.client.callApi('get_stranger_info', { user_id: this.uin }));
    const city = info.city || info.detail?.commonExt?.city;
    return {
      ...(info.birthday_year && info.birthday_month && info.birthday_day
        ? { birthday: [info.birthday_year, info.birthday_month, info.birthday_day] }
        : {}),
      ...(info.eMail ? { email: info.eMail } : {}),
      nickname: info.nickname,
      ...(city ? { city } : {}),
      ...(info.qid ? { QID: info.qid } : {}),
      country: info.country || info.detail?.commonExt?.country || '',
      province: info.province || info.detail?.commonExt?.province || '',
      signature: '',
      regTimestamp: info.regTime || info.detail?.commonExt?.regTime || '',
    };
  }
}
