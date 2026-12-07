// One SQL code path. Production: Postgres (Neon) through DATABASE_URL.
// Local demo and tests: PGlite, a real Postgres running inside Node.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, DATA_DIR, IS_PROD } from './config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dbPromise;

async function connect() {
  if (config.databaseUrl) {
    const pg = (await import('pg')).default;
    const pool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: 5,
      ssl: /localhost|127\.0\.0\.1/.test(config.databaseUrl) ? false : { rejectUnauthorized: true },
    });
    return { kind: 'pg', query: (t, p) => pool.query(t, p), exec: (t) => pool.query(t), close: () => pool.end() };
  }
  if (IS_PROD || process.env.VERCEL) throw new Error('DATABASE_URL is required in production');
  const { PGlite } = await import('@electric-sql/pglite');
  const memory = process.env.PGLITE_MEMORY === '1';
  if (!memory) fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = memory ? new PGlite() : new PGlite(path.join(DATA_DIR, 'pg'));
  await db.waitReady;
  return { kind: 'pglite', query: (t, p) => db.query(t, p), exec: (t) => db.exec(t), close: () => db.close() };
}

async function migrate(db) {
  await db.exec('create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())');
  const done = new Set((await db.query('select name from schema_migrations')).rows.map((r) => r.name));
  const dir = path.join(ROOT, 'db', 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    await db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
    await db.query('insert into schema_migrations(name) values ($1) on conflict do nothing', [f]);
  }
}

export function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await connect();
      await migrate(db);
      const { ensureSeed } = await import('./seed.js');
      await ensureSeed(db);
      return db;
    })().catch((e) => { dbPromise = undefined; throw e; });
  }
  return dbPromise;
}

export async function q(text, params = []) {
  const db = await getDb();
  return (await db.query(text, params)).rows;
}

export async function one(text, params = []) {
  return (await q(text, params))[0] || null;
}

export async function closeDb() {
  if (!dbPromise) return;
  const db = await dbPromise; dbPromise = undefined; await db.close();
}
