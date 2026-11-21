import { Html } from '@elysiajs/html';
import { format } from 'date-fns';
import z from 'zod';
import { URL } from 'node:url';
import type { ForwardMessage, MessageElem } from '../client/QQClient';
import { getForwardViewerUrl, getInstantViewUrl } from '../utils/forwardViewer';

const forwardReference = z.object({ type: z.literal('forward'), uuid: z.string().uuid() });

function httpUrl(value: string | undefined) {
  if (!value) return;
  const url = URL.parse(value);
  if (url?.protocol === 'https:' || url?.protocol === 'http:') return url.href;
}

function textParagraph(text: string) {
  return <p>{text.split(/\r?\n/).map((line, index) =>
    <>{index > 0 && <br/>}<span safe>{line}</span></>)}</p>;
}

function renderElement(element: MessageElem): JSX.Element {
  switch (element.type) {
    case 'text':
      return textParagraph(element.text);
    case 'markdown':
      return textParagraph(element.content);
    case 'at':
      return textParagraph(element.text || `@${element.qq}`);
    case 'face':
    case 'sface':
    case 'bface':
    case 'rps':
    case 'dice':
      return textParagraph(element.text || `[表情 ${element.id}]`);
    case 'image':
    case 'flash': {
      const src = httpUrl(element.url || (typeof element.file === 'string' ? element.file : undefined));
      return src ? <figure><img src={src} alt="聊天记录中的图片"/></figure> : textParagraph('[图片地址不可用，请查看原记录]');
    }
    case 'video':
    case 'record': {
      const src = httpUrl(element.url || (typeof element.file === 'string' ? element.file : undefined));
      if (!src) return textParagraph(element.type === 'video' ? '[视频，请查看原记录]' : '[语音，请查看原记录]');
      return element.type === 'video'
        ? <video src={src} controls/>
        : <audio src={src} controls="controls"/>;
    }
    case 'file':
      return textParagraph(`[文件] ${element.name}（${element.size} 字节）`);
    case 'json': {
      try {
        const data: unknown = JSON.parse(element.data);
        const reference = forwardReference.safeParse(data);
        if (reference.success) {
          return <p><a href={getInstantViewUrl(reference.data.uuid) || getForwardViewerUrl(reference.data.uuid)}>查看嵌套聊天记录</a></p>;
        }
      }
      catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
      return <pre safe>{element.data}</pre>;
    }
    case 'xml':
      return <pre safe>{element.data}</pre>;
    case 'share': {
      const href = httpUrl(element.url);
      return <p>{href
        ? <a href={href} safe>{element.title || element.url}</a>
        : <span safe>{element.title || element.url}</span>}
      {element.content && <span safe>{`\n${element.content}`}</span>}</p>;
    }
    case 'location':
      return textParagraph(`[位置] ${element.name || element.address || ''} (${element.lat}, ${element.lng})`);
    case 'poke':
      return textParagraph(element.text || '[戳一戳]');
    case 'mirai':
      return textParagraph(element.data);
    case 'reply':
      return textParagraph(`[回复消息 ${element.id}]`);
    case 'forward':
      return element.content ? renderMessages(element.content) : textParagraph('[嵌套聊天记录，请查看原记录]');
    case 'node': {
      const parts = Array.isArray(element.message) ? element.message : [element.message];
      return <section><h2 safe>{element.nickname}</h2>
        {parts.map(part => typeof part === 'string' ? textParagraph(part) : renderElement(part))}
      </section>;
    }
    default: {
      const exhaustive: never = element;
      return exhaustive;
    }
  }
}

function renderMessages(messages: readonly ForwardMessage[]) {
  return <>{messages.map(message => <section>
    <h2 safe>{message.nickname || String(message.user_id)}</h2>
    <p><i safe>{message.time ? format(message.time * 1000, 'yyyy-MM-dd HH:mm:ss') : '时间未提供'}</i></p>
    {message.message.map(renderElement)}
  </section>)}</>;
}

export async function renderForwardRecord(id: string, messages: readonly ForwardMessage[]) {
  return '<!doctype html>' + await <html lang="zh">
    <head>
      <meta charset="UTF-8"/>
      <meta name="viewport" content="width=device-width, initial-scale=1"/>
      <meta name="color-scheme" content="light dark"/>
      <meta name="robots" content="noindex, nofollow"/>
      <meta property="og:title" content="合并聊天记录"/>
      <meta property="og:description" content={`共 ${messages.length} 条消息`}/>
      <title>合并聊天记录</title>
      <style>{`
        body { font: 17px/1.65 system-ui, sans-serif; max-width: 44rem; margin: 0 auto; padding: 1.5rem; overflow-wrap: anywhere; }
        h1 { font-size: 1.8rem; } h2 { font-size: 1.3rem; margin-bottom: .5rem; }
        section { margin-block: 2.5rem; } p, figure { margin: 1rem 0; }
        img, video { max-width: 100%; height: auto; } audio { max-width: 100%; }
        pre { white-space: pre-wrap; } a { display: inline-block; min-height: 44px; line-height: 44px; }
        a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      `}</style>
    </head>
    <body>
      <header><h1 id="record-title">合并聊天记录</h1><p safe>{`共 ${messages.length} 条消息`}</p></header>
      <article id="q2tg-record">
        {messages.length ? renderMessages(messages) : <p>这条记录没有消息。</p>}
      </article>
      <footer><a href={getForwardViewerUrl(id)}>在原查看器中打开</a></footer>
    </body>
  </html>;
}
