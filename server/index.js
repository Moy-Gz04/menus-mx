import { operations, initOperations } from './operaciones.js';
import { sellos, initSellos } from './sellos.js';
import express from 'express';
import compression from 'compression';
import helmet from 'helmet';
import pg from 'pg';
import { createHash, timingSafeEqual, randomBytes, randomInt, scrypt, createHmac, createCipheriv, createDecipheriv } from 'node:crypto';
import { promisify } from 'node:util';

const { DATABASE_URL, API_KEY, SESSION_SECRET, PORT = 10000 } = process.env;
if (!DATABASE_URL || !API_KEY || !SESSION_SECRET) {
  console.error('DATABASE_URL, API_KEY y SESSION_SECRET son obligatorias');
  process.exit(1);
}
// pg honors sslmode in DATABASE_URL; local databases need no forced TLS.
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 5 });
pool.on('error', () => console.error('Error de conexión PostgreSQL'));
const app = express();
app.use(helmet(), compression());
app.get('/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, db: true }); }
  catch { res.json({ ok: true, db: false }); }
});
const digest = value => createHash('sha256').update(value).digest();
const expectedKey = digest(API_KEY);
app.use(['/api', '/negocio-api'], (req, res, next) => {
  const supplied = req.get('x-api-key');
  if (!supplied || !timingSafeEqual(digest(supplied), expectedKey)) {
    return res.status(401).json({ error: 'No autorizado' });
  }
  res.set('Cache-Control', 'no-store');
  next();
}, express.json({ limit: '25mb' }));
const upsert = `INSERT INTO empresas (id, data) VALUES ($1, $2::jsonb)
  ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now() WHERE NOT empresas.deleted
  RETURNING id, updated_at`;
// Una empresa borrada queda como lápida vacía: nadie puede volver a subirla.
const valid = item => item && typeof item.id === 'string' && item.id.length > 0
  && item.data && typeof item.data === 'object' && !Array.isArray(item.data);
