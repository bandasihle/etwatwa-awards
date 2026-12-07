// Central config. Secrets come only from environment variables in production.
// In local demo mode a random secret is generated once and kept in .data/ (gitignored).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const env = process.env;
export const IS_PROD = env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';
export const DEMO = env.DEMO_MODE === '1';
export const DATA_DIR = path.resolve(env.DATA_DIR || '.data');

function devSecrets() {
  const file = path.join(DATA_DIR, 'dev-secrets.json');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* create below */ }
  const s = {
    SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    VOTER_SECRET: crypto.randomBytes(32).toString('hex'),
    DATA_KEY: crypto.randomBytes(32).toString('base64'),
  };
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(file, JSON.stringify(s), { mode: 0o600 }); } catch { /* read-only fs: keep in memory */ }
  return s;
}

let cached;
export function secrets() {
  if (cached) return cached;
  const need = ['SESSION_SECRET', 'VOTER_SECRET', 'DATA_KEY'];
  const missing = need.filter((k) => !env[k]);
  if (missing.length === 0) {
    cached = { SESSION_SECRET: env.SESSION_SECRET, VOTER_SECRET: env.VOTER_SECRET, DATA_KEY: env.DATA_KEY };
  } else if (IS_PROD) {
    throw new Error(`Missing required secrets: ${missing.join(', ')}`);
  } else {
    cached = { ...devSecrets(), ...Object.fromEntries(need.filter((k) => env[k]).map((k) => [k, env[k]])) };
  }
  if (Buffer.from(cached.DATA_KEY, 'base64').length !== 32) throw new Error('DATA_KEY must be 32 bytes, base64');
  return cached;
}

export const config = {
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
  turnstileSecret: env.TURNSTILE_SECRET || '',
  adminEmails: (env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  databaseUrl: env.DATABASE_URL || '',
  flagThreshold: Number(env.FLAG_THRESHOLD || 20),
};
