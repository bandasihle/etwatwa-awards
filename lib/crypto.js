import crypto from 'node:crypto';
import { secrets } from './config.js';

const b64u = (buf) => Buffer.from(buf).toString('base64url');

export function hmac(key, value) {
  return crypto.createHmac('sha256', key).update(String(value)).digest('hex');
}

// Voter identity: we never store the raw Google account id.
export const voterId = (sub) => hmac(secrets().VOTER_SECRET, `google:${sub}`);
export const ipHash = (ip, day) => hmac(secrets().VOTER_SECRET, `ip:${ip}|${day}`).slice(0, 24);

// Signed session tokens: base64url(json).base64url(hmac)
export function signSession(payload) {
  const body = b64u(JSON.stringify(payload));
  const sig = b64u(crypto.createHmac('sha256', secrets().SESSION_SECRET).update(body).digest());
  return `${body}.${sig}`;
}

export function readSession(token) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expect = crypto.createHmac('sha256', secrets().SESSION_SECRET).update(body).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== expect.length || !crypto.timingSafeEqual(got, expect)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!p.exp || Date.now() > p.exp) return null;
    return p;
  } catch { return null; }
}

export const randomToken = (n = 24) => crypto.randomBytes(n).toString('base64url');

// AES-256-GCM for nominee phone numbers (admin only).
export function encrypt(plain) {
  if (!plain) return null;
  const key = Buffer.from(secrets().DATA_KEY, 'base64');
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1.${b64u(iv)}.${b64u(c.getAuthTag())}.${b64u(enc)}`;
}

export function decrypt(blob) {
  if (!blob) return '';
  try {
    const [v, iv, tag, data] = blob.split('.');
    if (v !== 'v1') return '';
    const key = Buffer.from(secrets().DATA_KEY, 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
  } catch { return ''; }
}
