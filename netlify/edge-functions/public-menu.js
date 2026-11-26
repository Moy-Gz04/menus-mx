export default async function (request) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const base = Netlify.env.get('RENDER_API_URL');
  if (!base) return new Response('Menú no disponible', { status: 503 });
  try {
    const target = new URL(base); target.pathname = new URL(request.url).pathname; target.search = '';
    const upstream = await fetch(target, { redirect: 'manual' });
    return new Response(upstream.body, { status: upstream.status, headers: {
      'Content-Type': upstream.headers.get('content-type') || 'application/json',
      'Cache-Control': upstream.headers.get('cache-control') || 'no-store',
    } });
  } catch { return new Response('Menú no disponible', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
export const config = { path: '/public/menu/*' };
