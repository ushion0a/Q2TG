import { Elysia, NotFoundError, t } from 'elysia';
import db from '../../models/db';
import { Pair } from '../../models/Pair';
import processNestedForward from '../../utils/processNestedForward';
import type { ForwardMessage } from '../../client/QQClient';
import { renderForwardRecord } from '../../helpers/forwardRecord';

const forwardCache = new Map<string, ForwardMessage[]>();
const recordRequest = t.Object({ uuid: t.String({ format: 'uuid' }) });

async function getForwardMessages(uuid: string) {
  const cached = forwardCache.get(uuid);
  if (cached) return cached;
  const data = await db.forwardMultiple.findFirst({ where: { id: uuid } });
  if (!data) throw new NotFoundError('聊天记录不存在');
  const pair = Pair.getByDbId(data.fromPairId);
  if (!pair) throw new NotFoundError('聊天记录所属会话未连接');
  const messages = await pair.qq.getForwardMsg(data.resId, data.fileName);
  await processNestedForward(messages, data.fromPairId);
  forwardCache.set(uuid, messages);

  setTimeout(() => forwardCache.delete(uuid), 1000 * 60).unref();
  return messages;
}

let app = new Elysia()
  .get('/forward/:uuid', async ({ params }) => {
    const messages = await getForwardMessages(params.uuid);
    return new Response(await renderForwardRecord(params.uuid, messages), {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; img-src http: https:; media-src http: https:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
        'referrer-policy': 'no-referrer',
        'x-robots-tag': 'noindex, nofollow',
      },
    });
  }, {
    params: recordRequest,
  })
  .post('/Q2tgServlet/GetForwardMultipleMessageApi', ({ body }: { body: typeof recordRequest.static }) => getForwardMessages(body.uuid), {
    body: recordRequest,
  });

export default app;
