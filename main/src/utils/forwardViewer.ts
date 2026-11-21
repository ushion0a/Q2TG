import env from '../models/env';

export function getForwardViewerUrl(id: string) {
  return env.CRV_VIEWER_APP
    ? `${env.CRV_VIEWER_APP}?startapp=${id}`
    : env.WEB_ENDPOINT
      ? `${env.WEB_ENDPOINT}/ui/chatRecord?tgWebAppStartParam=${id}`
      : `${env.CRV_API}/?hash=${id}`;
}

export function getInstantViewUrl(id: string) {
  if (!env.WEB_ENDPOINT || !env.INSTANT_VIEW_RHASH) return;
  const url = new URL('https://t.me/iv');
  url.searchParams.set('url', `${env.WEB_ENDPOINT.replace(/\/$/, '')}/forward/${id}`);
  url.searchParams.set('rhash', env.INSTANT_VIEW_RHASH);
  return url.toString();
}
