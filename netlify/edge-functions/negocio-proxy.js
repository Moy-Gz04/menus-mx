import { adminLogin } from '../lib/auth.js';
const flags = 'HttpOnly; Secure; SameSite=Strict; Path=/';
const json = (error, status) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
export default async function (request) {
  const incoming = new URL(request.url);
  if (request.method === 'GET' && incoming.pathname === '/negocio-api/logout') return new Response(null, {
    status: 303, headers: { Location: '/negocio/', 'Cache-Control': 'no-store', 'Set-Cookie': `menus_negocio=; Max-Age=0; ${flags}` },
  });
  const base = Netlify.env.get('RENDER_API_URL'), key = Netlify.env.get('API_KEY');
  if (!base || !key) return json('Servidor no configurado', 503);
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return json('Método no permitido', 405);
  if (request.method !== 'GET' && request.headers.get('origin') && request.headers.get('origin') !== incoming.origin) return json('Origen no permitido', 403);
  try {
    const body = request.method === 'GET' ? undefined : await request.arrayBuffer();
    if (incoming.pathname === '/negocio-api/login' && request.method === 'POST') {
      // Login único: las credenciales del admin abren el panel administrador.
      let datos = {}; try { datos = JSON.parse(new TextDecoder().decode(body)); } catch {}
      const admin = await adminLogin(datos.usuario, datos.contrasena, 12 * 60 * 60, request.headers.get('x-nf-client-connection-ip') || '');
      if (admin) return Response.json({ ok: true, destino: '/admin/' }, { headers: { 'Cache-Control': 'no-store', 'Set-Cookie': admin } });
    }
    const target = new URL(base); target.pathname = incoming.pathname; target.search = incoming.search;
    const headers = new Headers({ 'x-api-key': key });
    if (request.headers.has('content-type')) headers.set('content-type', request.headers.get('content-type'));
    const token = (request.headers.get('cookie') || '').split(';').map(x => x.trim()).find(x => x.startsWith('menus_negocio='))?.slice(14);
    if (token) headers.set('x-negocio-token', token);
    const upstream = await fetch(target, { method: request.method, headers, redirect: 'manual', body });
    const responseHeaders = new Headers({ 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' });
    if (upstream.headers.has('retry-after')) responseHeaders.set('Retry-After', upstream.headers.get('retry-after'));
    if (incoming.pathname === '/negocio-api/login' && request.method === 'POST' && upstream.ok) {
      const data = await upstream.json();
      if (typeof data.token !== 'string' || !/^[\w-]+\.[\w-]+$/.test(data.token)) return json('Respuesta inválida', 502);
      responseHeaders.set('Set-Cookie', `menus_negocio=${data.token}; Max-Age=604800; ${flags}`);
      return Response.json({ ok: true }, { headers: responseHeaders });
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch { return json('Servidor no disponible', 503); }
}
export const config = { path: '/negocio-api/*' };
