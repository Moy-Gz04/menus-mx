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

export { encoder, COOKIE, base64url, sign, equal, validSession };