app.get('/api/empresas', async (_req, res) => {
  const result = await pool.query('SELECT id, data, updated_at FROM empresas WHERE NOT deleted ORDER BY updated_at');
  res.json(result.rows);
});
app.get('/api/empresas/borradas', async (_req, res) => {
  const result = await pool.query('SELECT id FROM empresas WHERE deleted');
  res.json(result.rows.map(r => r.id));
});
app.put('/api/empresas', async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items) || !items.every(valid)) return res.status(400).json({ error: 'Datos inválidos' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const results = [];
    for (const item of items) { const row = (await client.query(upsert, [item.id, JSON.stringify(item.data)])).rows[0]; if (row) results.push(row); }
    await client.query('COMMIT');
    res.json(results);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
});
app.put('/api/empresas/:id', async (req, res) => {
  const item = { id: req.params.id, data: req.body?.data };
  if (!valid(item)) return res.status(400).json({ error: 'Datos inválidos' });
  const row = (await pool.query(upsert, [item.id, JSON.stringify(item.data)])).rows[0];
  if (!row) return res.status(410).json({ error: 'Empresa eliminada', borrada: true });
  res.json(row);
});
app.delete('/api/empresas/:id', async (req, res) => {
  // Borrado total: la empresa, su acceso y (en cascada) pedidos, historial, movimientos y solicitudes.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM negocios WHERE id = $1', [req.params.id]);
    await client.query(`INSERT INTO empresas (id, data, deleted) VALUES ($1, '{}'::jsonb, true)
      ON CONFLICT (id) DO UPDATE SET data = '{}'::jsonb, deleted = true, updated_at = now()`, [req.params.id]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
  res.json({ ok: true });
});
const derive = promisify(scrypt);
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const validPlan = v => Number.isInteger(v) && v >= 1 && v <= 4;
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${(await derive(password, salt, 64)).toString('hex')}`;
}
// Copia cifrada (AES-256-GCM) de la contraseña para que el admin pueda consultarla.
const passKey = createHash('sha256').update('menus-pass-admin:' + SESSION_SECRET).digest();
function sealPassword(password) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', passKey, iv);
  const data = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(b => b.toString('base64url')).join('.');
}
function openPassword(sealed) {
  try {
    const [iv, tag, data] = sealed.split('.').map(v => Buffer.from(v, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', passKey, iv); decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch { return null; }
}
async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 1024) return false;
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(hash)) return false;
  return timingSafeEqual(await derive(password, salt, 64), Buffer.from(hash, 'hex'));
}
function newPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => chars[randomInt(chars.length)]).join('')).join('-');
}
function seedMenu(nombre) {
  return { version: 2, updatedAt: new Date().toISOString(), season: 'normal',
    brand: { name: nombre, tagline: 'Bienvenidos', address: '', instagram: '', mapsQuery: '', footLine: '', priceNote: 'Precios en pesos mexicanos (MXN).' },
    hero: { togo: '', croissant: '', cup: '' }, hours: Array.from({ length: 7 }, () => ({ open: '09:00', close: '18:00', closed: false })),
    featured: { show: false, cards: [] }, ribbon: [], seasonNote: { show: false }, perso: { show: false }, vitrina: { show: false }, pet: { show: false }, visit: { title: 'Visítanos', gallery: [] },
    categories: [{ id: 'especialidades', name: 'Especialidades', chip: 'Especialidades', group: 'alimentos', sizes: [], kw: '', art: {}, extra: null,
      items: [1, 2].map(n => ({ id: `ejemplo-${n}`, n: `Producto de ejemplo ${n}`, d: 'Describe tu producto', p: [50 * n], img: '', hidden: false })) }] };
}
app.post('/api/negocios', async (req, res) => {
  const { empresaId, nombre, plan } = req.body || {};
  if (typeof empresaId !== 'string' || !empresaId.trim() || empresaId.length > 200 || typeof nombre !== 'string' || !nombre.trim() || nombre.length > 200 || !validPlan(plan)) return res.status(400).json({ error: 'Datos inválidos' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize provisioning to handle duplicate clicks and competing slugs atomically.
    await client.query('SELECT pg_advisory_xact_lock(713042)');
    const existing = await client.query('UPDATE negocios SET nombre=$2, plan=$3, updated_at=now() WHERE id=$1 RETURNING usuario, slug', [empresaId, nombre, plan]);
    if (existing.rowCount) {
      await client.query('COMMIT');
      return res.json({ ...existing.rows[0], exists: true });
    }
    const base = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'negocio';
    let slug = base, suffix = 1;
    while ((await client.query('SELECT 1 FROM negocios WHERE slug=$1 OR usuario=$1', [slug])).rowCount) slug = `${base}-${++suffix}`;
    const password = newPassword();
    await client.query('INSERT INTO negocios(id,slug,usuario,pass_hash,pass_enc,nombre,plan,menu) VALUES($1,$2,$2,$3,$7,$4,$5,$6::jsonb)', [empresaId, slug, await hashPassword(password), nombre, plan, JSON.stringify(seedMenu(nombre)), sealPassword(password)]);
    await client.query('COMMIT');
    res.json({ usuario: slug, slug, password, exists: false });
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
});
app.get('/api/negocios/:empresaId', async (req, res) => {
  const result = await pool.query('SELECT usuario,slug,plan,activo,last_login,updated_at,mesas,menu_plus FROM negocios WHERE id=$1', [req.params.empresaId]);
  res.status(result.rowCount ? 200 : 404).json(result.rows[0] || { error: 'Acceso no creado' });
});
// Mesas asignadas a mano por el admin (plan 2 en adelante). Cada una tiene su QR.
app.put('/api/negocios/:empresaId/mesas', async (req, res) => {
  const lista = req.body?.mesas;
  const limpias = Array.isArray(lista) ? lista.map(m => typeof m === 'string' ? m.trim() : null) : null;
  if (!limpias || limpias.length > 80 || limpias.some(m => !m || m.length > 20 || !/^[\p{L}\p{N} ._-]+$/u.test(m)) || new Set(limpias).size !== limpias.length) return res.status(400).json({ error: 'Mesas inválidas: nombres únicos de hasta 20 caracteres' });
  const result = await pool.query('UPDATE negocios SET mesas=$2::jsonb, updated_at=now() WHERE id=$1 RETURNING mesas', [req.params.empresaId, JSON.stringify(limpias)]);
  res.status(result.rowCount ? 200 : 404).json(result.rowCount ? result.rows[0] : { error: 'Acceso no creado' });
});
app.post('/api/negocios/:empresaId/reset', async (req, res) => {
  const password = newPassword();
  const result = await pool.query('UPDATE negocios SET pass_hash=$2, pass_enc=$3, updated_at=now() WHERE id=$1 RETURNING id', [req.params.empresaId, await hashPassword(password), sealPassword(password)]);
  res.status(result.rowCount ? 200 : 404).json(result.rowCount ? { password } : { error: 'No encontrado' });
});
// Admin: ver la contraseña actual del usuario (si se guardó cifrada) o ponerle una nueva.
app.get('/api/negocios/:empresaId/password', async (req, res) => {
  const result = await pool.query('SELECT pass_enc FROM negocios WHERE id=$1', [req.params.empresaId]);
  if (!result.rowCount) return res.status(404).json({ error: 'No encontrado' });
  res.set('Cache-Control', 'no-store').json({ password: result.rows[0].pass_enc ? openPassword(result.rows[0].pass_enc) : null });
});
app.put('/api/negocios/:empresaId/password', async (req, res) => {
  const password = req.body?.password;
  if (typeof password !== 'string' || password.length < 8 || password.length > 128 || password !== password.trim()) return res.status(400).json({ error: 'La contraseña debe tener entre 8 y 128 caracteres, sin espacios al inicio o al final' });
  const result = await pool.query('UPDATE negocios SET pass_hash=$2, pass_enc=$3, updated_at=now() WHERE id=$1 RETURNING id', [req.params.empresaId, await hashPassword(password), sealPassword(password)]);
  res.status(result.rowCount ? 200 : 404).json(result.rowCount ? { password } : { error: 'No encontrado' });
});
app.patch('/api/negocios/:empresaId', async (req, res) => {
  const { activo, plan, menuPlus } = req.body || {};
  if ((activo !== undefined && typeof activo !== 'boolean') || (plan !== undefined && !validPlan(plan)) || (menuPlus !== undefined && typeof menuPlus !== 'boolean') || (activo === undefined && plan === undefined && menuPlus === undefined)) return res.status(400).json({ error: 'Datos inválidos' });
  const result = await pool.query('UPDATE negocios SET activo=COALESCE($2,activo), plan=COALESCE($3,plan), menu_plus=COALESCE($4,menu_plus), updated_at=now() WHERE id=$1 RETURNING usuario,slug,plan,activo,last_login,updated_at,mesas,menu_plus', [req.params.empresaId, activo, plan, menuPlus]);
  res.status(result.rowCount ? 200 : 404).json(result.rows[0] || { error: 'No encontrado' });
});
const attempts = new Map();
setInterval(() => { for (const [key, value] of attempts) if (value.until <= Date.now()) attempts.delete(key); }, 60000).unref();
const mac = payload => createHmac('sha256', SESSION_SECRET).update(payload).digest();
const passVersion = hash => createHash('sha256').update(hash).digest('hex').slice(0, 24);
const dummyHash = await hashPassword(randomBytes(32).toString('hex'));
app.post('/negocio-api/login', async (req, res) => {
  const { usuario, contrasena } = req.body || {};
  if (typeof usuario !== 'string' || usuario.length > 200 || typeof contrasena !== 'string' || contrasena.length > 1024) return res.status(400).json({ error: 'Datos inválidos' });
  const key = usuario.trim().toLowerCase();
  let limit = attempts.get(key);
  if (!limit || limit.until <= Date.now()) { limit = { count: 0, until: Date.now() + 600000 }; attempts.set(key, limit); }
  if (limit.count >= 8) return res.status(429).set('Retry-After', String(Math.ceil((limit.until - Date.now()) / 1000))).json({ error: 'Demasiados intentos. Espera 10 minutos.' });
  const negocio = (await pool.query('SELECT id,pass_hash,activo FROM negocios WHERE usuario=$1', [key])).rows[0];
  const hash = negocio?.pass_hash || dummyHash, raw = contrasena.replace(/[\s-]/g, '').toUpperCase();
  const candidates = [contrasena, contrasena.trim()];
  if (/^[A-Z0-9]{12}$/.test(raw)) candidates.push(raw.match(/.{4}/g).join('-'));
  let verified = false;
  for (const c of [...new Set(candidates)]) if (await verifyPassword(c, hash)) { verified = true; break; }
  if (!verified || !negocio?.activo) { limit.count++; return res.status(401).json({ error: 'Usuario o contraseña incorrectos' }); }
  attempts.delete(key);
  await pool.query('UPDATE negocios SET last_login=now() WHERE id=$1', [negocio.id]);
  const payload = Buffer.from(JSON.stringify({ nid: negocio.id, exp: Math.floor(Date.now() / 1000) + 604800, pv: passVersion(negocio.pass_hash) })).toString('base64url');
  res.json({ token: `${payload}.${mac(payload).toString('base64url')}` });
});
app.use('/negocio-api', async (req, res, next) => {
  let session;
  try {
    const token = req.get('x-negocio-token') || '';
    if (token.length > 4096 || !/^[\w-]+\.[\w-]+$/.test(token)) throw new Error();
    const [payload, signature] = token.split('.'), sig = Buffer.from(signature, 'base64url');
    if (sig.length !== 32 || !timingSafeEqual(sig, mac(payload))) throw new Error();
    session = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (typeof session.nid !== 'string' || !Number.isSafeInteger(session.exp) || session.exp <= Date.now() / 1000) throw new Error();
  } catch { return res.status(401).json({ error: 'Sesión inválida o vencida' }); }
  req.negocio = (await pool.query('SELECT * FROM negocios WHERE id=$1 AND activo=true', [session.nid])).rows[0];
  if (!req.negocio) return res.status(401).json({ error: 'Acceso no disponible' });
  // S1: al cambiar o restablecer la contraseña, los tokens anteriores dejan de servir.
  if (session.pv !== passVersion(req.negocio.pass_hash)) return res.status(401).json({ error: 'Sesión inválida o vencida' });
  next();
});
// Datos que el admin capturó para la empresa (foto, portada, giro y menú normal).
const httpUrl = v => { try { const u = new URL(v); return ['http:', 'https:'].includes(u.protocol) ? u.href : null; } catch { return null; } };
// Los cambios de menú y las mesas extra se piden directo con nosotros por WhatsApp (solo dígitos, con lada: 52771…).
const soporteWhatsapp = /^\d{10,15}$/.test(process.env.SOPORTE_WHATSAPP || '') ? process.env.SOPORTE_WHATSAPP : null;
const imagen = v => typeof v === 'string' && (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(v) || httpUrl(v)) ? v : null;
// Paleta de la plataforma elegida por el admin; solo pasan colores hex válidos.
const hexColor = /^#[0-9a-f]{6}$/i;
const paleta = p => p && typeof p === 'object' && hexColor.test(p.acento) && hexColor.test(p.secundario)
  ? { id: typeof p.id === 'string' && /^[a-z]{1,20}$/.test(p.id) ? p.id : 'propia', acento: p.acento, secundario: p.secundario } : null;
app.get('/negocio-api/me', async (req, res) => {
  const { id, nombre, slug, plan, mesas, usuario, menu_plus } = req.negocio;
  const emp = (await pool.query('SELECT data FROM empresas WHERE id=$1 AND NOT deleted', [id])).rows[0]?.data || {};
  const plus = plan === 4 && menu_plus === true;
  const normal = httpUrl(emp.web?.urlNormal || emp.web?.url || '');
  res.json({ nombre: emp.name || nombre, slug, plan, usuario, giro: typeof emp.giro === 'string' ? emp.giro : '',
    foto: imagen(emp.photo), portada: imagen(emp.cover), paleta: paleta(emp.paleta),
    puedeOperar: [3, 4].includes(plan), pedidosEnLinea: plus, menuTipo: plus ? 'plus' : 'normal',
    menuUrl: plus || !normal ? '/m/' + slug : normal, mesas: plan >= 2 ? mesas : [], soporteWhatsapp });
});
app.get('/negocio-api/menu', (req, res) => res.json(req.negocio.menu));
app.put('/negocio-api/menu', (_req,res) => res.status(403).json({error:'Solicita los cambios de tu menú al administrador'}));
// Pedidos web (plan 4): solo llegan con la API key del edge; el edge pone la IP real del cliente.
app.use('/public/menu/:slug/pedidos', (req, res, next) => {
  const supplied = req.get('x-api-key');
  if (req.method === 'POST' && (!supplied || !timingSafeEqual(digest(supplied), expectedKey))) return res.status(401).json({ error: 'No autorizado' });
  next();
}, express.json({ limit: '64kb' }));
operations(app, pool);
sellos(app, pool, { apiKeyValida: k => typeof k === 'string' && timingSafeEqual(digest(k), expectedKey) });
app.post('/negocio-api/password', async (req, res) => {
  const { actual, nueva } = req.body || {};
  if (typeof nueva !== 'string' || nueva.length < 8 || nueva.length > 1024) return res.status(400).json({ error: 'Usa entre 8 y 1024 caracteres' });
  if (!await verifyPassword(actual, req.negocio.pass_hash)) return res.status(403).json({ error: 'La contraseña actual no coincide' });
  await pool.query('UPDATE negocios SET pass_hash=$2,pass_enc=$3,updated_at=now() WHERE id=$1', [req.negocio.id, await hashPassword(nueva), sealPassword(nueva)]);
  res.json({ ok: true });
});
app.get('/public/menu/:slug', async (req, res) => {
  const result = await pool.query('SELECT menu,plan,mesas,menu_plus,sellos FROM negocios WHERE slug=$1 AND activo=true', [req.params.slug]);
  if (!result.rowCount) return res.status(404).set('Cache-Control', 'no-store').json({ error: 'Menú no disponible' });
  const { menu, plan, mesas, menu_plus, sellos } = result.rows[0], plus = plan === 4 && menu_plus === true;
  res.set('Cache-Control', 'public, max-age=30').json({ ...menu, servicio: { pedidosEnLinea: plus, mesas: plus ? mesas : [], sellos: [3, 4].includes(plan) && sellos?.activo === true } });
});
app.use((error, _req, res, _next) => {
  console.error('Error al procesar solicitud');
  const status = error.type === 'entity.too.large' ? 413 : error.type === 'entity.parse.failed' ? 400 : 500;
  res.status(status).json({ error: status === 500 ? 'Error interno' : 'Solicitud inválida' });
});
try {
  await pool.query(`CREATE TABLE IF NOT EXISTS empresas (
    id text PRIMARY KEY, data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), deleted boolean NOT NULL DEFAULT false
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS negocios (
    id text PRIMARY KEY, slug text UNIQUE NOT NULL, usuario text UNIQUE NOT NULL,
    pass_hash text NOT NULL, nombre text, plan int, menu jsonb NOT NULL DEFAULT '{}',
    activo boolean DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(), last_login timestamptz
  )`);
  await pool.query("ALTER TABLE negocios ADD COLUMN IF NOT EXISTS mesas jsonb NOT NULL DEFAULT '[]'::jsonb");
  await pool.query('ALTER TABLE negocios ADD COLUMN IF NOT EXISTS pass_enc text');
  await pool.query('ALTER TABLE negocios ADD COLUMN IF NOT EXISTS menu_plus boolean NOT NULL DEFAULT false');
  await initOperations(pool);
  await initSellos(pool);
  app.listen(PORT, () => console.log(`API escuchando en puerto ${PORT}`));
} catch {
  console.error('No se pudo inicializar PostgreSQL');
  await pool.end();
  process.exitCode = 1;
}
