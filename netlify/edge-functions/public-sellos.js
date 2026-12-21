// Tarjeta de sellos: consulta pública, alta de tarjetas y servicio web de Apple Wallet → API.
// Las altas (POST) llevan la API key y la IP real que pone el edge; Apple Wallet trae su propio token (Authorization).
export default async function (request, context) {
  const incoming = new URL(request.url);
  if (!['GET', 'POST', 'DELETE'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, POST, DELETE' } });
  const apple = incoming.pathname.startsWith('/public/sellos/apple/');
  if (request.method === 'DELETE' && !apple) return new Response(null, { status: 405 });
  const base = Netlify.env.get('RENDER_API_URL'), key = Netlify.env.get('API_KEY');
  if (!base || !key) return Response.json({ error: 'Servidor no configurado' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  if (request.method === 'POST' && !apple && request.headers.get('origin') && request.headers.get('origin') !== incoming.origin) return Response.json({ error: 'Origen no permitido' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  try {
    const target = new URL(base); target.pathname = incoming.pathname; target.search = incoming.search;
    const headers = new Headers();
    if (request.method === 'POST') {
      headers.set('x-api-key', key);
      headers.set('x-cliente-ip', context?.ip || request.headers.get('x-nf-client-connection-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '');
    }
    for (const h of ['content-type', 'authorization', 'if-modified-since']) if (request.headers.has(h)) headers.set(h, request.headers.get(h));
    const upstream = await fetch(target, { method: request.method, headers, redirect: 'manual', body: request.method === 'GET' ? undefined : await request.arrayBuffer() });
    const out = new Headers({ 'Cache-Control': upstream.headers.get('cache-control') || 'no-store' });
    for (const h of ['content-type', 'content-disposition', 'location', 'last-modified', 'retry-after']) if (upstream.headers.has(h)) out.set(h, upstream.headers.get(h));
    return new Response(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: out });
  } catch { return Response.json({ error: 'Servidor no disponible' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
export const config = { path: '/public/sellos/*' };
