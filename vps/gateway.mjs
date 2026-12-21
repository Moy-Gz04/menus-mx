// Gateway del VPS (menu.nouve.mx): sirve la página estática y ejecuta las MISMAS
// edge functions de Netlify (netlify/edge-functions) en Node, para no duplicar lógica.
// Variables: ADMIN_USER, ADMIN_PASS, ADMIN_SECRET, API_KEY, RENDER_API_URL (API local), PORT.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import adminAuth, { config as cAdmin } from '../netlify/edge-functions/admin-auth.js';
import apiProxy, { config as cApi } from '../netlify/edge-functions/api-proxy.js';
import negocioProxy, { config as cNegocio } from '../netlify/edge-functions/negocio-proxy.js';
import publicMenu, { config as cPublic } from '../netlify/edge-functions/public-menu.js';
import publicSellos, { config as cSellos } from '../netlify/edge-functions/public-sellos.js';

globalThis.Netlify = { env: { get: key => process.env[key] } };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 8095);
const HOST = process.env.PUBLIC_HOST || 'menu.nouve.mx';

const rutas = [[cAdmin, adminAuth], [cApi, apiProxy], [cNegocio, negocioProxy], [cPublic, publicMenu], [cSellos, publicSellos]]
  .map(([c, fn]) => [[].concat(c.path).map(p => p.endsWith('/*') ? (x => x === p.slice(0, -2) || x.startsWith(p.slice(0, -1))) : (x => x === p)), fn]);
const PRIVADO = /^\/(server|netlify|vps|node_modules|\.[^/]*)(\/|$)|\.(md|ya?ml|log|sh)$|^\/_redirects$|\.backup\d*\.html$/i;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.pdf': 'application/pdf' };
const SEGURIDAD = { 'Content-Security-Policy': "frame-ancestors 'self' https://assistant.nouve.mx", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Strict-Transport-Security': 'max-age=31536000' };

async function archivo(pathname) {
  let ruta;
  try { ruta = decodeURIComponent(pathname); } catch { return null; }
  if (ruta.includes('\0') || PRIVADO.test(ruta)) return null;
  const abs = normalize(join(ROOT, ruta));
  if (!abs.startsWith(ROOT.replace(/[\\/]$/, '') + sep) && abs !== ROOT) return null;
  try {
    const s = await stat(abs);
    if (s.isDirectory()) {
      if (!pathname.endsWith('/')) return { redirect: pathname + '/' };
      return archivo(pathname + 'index.html');
    }
    return { abs, tipo: TIPOS[extname(abs).toLowerCase()] || 'application/octet-stream' };
  } catch { return null; }
}

async function estatico(request) {
  const url = new URL(request.url);
  let f = await archivo(url.pathname);
  if (!f && url.pathname.startsWith('/m/')) f = await archivo('/m/index.html'); // _redirects: /m/* → /m/index.html 200
  if (f?.redirect) return new Response(null, { status: 301, headers: { Location: f.redirect + url.search } });
  if (!f) { const n = await archivo('/404.html'); return new Response(n ? await readFile(n.abs) : 'No encontrado', { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }); }
  const html = f.tipo.startsWith('text/html');
  return new Response(request.method === 'HEAD' ? null : await readFile(f.abs), { headers: {
    'Content-Type': f.tipo, 'Cache-Control': html ? 'no-cache' : 'public, max-age=3600' } });
}

createServer(async (req, res) => {
  try {
    const proto = req.headers['x-forwarded-proto'] === 'http' ? 'http' : 'https';
    const url = new URL(req.url, `${proto}://${HOST}`);
    const ip = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    headers.set('x-nf-client-connection-ip', ip);
    let body;
    if (!['GET', 'HEAD'].includes(req.method)) {
      const partes = []; let total = 0;
      for await (const c of req) { total += c.length; if (total > 30 * 1024 * 1024) { res.writeHead(413).end(); return; } partes.push(c); }
      body = Buffer.concat(partes);
    }
    const request = new Request(url, { method: req.method, headers, body });
    const fn = rutas.find(([m]) => m.some(x => x(url.pathname)))?.[1];
    const response = fn ? await fn(request, { ip, next: () => estatico(request) }) : await estatico(request);
    const out = { ...SEGURIDAD };
    response.headers.forEach((v, k) => { if (k !== 'set-cookie') out[k] = v; });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) out['set-cookie'] = cookies;
    res.writeHead(response.status, out);
    if (response.body && req.method !== 'HEAD') for await (const c of response.body) res.write(c);
    res.end();
  } catch (e) {
    console.error('gateway:', e?.message);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Error interno');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Menü gateway en 127.0.0.1:${PORT}`));
