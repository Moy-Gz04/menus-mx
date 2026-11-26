import express from 'express';
import compression from 'compression';
import helmet from 'helmet';
import pg from 'pg';
import { createHash, timingSafeEqual } from 'node:crypto';

const { DATABASE_URL, API_KEY, PORT = 10000 } = process.env;
if (!DATABASE_URL || !API_KEY) {
  console.error('DATABASE_URL y API_KEY son obligatorias');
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
app.use('/api', (req, res, next) => {
  const supplied = req.get('x-api-key');
  if (!supplied || !timingSafeEqual(digest(supplied), expectedKey)) {
    return res.status(401).json({ error: 'No autorizado' });
  }
  res.set('Cache-Control', 'no-store');
  next();
}, express.json({ limit: '25mb' }));
const upsert = `INSERT INTO empresas (id, data) VALUES ($1, $2::jsonb)
  ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now(), deleted = false
  RETURNING id, updated_at`;
const valid = item => item && typeof item.id === 'string' && item.id.length > 0
  && item.data && typeof item.data === 'object' && !Array.isArray(item.data);
app.get('/api/empresas', async (_req, res) => {
  const result = await pool.query('SELECT id, data, updated_at FROM empresas WHERE NOT deleted ORDER BY updated_at');
  res.json(result.rows);
});
app.put('/api/empresas', async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items) || !items.every(valid)) return res.status(400).json({ error: 'Datos inválidos' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const results = [];
    for (const item of items) results.push((await client.query(upsert, [item.id, JSON.stringify(item.data)])).rows[0]);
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
  res.json((await pool.query(upsert, [item.id, JSON.stringify(item.data)])).rows[0]);
});
app.delete('/api/empresas/:id', async (req, res) => {
  await pool.query('UPDATE empresas SET deleted = true, updated_at = now() WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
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
  app.listen(PORT, () => console.log(`API escuchando en puerto ${PORT}`));
} catch {
  console.error('No se pudo inicializar PostgreSQL');
  await pool.end();
  process.exitCode = 1;
}
