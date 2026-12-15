import { adminKey, validSession } from '../lib/auth.js';

function json(error, status) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}
export default async function (request) {
  if (!await validSession(request, await adminKey())) return json('No autorizado', 401);
  const base = Netlify.env.get('RENDER_API_URL');
  const apiKey = Netlify.env.get('API_KEY');
  if (!base || !apiKey) return json('servidor no configurado', 503);
  try {
    const incoming = new URL(request.url);
    const target = new URL(base);
    target.pathname = incoming.pathname;
    target.search = incoming.search;
    const headers = new Headers({ 'x-api-key': apiKey });
    if (request.headers.has('content-type')) headers.set('content-type', request.headers.get('content-type'));
    const upstream = await fetch(target, {
      method: request.method, headers, redirect: 'manual',
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
    });
    const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
    if (upstream.headers.has('content-type')) responseHeaders.set('content-type', upstream.headers.get('content-type'));
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch { return json('servidor no disponible', 503); }
}
export const config = { path: '/api/*' };
