const encoder = new TextEncoder();
const COOKIE = 'menus_admin';


function base64url(bytes) {
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid base64url');
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
}

async function sign(key, value) {
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}

// Compare fixed-length HMACs with the native constant-time verifier.
async function equal(key, supplied, expected) {
  const mac = await sign(key, expected);
  return crypto.subtle.verify('HMAC', key, mac, encoder.encode(supplied));
}

// Sesión del admin (v:2): u = usuario de Assistant, n = nombre. Se firma con ADMIN_SECRET.
async function adminKey() {
  const secret = Netlify.env.get('ADMIN_SECRET');
  if (!secret) return null;
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function validSession(request, key) {
  try {
    if (!key) return false;
    const cookies = (request.headers.get('cookie') || '').split(';').map(part => part.trim());
    const value = cookies.find(part => part.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
    if (!value || value.length > 8192) return false;
    const parts = value.split('.');
    if (parts.length !== 2) return false;
    const payload = new TextDecoder('utf-8', { fatal: true }).decode(decode(parts[0]));
    if (!await crypto.subtle.verify('HMAC', key, decode(parts[1]), encoder.encode(payload))) return false;
    const session = JSON.parse(payload);
    return session !== null && session.v === 2 && typeof session.u === 'string'
      && Number.isSafeInteger(session.exp) && session.exp > Math.floor(Date.now() / 1000)
      ? { token: value, exp: session.exp, u: session.u, n: session.n || session.u } : false;
  } catch {
    return false;
  }
}

async function sessionCookie(usuario, nombre, lifetime = 12 * 60 * 60) {
  const key = await adminKey();
  if (!key) return null;
  const payload = JSON.stringify({ v: 2, u: usuario, n: nombre, exp: Math.floor(Date.now() / 1000) + lifetime });
  const token = `${base64url(encoder.encode(payload))}.${base64url(await sign(key, payload))}`;
  return `${COOKIE}=${token}; Max-Age=${lifetime}; HttpOnly; Secure; SameSite=Strict; Path=/`;
}

// Los administradores de Menü son los de Assistant: se valida usuario+contraseña en su API.
async function adminLogin(usuario, contrasena, lifetime = 12 * 60 * 60, ip = '') {
  const base = Netlify.env.get('ASSISTANT_API_URL'), token = Netlify.env.get('MENU_SSO_SECRET');
  if (!base || !token || !usuario || !contrasena) return null;
  try {
    const r = await fetch(new URL('/api/menu/login', base), { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-menu-token': token, ...(ip ? { 'x-cliente-ip': ip } : {}) },
      body: JSON.stringify({ usuario: String(usuario).trim(), password: String(contrasena) }) });
    if (!r.ok) return null;
    const data = await r.json();
    if (!data.ok || typeof data.usuario !== 'string') return null;
    return sessionCookie(data.usuario, String(data.nombre || data.usuario), lifetime);
  } catch { return null; }
}

// Pase de Assistant (botón "Ir a Menü"): firmado con MENU_SSO_SECRET, 60 s, uso único.
const usados = new Map();
async function ssoLogin(pase) {
  const secret = Netlify.env.get('MENU_SSO_SECRET');
  if (!secret || typeof pase !== 'string' || pase.length > 2048) return null;
  try {
    const [cuerpo, firma] = pase.split('.');
    if (!cuerpo || !firma) return null;
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const json = new TextDecoder('utf-8', { fatal: true }).decode(decode(cuerpo));
    if (!await crypto.subtle.verify('HMAC', key, decode(firma), encoder.encode(json))) return null;
    const d = JSON.parse(json), ahora = Math.floor(Date.now() / 1000);
    if (d.a !== 'menu' || typeof d.u !== 'string' || typeof d.j !== 'string' || !Number.isSafeInteger(d.exp) || d.exp < ahora || d.exp > ahora + 120) return null;
    for (const [j, exp] of usados) if (exp < ahora) usados.delete(j);
    if (usados.has(d.j)) return null;
    usados.set(d.j, d.exp);
    return sessionCookie(d.u, String(d.n || d.u));
  } catch { return null; }
}
// Regreso a Assistant: pase firmado (a:"assistant", 60 s, uso único allá) para el mismo admin.
async function paseAssistant(usuario, nombre) {
  const secret = Netlify.env.get('MENU_SSO_SECRET');
  if (!secret) return null;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const j = base64url(crypto.getRandomValues(new Uint8Array(12)));
  const cuerpo = JSON.stringify({ a: 'assistant', u: usuario, n: nombre, exp: Math.floor(Date.now() / 1000) + 60, j });
  return `${base64url(encoder.encode(cuerpo))}.${base64url(await sign(key, cuerpo))}`;
}

// Login único: intenta la cuenta de negocio en Render; devuelve la cookie del negocio o null.
async function negocioLogin(usuario, contrasena) {
  const base = Netlify.env.get('RENDER_API_URL'), apiKey = Netlify.env.get('API_KEY');
  if (!base || !apiKey) return null;
  try {
    const target = new URL(base); target.pathname = '/negocio-api/login';
    const r = await fetch(target, { method: 'POST', headers: { 'x-api-key': apiKey, 'content-type': 'application/json' }, body: JSON.stringify({ usuario: String(usuario ?? ''), contrasena: String(contrasena ?? '') }) });
    if (!r.ok) return null;
    const data = await r.json();
    if (typeof data.token !== 'string' || !/^[\w-]+\.[\w-]+$/.test(data.token)) return null;
    return `menus_negocio=${data.token}; Max-Age=604800; HttpOnly; Secure; SameSite=Strict; Path=/`;
  } catch { return null; }
}

export { encoder, COOKIE, base64url, sign, equal, adminKey, validSession, sessionCookie, adminLogin, ssoLogin, paseAssistant, negocioLogin };
