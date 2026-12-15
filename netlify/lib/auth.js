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

async function validSession(request, key, user) {
  try {
    const cookies = (request.headers.get('cookie') || '').split(';').map(part => part.trim());
    const value = cookies.find(part => part.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
    if (!value || value.length > 8192) return false;
    const parts = value.split('.');
    if (parts.length !== 2) return false;
    const payload = new TextDecoder('utf-8', { fatal: true }).decode(decode(parts[0]));
    if (!await crypto.subtle.verify('HMAC', key, decode(parts[1]), encoder.encode(payload))) return false;
    const session = JSON.parse(payload);
    return session !== null && typeof session.u === 'string'
      && Number.isSafeInteger(session.exp) && session.exp > Math.floor(Date.now() / 1000)
      && await equal(key, session.u, user) ? { token: value, exp: session.exp } : false;
  } catch {
    return false;
  }
}

// Login único: devuelve la cookie del admin si las credenciales son las del admin, o null.
async function adminLogin(usuario, contrasena, lifetime = 12 * 60 * 60) {
  const user = Netlify.env.get('ADMIN_USER'), pass = Netlify.env.get('ADMIN_PASS'), secret = Netlify.env.get('ADMIN_SECRET');
  if (!user || !pass || !secret) return null;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const [userOK, passOK] = await Promise.all([equal(key, String(usuario ?? '').trim(), user), equal(key, String(contrasena ?? ''), pass)]);
  if (!userOK || !passOK) return null;
  const payload = JSON.stringify({ u: user, exp: Math.floor(Date.now() / 1000) + lifetime });
  const token = `${base64url(encoder.encode(payload))}.${base64url(await sign(key, payload))}`;
  return `${COOKIE}=${token}; Max-Age=${lifetime}; HttpOnly; Secure; SameSite=Strict; Path=/`;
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

export { encoder, COOKIE, base64url, sign, equal, validSession, adminLogin, negocioLogin };
