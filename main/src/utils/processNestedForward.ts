import { ForwardMessage } from '../client/QQClient';
import forwardHelper from '../helpers/forwardHelper';
import db from '../models/db';

export default async (messages: ForwardMessage[], fromPairId: number) => {
  for (const message of messages) {
    for (const [index, elem] of message.message.entries()) {
      if (elem.type !== 'json' && elem.type !== 'forward') continue;
      const parsed = elem.type === 'forward'
        ? { type: 'forward', resId: elem.id, fileName: '' }
        : forwardHelper.processJson(elem.data);
      if (parsed.type !== 'forward') continue;
      let entity = await db.forwardMultiple.findFirst({ where: { resId: parsed.resId, fromPairId } });
      if (!entity) {
        entity = await db.forwardMultiple.create({
          data: {
            resId: parsed.resId,
            fileName: parsed.fileName,
            fromPairId,
          },
        });
      }
      message.message[index] = { type: 'json', data: JSON.stringify({ type: 'forward', uuid: entity.id }) };
    }
  }
}
