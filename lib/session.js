import { signSession, readSession, randomToken } from './crypto.js';
import { parseCookies, cookie, HttpError } from './http.js';
import { config, DEMO } from './config.js';

const VOTER = 'ev_v';
const ADMIN = 'ev_a';
const VOTER_TTL = 30 * 24 * 3600;   // 30 days
const ADMIN_TTL = 8 * 3600;         // 8 hours

export function voterSession(req) {
  const p = readSession(parseCookies(req)[VOTER]);
  return p && p.t === 'v' ? p : null;
}

export function setVoter(req, res, vid, via) {
  const token = signSession({ t: 'v', vid, via, exp: Date.now() + VOTER_TTL * 1000 });
  res.setHeader('Set-Cookie', cookie(req, VOTER, token, { maxAge: VOTER_TTL, sameSite: 'Lax' }));
}

export const clearVoter = (req, res) => res.setHeader('Set-Cookie', cookie(req, VOTER, '', { maxAge: 0 }));

export function isAdminEmail(email) {
  if (DEMO && email === 'demo-admin@etwatwa.local') return true;
  return config.adminEmails.includes(String(email).toLowerCase());
}

export function setAdmin(req, res, email) {
  const csrf = randomToken(18);
  const token = signSession({ t: 'a', email, csrf, exp: Date.now() + ADMIN_TTL * 1000 });
  res.setHeader('Set-Cookie', cookie(req, ADMIN, token, { maxAge: ADMIN_TTL, sameSite: 'Strict' }));
  return csrf;
}

export const clearAdmin = (req, res) => res.setHeader('Set-Cookie', cookie(req, ADMIN, '', { maxAge: 0, sameSite: 'Strict' }));

// Every admin request checks the signed session AND the allowlist again; writes also need the CSRF token.
export function requireAdmin(req) {
  const p = readSession(parseCookies(req)[ADMIN]);
  if (!p || p.t !== 'a' || !isAdminEmail(p.email)) throw new HttpError(401, 'Sign in as an admin');
  if (req.method !== 'GET' && req.headers['x-csrf-token'] !== p.csrf) throw new HttpError(403, 'Session check failed. Reload the page');
  return p;
}
