import { config } from './config.js';
import { HttpError } from './http.js';

export const turnstileOn = () => Boolean(config.turnstileSecret && config.turnstileSiteKey);

export async function verifyTurnstile(token, ip) {
  if (!turnstileOn()) return;
  if (typeof token !== 'string' || !token || token.length > 2048) throw new HttpError(400, 'Please complete the check and try again');
  const body = new URLSearchParams({ secret: config.turnstileSecret, response: token, remoteip: ip });
  let ok = false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(5000) });
    ok = (await r.json()).success === true;
  } catch { ok = false; }
  if (!ok) throw new HttpError(403, 'The bot check failed. Please try again');
}
