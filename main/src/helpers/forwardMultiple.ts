import type { Logger } from 'log4js';
import { Button } from 'telegram/tl/custom/button';
import type { ForwardMessage } from '../client/QQClient';
import type { Pair } from '../models/Pair';
import db from '../models/db';
import env from '../models/env';
import helper from './forwardHelper';
import posthog from '../models/posthog';
import axios from 'axios';
import { md5Hex } from '../utils/hashing';
import { getForwardViewerUrl, getInstantViewUrl } from '../utils/forwardViewer';

export async function prepareForwardMultiple(
  pair: Pair,
  record: { readonly resId: string; readonly fileName?: string; readonly messages?: ForwardMessage[] },
  log: Logger,
) {
  let messages = record.messages;
  let message = '';
  const buttons: ReturnType<typeof Button.url>[] = [];
  if (!messages) {
    try {
      messages = await pair.qq.getForwardMsg(record.resId, record.fileName);
    }
    catch (error) {
      if (!(error instanceof Error)) throw error;
      posthog.capture('转发多条消息（无法获取）', { error });
      message = '[<i>转发多条消息（无法获取）</i>]';
    }
  }
  if (messages) message = helper.generateForwardBrief(messages);

  if (env.WEB_ENDPOINT) {
    const entry = await db.forwardMultiple.create({
      data: { resId: record.resId, fileName: record.fileName, fromPairId: pair.dbId },
    });
    buttons.push(Button.url('📃查看', getForwardViewerUrl(entry.id)));
    const instantViewUrl = getInstantViewUrl(entry.id);
    if (instantViewUrl) buttons.push(Button.url('即时预览', instantViewUrl));
  }
  else if (env.CRV_API) {
    if (!message) return { message, buttons };
    const hash = md5Hex(record.resId);
    buttons.push(Button.url('📃查看', getForwardViewerUrl(hash)));
    axios.post(`${env.CRV_API}/add`, {
      auth: env.CRV_KEY,
      key: hash,
      data: messages,
    })
      .then(data => log.trace('上传消息记录到 Cloudflare', data.data))
      .catch(error => {
        if (!(error instanceof Error)) throw error;
        log.error('上传消息记录到 Cloudflare 失败', error);
        posthog.capture('上传消息记录到 Cloudflare 失败', { error });
      });
  }
  else {
    message = '[<i>转发多条消息（未配置）</i>]';
  }
  return { message, buttons };
}
