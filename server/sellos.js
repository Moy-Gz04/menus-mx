// Tarjeta de sellos (lealtad) por negocio, con pase para Google Wallet y Apple Wallet.
// El negocio crea la tarjeta (nombre y teléfono) y el cliente escanea su QR personal (/sellos/?t=<token>); los sellos se dan con el código de la tarjeta.
// Wallet solo se activa si existen sus credenciales (ver walletEstado); sin ellas la tarjeta web funciona igual.
import { randomBytes, randomInt, createHmac, createHash, sign, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import http2 from 'node:http2';
import express from 'express';

const PUBLICO = (process.env.PUBLIC_URL || 'https://menu.nouve.mx').replace(/\/$/, '');
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CONFIG_BASE = { activo: false, meta: 8, premio: 'Un producto gratis' };
const HEX = /^#[0-9a-f]{6}$/i;
const bad = res => res.status(400).json({ error: 'Datos inválidos' });
const leer = ruta => { try { return ruta ? readFileSync(ruta) : null; } catch { return null; } };

/* ---------- Credenciales de Wallet ---------- */
const google = (() => {
  const issuer = process.env.GOOGLE_WALLET_ISSUER_ID, sa = leer(process.env.GOOGLE_WALLET_SA);
  if (!issuer || !sa) return null;
  try { const j = JSON.parse(sa); return j.client_email && j.private_key ? { issuer, email: j.client_email, key: j.private_key } : null; } catch { return null; }
})();
const apple = (() => {
  const e = process.env, cert = leer(e.APPLE_PASS_CERT), key = leer(e.APPLE_PASS_KEY), wwdr = leer(e.APPLE_WWDR);
  if (!e.APPLE_PASS_TYPE_ID || !e.APPLE_TEAM_ID || !cert || !key || !wwdr) return null;
  return { tipo: e.APPLE_PASS_TYPE_ID, equipo: e.APPLE_TEAM_ID, cert, key, wwdr, clave: e.APPLE_PASS_KEY_PASS || '',
    rutas: { cert: e.APPLE_PASS_CERT, key: e.APPLE_PASS_KEY, wwdr: e.APPLE_WWDR } };
})();
// WalletWallet (walletwallet.dev): firma los pases de Apple y Google con sus propios certificados; no hace falta cuenta de Apple Developer.
// Se usa cuando no hay credenciales propias de Apple o Google. Clave en WALLETWALLET_API_KEY (solo en el servidor).
const ww = /^ww_live_[a-f0-9]{32}$/.test(process.env.WALLETWALLET_API_KEY || '') ? process.env.WALLETWALLET_API_KEY : null;
const WW = 'https://api.walletwallet.dev';
export const walletEstado = () => ({ google: !!google || !!ww, apple: !!apple || !!ww });

/* ---------- Utilidades ---------- */
function config(n) {
  const c = n?.sellos && typeof n.sellos === 'object' ? n.sellos : {};
  return { activo: c.activo === true, meta: Number.isInteger(c.meta) && c.meta >= 3 && c.meta <= 20 ? c.meta : CONFIG_BASE.meta,
    premio: typeof c.premio === 'string' && c.premio.trim() ? c.premio.trim().slice(0, 80) : CONFIG_BASE.premio };
}
const conPlan = n => [3, 4].includes(n?.plan);
const nuevoCodigo = () => Array.from({ length: 8 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
const verCodigo = c => c.slice(0, 4) + '-' + c.slice(4);
const limpiarCodigo = v => typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
const tokenValido = t => typeof t === 'string' && /^[A-Za-z0-9_-]{32}$/.test(t);
const authApple = serial => createHmac('sha256', 'menus-wallet-apple:' + (process.env.SESSION_SECRET || '')).update(serial).digest('base64url');
const urlTarjeta = token => `${PUBLICO}/sellos/?t=${token}`;
function acento(empresa) { const p = empresa?.paleta; return p && HEX.test(p.acento) ? p.acento.toUpperCase() : '#38BDF8'; }
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
// Fondo de los pases: el acento de la marca, oscurecido para que el texto blanco se lea.
const fondo = hex => rgb(hex).map(v => Math.round(v * .55));
const imagenData = v => typeof v === 'string' ? v.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/i) : null;

/* PNG de un color (icono del pase cuando no hay foto en PNG). */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function pngRGB(W, H, px) { // px: Uint8Array W*H*3
  const crudo = Buffer.alloc((1 + W * 3) * H);
  for (let y = 0; y < H; y++) crudo.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  const trozo = (tipo, datos) => { const t = Buffer.from(tipo), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(datos.length); c.writeUInt32BE(crc32(Buffer.concat([t, datos]))); return Buffer.concat([l, t, datos, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', deflateSync(crudo, { level: 9 })), trozo('IEND', Buffer.alloc(0))]);
}
function png(lado, color) { const px = new Uint8Array(lado * lado * 3); for (let i = 0; i < lado * lado; i++) px.set(color, i * 3); return pngRGB(lado, lado, px); }

/* Franja de la tarjeta (strip de Apple Wallet, 1125×369): una casilla por sello.
   Sellada = círculo blanco con palomita del color de la marca; vacía = aro punteado; la última lleva un regalo. */
export function tiraSellos(meta, sellos, fondoRGB, acentoRGB) {
  const W = 1125, H = 369, px = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i++) px.set(fondoRGB, i * 3);
  const cl = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const pinta = (x, y, c, a) => { if (a <= 0) return; const k = (y * W + x) * 3; for (let j = 0; j < 3; j++) px[k + j] = Math.round(px[k + j] + (c[j] - px[k + j]) * a); };
  const seg = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, t = cl(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)); return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
  const filas = meta <= 6 ? 1 : meta <= 14 ? 2 : 3, cols = Math.ceil(meta / filas);
  const celda = Math.min((W - 90) / cols, (H - 50) / filas), R = Math.min(celda * .4, 70);
  const blanco = [255, 255, 255], tenue = fondoRGB.map(v => v + (255 - v) * .5);
  const s = Math.min(sellos, meta);
  for (let i = 0; i < meta; i++) {
    const f = Math.floor(i / cols), enFila = f < filas - 1 ? cols : meta - cols * (filas - 1), col = i - f * cols;
    const cx = W / 2 + (col - (enFila - 1) / 2) * celda, cy = H / 2 + (f - (filas - 1) / 2) * celda;
    const lleno = i < s, premio = i === meta - 1, icono = lleno ? acentoRGB : blanco;
    for (let y = Math.max(0, Math.floor(cy - R - 2)); y <= Math.min(H - 1, Math.ceil(cy + R + 2)); y++)
      for (let x = Math.max(0, Math.floor(cx - R - 2)); x <= Math.min(W - 1, Math.ceil(cx + R + 2)); x++) {
        const px_ = x + .5, py = y + .5, d = Math.hypot(px_ - cx, py - cy);
        if (lleno) pinta(x, y, blanco, cl(R - d + .5));
        else {
          const w = R * (premio ? .085 : .06), aro = cl(w / 2 - Math.abs(d - (R - w / 2)) + .5);
          const ang = Math.atan2(py - cy, px_ - cx) + Math.PI, guion = premio || Math.floor(ang / (Math.PI * 2 / 28)) % 2 === 0;
          if (guion) pinta(x, y, premio ? blanco : tenue, aro);
        }
        const u = (px_ - cx) / R, v = (py - cy) / R; // coordenadas del ícono (-1..1)
        if (premio) { // regalo: caja, tapa, listón y moño
          const rect = (x0, y0, x1, y1) => cl(Math.min(u - x0, x1 - u, v - y0, y1 - v) * R + .5);
          let a = Math.max(rect(-.36, -.02, .36, .4), rect(-.44, -.22, .44, -.04));
          const moño = Math.max(cl((.13 - Math.hypot(u + .13, v + .33)) * R + .5), cl((.13 - Math.hypot(u - .13, v + .33)) * R + .5));
          a = Math.max(a, moño) * (1 - cl((.05 - Math.abs(u)) * R + .5) * (moño ? 0 : 1));
          pinta(x, y, icono, a * (lleno ? 1 : .95));
        } else if (lleno) { // palomita
          const t = Math.min(seg(u, v, -.36, .02, -.1, .28), seg(u, v, -.1, .28, .38, -.24));
          pinta(x, y, acentoRGB, cl((.075 - t) * R + .5));
        }
      }
  }
  return pngRGB(W, H, px);
}
/* ZIP sin compresión (formato del .pkpass). */
function zip(archivos) {
  const locales = [], centrales = []; let off = 0;
  for (const [nombre, datos] of archivos) {
    const n = Buffer.from(nombre), c = crc32(datos), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(c, 14); h.writeUInt32LE(datos.length, 18); h.writeUInt32LE(datos.length, 22); h.writeUInt16LE(n.length, 26);
    const ce = Buffer.alloc(46);
    ce.writeUInt32LE(0x02014b50, 0); ce.writeUInt16LE(20, 4); ce.writeUInt16LE(20, 6); ce.writeUInt32LE(c, 16); ce.writeUInt32LE(datos.length, 20); ce.writeUInt32LE(datos.length, 24); ce.writeUInt16LE(n.length, 28); ce.writeUInt32LE(off, 42);
    locales.push(h, n, datos); centrales.push(ce, n); off += 30 + n.length + datos.length;
  }
  const dir = Buffer.concat(centrales), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(archivos.length, 8); fin.writeUInt16LE(archivos.length, 10); fin.writeUInt32LE(dir.length, 12); fin.writeUInt32LE(off, 16);
  return Buffer.concat([...locales, dir, fin]);
}

/* ---------- Google Wallet ---------- */
const b64 = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const jwt = claims => { const cuerpo = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64(claims); return cuerpo + '.' + sign('RSA-SHA256', Buffer.from(cuerpo), google.key).toString('base64url'); };
const idSeguro = v => String(v).replace(/[^\w.-]/g, '_');
const idClase = n => `${google.issuer}.menu_${idSeguro(n.id)}`;
const idObjeto = t => `${google.issuer}.sellos_${t.id}_${t.codigo}`;
function claseGoogle(n, emp) {
  return { id: idClase(n), issuerName: (emp.name || n.nombre || 'Menü').slice(0, 60), programName: 'Tarjeta de sellos',
    programLogo: { sourceUri: { uri: `${PUBLICO}/public/sellos/n/${n.slug}/logo` } }, hexBackgroundColor: acento(emp), reviewStatus: 'UNDER_REVIEW' };
}
function objetoGoogle(n, t) {
  const c = config(n), listo = t.sellos >= c.meta;
  return { id: idObjeto(t), classId: idClase(n), state: 'ACTIVE', accountId: verCodigo(t.codigo), accountName: t.nombre,
    loyaltyPoints: { label: 'Sellos', balance: { string: `${Math.min(t.sellos, c.meta)} de ${c.meta}` } },
    barcode: { type: 'QR_CODE', value: t.codigo, alternateText: verCodigo(t.codigo) },
    textModulesData: [{ id: 'premio', header: listo ? '¡Premio listo!' : 'Tu premio', body: c.premio }],
    linksModuleData: { uris: [{ id: 'tarjeta', uri: urlTarjeta(t.token), description: 'Ver mi tarjeta' }] } };
}
let accesoGoogle = { token: null, hasta: 0 };
async function tokenGoogle() {
  if (accesoGoogle.token && accesoGoogle.hasta > Date.now() + 60000) return accesoGoogle.token;
  const ahora = Math.floor(Date.now() / 1000);
  const assertion = jwt({ iss: google.email, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', aud: 'https://oauth2.googleapis.com/token', iat: ahora, exp: ahora + 3600 });
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const d = await r.json(); if (!r.ok || !d.access_token) throw new Error('google token');
  accesoGoogle = { token: d.access_token, hasta: Date.now() + (d.expires_in || 3600) * 1000 }; return d.access_token;
}
async function actualizarGoogle(n, t) {
  const o = objetoGoogle(n, t);
  const r = await fetch(`https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${encodeURIComponent(o.id)}`, {
    method: 'PATCH', headers: { Authorization: 'Bearer ' + await tokenGoogle(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ loyaltyPoints: o.loyaltyPoints, textModulesData: o.textModulesData }) });
  if (!r.ok && r.status !== 404) throw new Error('google ' + r.status); // 404 = el cliente aún no lo guarda en su Wallet
}

/* ---------- Apple Wallet ---------- */
function passJson(n, emp, t) {
  const c = config(n), s = Math.min(t.sellos, c.meta), listo = t.sellos >= c.meta, color = acento(emp), [r, g, b] = fondo(color), serial = 't' + t.id;
  return { formatVersion: 1, passTypeIdentifier: apple.tipo, teamIdentifier: apple.equipo, serialNumber: serial,
    organizationName: (emp.name || n.nombre || 'Menü').slice(0, 60), description: 'Tarjeta de sellos', logoText: (emp.name || n.nombre || '').slice(0, 30),
    foregroundColor: 'rgb(255,255,255)', labelColor: 'rgb(230,236,242)', backgroundColor: `rgb(${r},${g},${b})`,
    webServiceURL: `${PUBLICO}/public/sellos/apple`, authenticationToken: authApple(serial),
    storeCard: {
      headerFields: [{ key: 'sellos', label: 'SELLOS', value: `${s}/${c.meta}`, changeMessage: 'Ya llevas %@ sellos' }],
      primaryFields: [{ key: 'premio', label: listo ? '¡PREMIO LISTO!' : 'TU PREMIO', value: c.premio, changeMessage: '%@' }],
      secondaryFields: [{ key: 'cliente', label: 'CLIENTE', value: t.nombre }],
      auxiliaryFields: [{ key: 'faltan', label: listo ? 'CANJÉALO' : 'TE FALTAN', value: listo ? 'En tu próxima visita' : `${c.meta - s} sello${c.meta - s === 1 ? '' : 's'}` }],
      backFields: [{ key: 'tarjeta', label: 'Tu tarjeta en línea', value: urlTarjeta(t.token) }, { key: 'codigo', label: 'Código', value: verCodigo(t.codigo) }] },
    barcodes: [{ format: 'PKBarcodeFormatQR', message: t.codigo, messageEncoding: 'iso-8859-1', altText: verCodigo(t.codigo) }] };
}
function firmar(manifiesto) {
  const dir = mkdtempSync(join(tmpdir(), 'pase-'));
  try {
    writeFileSync(join(dir, 'manifest.json'), manifiesto);
    const args = ['smime', '-binary', '-sign', '-certfile', apple.rutas.wwdr, '-signer', apple.rutas.cert, '-inkey', apple.rutas.key,
      '-in', join(dir, 'manifest.json'), '-out', join(dir, 'signature'), '-outform', 'DER'];
    if (apple.clave) args.push('-passin', 'env:APPLE_PASS_KEY_PASS');
    return new Promise((ok, mal) => execFile('openssl', args, { timeout: 15000 }, e => { if (e) { rmSync(dir, { recursive: true, force: true }); return mal(new Error('firma')); }
      const f = readFileSync(join(dir, 'signature')); rmSync(dir, { recursive: true, force: true }); ok(f); }));
  } catch (e) { rmSync(dir, { recursive: true, force: true }); throw e; }
}
async function pkpass(n, emp, t) {
  const color = fondo(acento(emp)), foto = imagenData(emp.photo);
  const logo = foto && foto[1].toLowerCase() === 'png' ? Buffer.from(foto[2], 'base64') : null;
  const archivos = [['pass.json', Buffer.from(JSON.stringify(passJson(n, emp, t)))], ['icon.png', logo || png(29, color)], ['icon@2x.png', logo || png(58, color)]];
  if (logo) archivos.push(['logo.png', logo]);
  const manifiesto = Buffer.from(JSON.stringify(Object.fromEntries(archivos.map(([k, v]) => [k, createHash('sha1').update(v).digest('hex')]))));
  return zip([...archivos, ['manifest.json', manifiesto], ['signature', await firmar(manifiesto)]]);
}
let apns = null;
function pushApple(token) {
  return new Promise((ok, mal) => {
    if (!apns || apns.closed || apns.destroyed) { apns = http2.connect('https://api.push.apple.com', { cert: apple.cert, key: apple.key, passphrase: apple.clave || undefined }); apns.on('error', () => { apns = null; }); apns.unref?.(); }
    const req = apns.request({ ':method': 'POST', ':path': '/3/device/' + token, 'apns-topic': apple.tipo, 'content-type': 'application/json' });
    req.setTimeout(10000, () => req.close()); req.on('response', h => ok(h[':status'])); req.on('error', mal); req.end('{}');
  });
}

/* ---------- WalletWallet ---------- */
async function wwPedir(ruta, metodo = 'GET', cuerpo) {
  const r = await fetch(WW + ruta, { method: metodo, headers: { Authorization: 'Bearer ' + ww, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('walletwallet ' + r.status + ' ' + (d.reason || d.error || '')); e.status = r.status; throw e; }
  return d;
}
// El plan gratis solo acepta colores predefinidos: se elige el más cercano al acento de la marca.
function presetDe(hex) {
  const [r, g, b] = rgb(hex).map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < .15 || max < .2) return 'dark';
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360;
  return h < 15 || h >= 335 ? 'red' : h < 65 ? 'orange' : h < 170 ? 'green' : h < 255 ? 'blue' : 'purple';
}
// Con imágenes (plan con imágenes): franja de casillas, color exacto y logo. Sin ellas: casillas con texto (●○) y color predefinido.
// Subir WW_DISENO cuando cambie el diseño del pase: al arrancar se actualizan los pases que ya están en Wallet.
const WW_DISENO = 2;
let wwSinImagenesHasta = 0;
const wwConImagenes = () => Date.now() > wwSinImagenesHasta;
function wwCuerpo(n, emp, t, imagenes = wwConImagenes()) {
  const c = config(n), s = Math.min(t.sellos, c.meta), listo = t.sellos >= c.meta, nombre = (emp.name || n.nombre || 'Menü').slice(0, 64);
  const base = { logoText: nombre, organizationName: nombre, description: 'Tarjeta de sellos de ' + nombre,
    barcodeValue: t.codigo, barcodeFormat: 'QR', barcodeAltText: verCodigo(t.codigo), sharingProhibited: true,
    headerFields: [{ label: 'SELLOS', value: `${s}/${c.meta}`, changeMessage: 'Ya llevas %@ sellos' }],
    secondaryFields: [{ label: 'CLIENTE', value: t.nombre.slice(0, 256) }, { label: listo ? '¡PREMIO LISTO!' : 'TU PREMIO', value: c.premio }],
    backFields: [{ label: 'Tu tarjeta en línea', value: urlTarjeta(t.token) }, { label: 'Código', value: verCodigo(t.codigo) }, { label: 'Cómo funciona', value: `Junta ${c.meta} sellos y llévate: ${c.premio}. Muestra tu código al pagar.` }] };
  if (imagenes) {
    const bg = fondo(acento(emp)), foto = imagenData(emp.photo);
    base.color = '#' + bg.map(v => v.toString(16).padStart(2, '0')).join('');
    base.stripURL = 'data:image/png;base64,' + tiraSellos(c.meta, s, bg, bg).toString('base64');
    if (foto && emp.photo.length < 1300000) base.logoURL = emp.photo;
    return base;
  }
  const casillas = '●'.repeat(s) + '○'.repeat(c.meta - s);
  return { ...base, colorPreset: presetDe(acento(emp)), primaryFields: [{ label: listo ? '¡PREMIO LISTO!' : 'TUS SELLOS', value: c.meta > 6 ? casillas : casillas.split('').join(' ') }] };
}
// Si el plan rechaza imágenes o color, se repite sin ellas y se deja de intentar por 6 h.
async function wwEnviar(ruta, metodo, n, emp, t) {
  const conImg = wwConImagenes();
  try { return await wwPedir(ruta, metodo, wwCuerpo(n, emp, t, conImg)); }
  catch (e) {
    if (!conImg || ![400, 402, 403].includes(e.status)) throw e;
    wwSinImagenesHasta = Date.now() + 6 * 3600000; console.error('WalletWallet sin imágenes:', e.message);
    return wwPedir(ruta, metodo, wwCuerpo(n, emp, t, false));
  }
}

/* ---------- Rutas ---------- */
export async function initSellos(pool) {
  await pool.query(`ALTER TABLE negocios ADD COLUMN IF NOT EXISTS sellos jsonb;
    CREATE TABLE IF NOT EXISTS tarjetas (
      id bigserial PRIMARY KEY, negocio_id text NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
      token text UNIQUE NOT NULL, codigo text UNIQUE NOT NULL, nombre text NOT NULL,
      sellos int NOT NULL DEFAULT 0 CHECK (sellos >= 0), canjes int NOT NULL DEFAULT 0, total_sellos int NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
    CREATE INDEX IF NOT EXISTS tarjetas_negocio ON tarjetas(negocio_id, updated_at DESC);
    ALTER TABLE tarjetas ADD COLUMN IF NOT EXISTS telefono text;
    CREATE UNIQUE INDEX IF NOT EXISTS tarjetas_telefono ON tarjetas(negocio_id, telefono) WHERE telefono IS NOT NULL;
    ALTER TABLE tarjetas ADD COLUMN IF NOT EXISTS ww_serial text;
    ALTER TABLE tarjetas ADD COLUMN IF NOT EXISTS ww_share text;
    ALTER TABLE tarjetas ADD COLUMN IF NOT EXISTS ww_v int NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS tarjeta_eventos (
      id bigserial PRIMARY KEY, tarjeta_id bigint NOT NULL REFERENCES tarjetas(id) ON DELETE CASCADE, negocio_id text NOT NULL,
      tipo text NOT NULL CHECK (tipo IN ('sello','canje')), cantidad int NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
    CREATE INDEX IF NOT EXISTS tarjeta_eventos_negocio ON tarjeta_eventos(negocio_id, created_at);
    CREATE TABLE IF NOT EXISTS wallet_apple (
      dispositivo text NOT NULL, serial text NOT NULL, push_token text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (dispositivo, serial));`);
}

export function sellos(app, pool, { apiKeyValida }) {
  const negocioPorSlug = async slug => /^[a-z0-9-]{1,80}$/.test(slug)
    ? (await pool.query('SELECT n.id,n.slug,n.nombre,n.plan,n.sellos,e.data AS emp FROM negocios n LEFT JOIN empresas e ON e.id=n.id AND NOT e.deleted WHERE n.slug=$1 AND n.activo=true', [slug])).rows[0] : null;
  const tarjetaPorToken = async token => tokenValido(token)
    ? (await pool.query(`SELECT t.*,n.slug,n.nombre AS negocio_nombre,n.plan,n.sellos AS sellos_config,n.activo,e.data AS emp FROM tarjetas t JOIN negocios n ON n.id=t.negocio_id
        LEFT JOIN empresas e ON e.id=n.id AND NOT e.deleted WHERE t.token=$1`, [token])).rows[0] : null;
  const negocioDe = t => ({ id: t.negocio_id, slug: t.slug, nombre: t.negocio_nombre, plan: t.plan, sellos: t.sellos_config });
  const publicoNegocio = n => { const emp = n.emp || {}, c = config(n);
    return { nombre: emp.name || n.nombre, slug: n.slug, foto: imagenData(emp.photo) || /^https:\/\//.test(emp.photo || '') ? emp.photo : null,
      acento: acento(emp), meta: c.meta, premio: c.premio, wallet: walletEstado() }; };
  const vistaTarjeta = t => { const c = config(negocioDe(t));
    return { nombre: t.nombre, codigo: verCodigo(t.codigo), sellos: t.sellos, meta: c.meta, canjes: t.canjes, listo: t.sellos >= c.meta }; };
  // Lo que ve el negocio: además del avance, el teléfono y el enlace que el cliente escanea para guardar su tarjeta.
  const fichaNegocio = (t, n) => ({ ...vistaTarjeta({ ...t, sellos_config: n.sellos, plan: n.plan }), telefono: t.telefono || '', url: urlTarjeta(t.token), creada: t.created_at });
  const disponible = n => n && n.activo !== false && conPlan(n) && config(n).activo;

  // Avisar a los Wallet que la tarjeta cambió (sin bloquear la respuesta del panel).
  // WalletWallet: el pase se crea la primera vez que el cliente lo pide (no gasta operaciones en tarjetas que nunca van a Wallet).
  const wwCreando = new Map();
  function wwPase(t) {
    if (t.ww_serial) return Promise.resolve({ serial: t.ww_serial, share: t.ww_share });
    if (wwCreando.has(t.id)) return wwCreando.get(t.id);
    const p = (async () => {
      const d = await wwEnviar('/api/passes', 'POST', negocioDe(t), t.emp || {}, t);
      if (typeof d.serialNumber !== 'string') throw new Error('walletwallet sin serial');
      const r = await pool.query('UPDATE tarjetas SET ww_serial=$2, ww_share=$3, ww_v=$4 WHERE id=$1 AND ww_serial IS NULL RETURNING ww_serial', [t.id, d.serialNumber, d.shareUrl || null, WW_DISENO]);
      if (!r.rowCount) { // otra petición ganó: se usa la suya y se revoca el pase sobrante
        wwPedir('/api/passes/' + encodeURIComponent(d.serialNumber), 'DELETE').catch(() => {});
        const x = (await pool.query('SELECT ww_serial, ww_share FROM tarjetas WHERE id=$1', [t.id])).rows[0];
        return { serial: x.ww_serial, share: x.ww_share };
      }
      return { serial: d.serialNumber, share: d.shareUrl || null, applePass: d.applePass || null };
    })().finally(() => wwCreando.delete(t.id));
    wwCreando.set(t.id, p); return p;
  }
  async function avisarWallet(tarjetaId) {
    const t = (await pool.query(`SELECT t.*,n.slug,n.nombre AS negocio_nombre,n.plan,n.sellos AS sellos_config,e.data AS emp FROM tarjetas t JOIN negocios n ON n.id=t.negocio_id
      LEFT JOIN empresas e ON e.id=n.id AND NOT e.deleted WHERE t.id=$1`, [tarjetaId])).rows[0];
    if (!t) return;
    // Actualizar el pase de WalletWallet: ellos avisan a los iPhone (push) y actualizan el de Google.
    if (ww && t.ww_serial) await wwEnviar('/api/passes/' + encodeURIComponent(t.ww_serial), 'PUT', negocioDe(t), t.emp || {}, t)
      .then(() => pool.query('UPDATE tarjetas SET ww_v=$2 WHERE id=$1', [t.id, WW_DISENO]))
      .catch(e => { console.error('No se pudo actualizar WalletWallet', e.status || ''); if (e.status === 404) pool.query('UPDATE tarjetas SET ww_serial=NULL, ww_share=NULL WHERE id=$1', [t.id]).catch(() => {}); });
    if (google) await actualizarGoogle(negocioDe(t), t).catch(() => console.error('No se pudo actualizar Google Wallet'));
    if (apple) for (const r of (await pool.query('SELECT dispositivo,push_token FROM wallet_apple WHERE serial=$1', ['t' + t.id])).rows) {
      const estado = await pushApple(r.push_token).catch(() => 0);
      if (estado === 410) await pool.query('DELETE FROM wallet_apple WHERE dispositivo=$1 AND serial=$2', [r.dispositivo, 't' + t.id]);
    }
  }

  if (ww) setTimeout(async () => {
    try { for (const { id } of (await pool.query('SELECT id FROM tarjetas WHERE ww_serial IS NOT NULL AND ww_v < $1 ORDER BY id LIMIT 500', [WW_DISENO])).rows) { await avisarWallet(id); await new Promise(r => setTimeout(r, 1200)); } }
    catch { console.error('No se pudieron actualizar los pases al nuevo diseño'); }
  }, 5000).unref();

  /* ---- Panel del negocio (planes 3 y 4) ---- */
  app.use('/negocio-api/sellos', (req, res, next) => conPlan(req.negocio) ? next() : res.status(403).json({ error: 'La tarjeta de sellos está en los paquetes Administración y Pedidos' }));
  app.get('/negocio-api/sellos', async (req, res) => {
    const id = req.negocio.id, c = config(req.negocio), q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
    const [stats, lista] = await Promise.all([
      pool.query(`SELECT (SELECT count(*)::int FROM tarjetas WHERE negocio_id=$1) AS tarjetas,
        (SELECT count(*)::int FROM tarjetas WHERE negocio_id=$1 AND sellos>=$2) AS listos,
        (SELECT COALESCE(sum(cantidad),0)::int FROM tarjeta_eventos WHERE negocio_id=$1 AND tipo='sello' AND (created_at AT TIME ZONE 'America/Mexico_City')::date=(now() AT TIME ZONE 'America/Mexico_City')::date) AS sellos_hoy,
        (SELECT count(*)::int FROM tarjeta_eventos WHERE negocio_id=$1 AND tipo='canje' AND date_trunc('month',created_at AT TIME ZONE 'America/Mexico_City')=date_trunc('month',now() AT TIME ZONE 'America/Mexico_City')) AS canjes_mes`, [id, c.meta]),
      pool.query(`SELECT codigo,nombre,telefono,sellos,canjes,updated_at FROM tarjetas WHERE negocio_id=$1 AND ($2='' OR nombre ILIKE '%'||$2||'%' OR codigo LIKE upper(replace($2,'-',''))||'%' OR ($3<>'' AND telefono LIKE '%'||$3||'%')) ORDER BY updated_at DESC LIMIT 30`, [id, q.replace(/[%_\\]/g, ''), q.replace(/\D/g, '').length >= 3 ? q.replace(/\D/g, '') : ''])]);
    res.json({ config: c, stats: stats.rows[0], tarjetas: lista.rows.map(t => ({ ...t, codigo: verCodigo(t.codigo) })), wallet: walletEstado() });
  });
  // El negocio da de alta al cliente (nombre y teléfono) y le muestra un QR para que guarde su tarjeta en el celular.
  app.post('/negocio-api/sellos/tarjetas', async (req, res) => {
    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.replace(/\s+/g, ' ').trim() : '';
    const telefono = typeof req.body?.telefono === 'string' ? req.body.telefono.replace(/\D/g, '') : '';
    if (nombre.length < 2 || nombre.length > 40) return res.status(400).json({ error: 'Escribe el nombre del cliente (2 a 40 letras)' });
    if (!/^\d{10,13}$/.test(telefono)) return res.status(400).json({ error: 'El teléfono debe tener 10 dígitos' });
    const previa = (await pool.query('SELECT * FROM tarjetas WHERE negocio_id=$1 AND telefono=$2', [req.negocio.id, telefono])).rows[0];
    if (previa) return res.status(409).json({ error: `Ese teléfono ya tiene tarjeta (${previa.nombre})`, tarjeta: fichaNegocio(previa, req.negocio) });
    for (let i = 0; i < 5; i++) {
      try {
        const t = (await pool.query('INSERT INTO tarjetas(negocio_id,token,codigo,nombre,telefono) VALUES($1,$2,$3,$4,$5) RETURNING *', [req.negocio.id, randomBytes(24).toString('base64url'), nuevoCodigo(), nombre, telefono])).rows[0];
        return res.status(201).json(fichaNegocio(t, req.negocio));
      } catch (e) {
        if (e.code !== '23505') throw e;
        if (e.constraint === 'tarjetas_telefono') return res.status(409).json({ error: 'Ese teléfono ya tiene tarjeta' });
      }
    }
    throw new Error('codigo');
  });
  app.patch('/negocio-api/sellos/tarjeta/:codigo', async (req, res) => {
    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.replace(/\s+/g, ' ').trim() : '';
    const telefono = typeof req.body?.telefono === 'string' ? req.body.telefono.replace(/\D/g, '') : '';
    if (nombre.length < 2 || nombre.length > 40 || !/^\d{10,13}$/.test(telefono)) return bad(res);
    try {
      const t = (await pool.query('UPDATE tarjetas SET nombre=$3, telefono=$4, updated_at=now() WHERE negocio_id=$1 AND codigo=$2 RETURNING *', [req.negocio.id, limpiarCodigo(req.params.codigo), nombre, telefono])).rows[0];
      if (!t) return res.status(404).json({ error: 'No encontramos esa tarjeta' });
      avisarWallet(t.id).catch(() => {});
      res.json(fichaNegocio(t, req.negocio));
    } catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'Ese teléfono ya tiene otra tarjeta' }); throw e; }
  });
  app.put('/negocio-api/sellos/config', async (req, res) => {
    const { activo, meta, premio } = req.body || {};
    if (typeof activo !== 'boolean' || !Number.isInteger(meta) || meta < 3 || meta > 20 || typeof premio !== 'string' || !premio.trim() || premio.length > 80) return bad(res);
    const r = await pool.query('UPDATE negocios SET sellos=$2::jsonb, updated_at=now() WHERE id=$1 RETURNING sellos', [req.negocio.id, JSON.stringify({ activo, meta, premio: premio.trim() })]);
    res.json(config(r.rows[0]));
  });
  app.get('/negocio-api/sellos/tarjeta/:codigo', async (req, res) => {
    const t = (await pool.query('SELECT * FROM tarjetas WHERE negocio_id=$1 AND codigo=$2', [req.negocio.id, limpiarCodigo(req.params.codigo)])).rows[0];
    if (!t) return res.status(404).json({ error: 'No encontramos esa tarjeta' });
    res.json(fichaNegocio(t, req.negocio));
  });
  app.post('/negocio-api/sellos/tarjeta/:codigo', async (req, res) => {
    const { accion, cantidad = 1 } = req.body || {}, c = config(req.negocio), codigo = limpiarCodigo(req.params.codigo);
    if (!['sello', 'canje', 'quitar'].includes(accion) || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 10 || codigo.length !== 8) return bad(res);
    const cl = await pool.connect(); let t;
    try {
      await cl.query('BEGIN');
      t = (await cl.query('SELECT * FROM tarjetas WHERE negocio_id=$1 AND codigo=$2 FOR UPDATE', [req.negocio.id, codigo])).rows[0];
      if (!t) { await cl.query('ROLLBACK'); return res.status(404).json({ error: 'No encontramos esa tarjeta' }); }
      if (accion === 'canje' && t.sellos < c.meta) { await cl.query('ROLLBACK'); return res.status(409).json({ error: `Le faltan ${c.meta - t.sellos} sellos para el premio` }); }
      if (accion === 'quitar' && t.sellos < cantidad) { await cl.query('ROLLBACK'); return res.status(409).json({ error: 'La tarjeta no tiene sellos que quitar' }); }
      // Un sello de más no se pierde: al canjear se descuenta la meta y lo que sobre queda para la siguiente tarjeta.
      const sql = accion === 'sello' ? 'sellos=sellos+$2, total_sellos=total_sellos+$2' : accion === 'canje' ? 'sellos=sellos-$2, canjes=canjes+1' : 'sellos=sellos-$2, total_sellos=total_sellos-$2';
      t = (await cl.query(`UPDATE tarjetas SET ${sql}, updated_at=now() WHERE id=$1 RETURNING *`, [t.id, accion === 'canje' ? c.meta : cantidad])).rows[0];
      if (accion !== 'quitar') await cl.query('INSERT INTO tarjeta_eventos(tarjeta_id,negocio_id,tipo,cantidad) VALUES($1,$2,$3,$4)', [t.id, req.negocio.id, accion, accion === 'canje' ? 1 : cantidad]);
      else await cl.query(`DELETE FROM tarjeta_eventos WHERE id IN (SELECT id FROM tarjeta_eventos WHERE tarjeta_id=$1 AND tipo='sello' ORDER BY created_at DESC LIMIT $2)`, [t.id, cantidad]);
      await cl.query('COMMIT');
    } catch (e) { await cl.query('ROLLBACK'); throw e; } finally { cl.release(); }
    avisarWallet(t.id).catch(() => {});
    res.json(fichaNegocio(t, req.negocio));
  });

  /* ---- Público: ver la tarjeta (solo el negocio crea tarjetas) ---- */
  app.use('/public/sellos', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Las altas solo llegan por el edge (con API key y la IP real del cliente); Apple Wallet se valida con su propio token.
    if (req.method === 'POST' && !req.path.startsWith('/apple/') && !apiKeyValida(req.get('x-api-key'))) return res.status(401).json({ error: 'No autorizado' });
    next();
  }, express.json({ limit: '16kb' }));
  app.get('/public/sellos/n/:slug', async (req, res) => {
    const n = await negocioPorSlug(req.params.slug);
    if (!disponible(n)) return res.status(404).json({ error: 'Este negocio no tiene tarjeta de sellos' });
    res.json(publicoNegocio(n));
  });
  app.get('/public/sellos/n/:slug/logo', async (req, res) => {
    const n = await negocioPorSlug(req.params.slug);
    if (!n) return res.status(404).end();
    const foto = imagenData(n.emp?.photo);
    res.set('Cache-Control', 'public, max-age=86400').type(foto ? 'image/' + foto[1].toLowerCase().replace('jpg', 'jpeg') : 'image/png')
      .send(foto ? Buffer.from(foto[2], 'base64') : png(180, rgb(acento(n.emp))));
  });
  app.get('/public/sellos/t/:token', async (req, res) => {
    const t = await tarjetaPorToken(req.params.token);
    if (!t || t.activo === false) return res.status(404).json({ error: 'No encontramos tu tarjeta' });
    const n = { ...negocioDe(t), emp: t.emp };
    res.json({ negocio: { ...publicoNegocio(n), disponible: disponible(n) }, tarjeta: vistaTarjeta(t) });
  });
  app.get('/public/sellos/t/:token/google', async (req, res) => {
    const t = await tarjetaPorToken(req.params.token);
    if (!t || (!google && !ww)) return res.status(404).json({ error: 'Google Wallet no disponible' });
    if (!google) {
      try { const p = await wwPase(t); return res.redirect(302, `${WW}/api/passes/${encodeURIComponent(p.serial)}/google`); }
      catch (e) { console.error('WalletWallet (Google):', e.message); return res.status(502).json({ error: 'No se pudo preparar tu tarjeta para Wallet. Intenta de nuevo.' }); }
    }
    const n = negocioDe(t);
    const claims = { iss: google.email, aud: 'google', typ: 'savetowallet', iat: Math.floor(Date.now() / 1000), origins: [PUBLICO],
      payload: { loyaltyClasses: [claseGoogle(n, t.emp || {})], loyaltyObjects: [objetoGoogle(n, t)] } };
    res.redirect(302, 'https://pay.google.com/gp/v/save/' + jwt(claims));
  });
  app.get('/public/sellos/t/:token/tarjeta.pkpass', async (req, res) => {
    const t = await tarjetaPorToken(req.params.token);
    if (!t || (!apple && !ww)) return res.status(404).json({ error: 'Apple Wallet no disponible' });
    if (!apple) {
      try {
        const p = await wwPase(t);
        // Recién creado trae el .pkpass; después, la página de WalletWallet muestra el botón correcto según el celular.
        if (p.applePass) return res.type('application/vnd.apple.pkpass').set('Content-Disposition', 'attachment; filename="tarjeta-sellos.pkpass"').send(Buffer.from(p.applePass, 'base64'));
        if (p.share) return res.redirect(302, p.share);
        return res.status(502).json({ error: 'No se pudo preparar tu tarjeta para Wallet. Intenta de nuevo.' });
      } catch (e) { console.error('WalletWallet (Apple):', e.message); return res.status(502).json({ error: 'No se pudo preparar tu tarjeta para Wallet. Intenta de nuevo.' }); }
    }
    res.type('application/vnd.apple.pkpass').set('Content-Disposition', 'attachment; filename="tarjeta-sellos.pkpass"').send(await pkpass(negocioDe(t), t.emp || {}, t));
  });

  /* ---- Servicio web de Apple Wallet (Apple lo llama para registrar el pase y bajar la versión nueva) ---- */
  const apple401 = (req, res, serial) => {
    const dado = String(req.get('authorization') || '').replace(/^ApplePass\s+/i, ''), esperado = authApple(serial);
    if (dado.length !== esperado.length || !timingSafeEqual(Buffer.from(dado), Buffer.from(esperado))) { res.status(401).end(); return true; }
    return false;
  };
  const serialValido = s => /^t\d{1,15}$/.test(s), dispositivoValido = d => /^[\w-]{1,128}$/.test(d);
  app.post('/public/sellos/apple/v1/devices/:d/registrations/:tipo/:serial', async (req, res) => {
    const { d, tipo, serial } = req.params, push = req.body?.pushToken;
    if (!apple || tipo !== apple.tipo || !serialValido(serial) || !dispositivoValido(d) || typeof push !== 'string' || !/^[a-f0-9]{16,200}$/i.test(push)) return res.status(400).end();
    if (apple401(req, res, serial)) return;
    const r = await pool.query('INSERT INTO wallet_apple(dispositivo,serial,push_token) VALUES($1,$2,$3) ON CONFLICT (dispositivo,serial) DO UPDATE SET push_token=EXCLUDED.push_token RETURNING (xmax=0) AS nuevo', [d, serial, push]);
    res.status(r.rows[0].nuevo ? 201 : 200).end();
  });
  app.delete('/public/sellos/apple/v1/devices/:d/registrations/:tipo/:serial', async (req, res) => {
    const { d, tipo, serial } = req.params;
    if (!apple || tipo !== apple.tipo || !serialValido(serial)) return res.status(400).end();
    if (apple401(req, res, serial)) return;
    await pool.query('DELETE FROM wallet_apple WHERE dispositivo=$1 AND serial=$2', [d, serial]); res.status(200).end();
  });
  app.get('/public/sellos/apple/v1/devices/:d/registrations/:tipo', async (req, res) => {
    if (!apple || req.params.tipo !== apple.tipo) return res.status(404).end();
    const desde = /^\d{1,16}$/.test(req.query.passesUpdatedSince || '') ? Number(req.query.passesUpdatedSince) : 0;
    const r = (await pool.query(`SELECT w.serial, floor(extract(epoch FROM t.updated_at))::bigint AS v FROM wallet_apple w JOIN tarjetas t ON 't'||t.id=w.serial
      WHERE w.dispositivo=$1 AND floor(extract(epoch FROM t.updated_at)) > $2`, [req.params.d, desde])).rows;
    if (!r.length) return res.status(204).end();
    res.json({ serialNumbers: r.map(x => x.serial), lastUpdated: String(Math.max(...r.map(x => Number(x.v)))) });
  });
  app.get('/public/sellos/apple/v1/passes/:tipo/:serial', async (req, res) => {
    const { tipo, serial } = req.params;
    if (!apple || tipo !== apple.tipo || !serialValido(serial)) return res.status(404).end();
    if (apple401(req, res, serial)) return;
    const t = (await pool.query(`SELECT t.*,n.slug,n.nombre AS negocio_nombre,n.plan,n.sellos AS sellos_config,e.data AS emp FROM tarjetas t JOIN negocios n ON n.id=t.negocio_id
      LEFT JOIN empresas e ON e.id=n.id AND NOT e.deleted WHERE t.id=$1`, [serial.slice(1)])).rows[0];
    if (!t) return res.status(404).end();
    res.type('application/vnd.apple.pkpass').set('Last-Modified', new Date(t.updated_at).toUTCString()).send(await pkpass(negocioDe(t), t.emp || {}, t));
  });
  app.post('/public/sellos/apple/v1/log', (_req, res) => res.status(200).end());
}
