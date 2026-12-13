const ORDER_PATH = /^\/public\/menu\/[^/]+\/pedidos$/;

export default async function (request, context) {
  const incoming = new URL(request.url);
  const pedido = request.method === 'POST' && ORDER_PATH.test(incoming.pathname);
  if (request.method !== 'GET' && !pedido) return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  const base = Netlify.env.get('RENDER_API_URL');
  if (!base) return new Response('Menú no disponible', { status: 503 });
  if (pedido) {
    const key = Netlify.env.get('API_KEY');
    if (!key) return Response.json({ error: 'Servidor no configurado' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    if (request.headers.get('origin') && request.headers.get('origin') !== incoming.origin) return Response.json({ error: 'Origen no permitido' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const target = new URL(base); target.pathname = incoming.pathname; target.search = '';
    const headers = new Headers();
    if (pedido) {
      // La IP la pone el edge; el cliente no puede falsificarla porque el servidor solo la acepta con la API key.
      headers.set('x-api-key', Netlify.env.get('API_KEY'));
      headers.set('x-cliente-ip', context?.ip || request.headers.get('x-nf-client-connection-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '');
      headers.set('content-type', request.headers.get('content-type') || 'application/json');
    }
    const upstream = await fetch(target, {
      method: pedido ? 'POST' : 'GET', headers, redirect: 'manual',
      body: pedido ? await request.arrayBuffer() : undefined,
    });
    return new Response(upstream.body, { status: upstream.status, headers: {
      'Content-Type': upstream.headers.get('content-type') || 'application/json',
      'Cache-Control': pedido ? 'no-store' : (upstream.headers.get('cache-control') || 'no-store'),
    } });
  } catch { return new Response('Menú no disponible', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
export const config = { path: '/public/menu/*' };
