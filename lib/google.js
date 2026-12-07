import { OAuth2Client } from 'google-auth-library';
import { config } from './config.js';
import { HttpError } from './http.js';

let client;
// Verifies a Google ID token on the server: signature, audience, issuer and expiry.
export async function verifyGoogle(credential) {
  if (!config.googleClientId) throw new HttpError(503, 'Google sign-in is not configured');
  if (typeof credential !== 'string' || credential.length > 4096) throw new HttpError(400, 'Missing Google credential');
  client ||= new OAuth2Client(config.googleClientId);
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch { throw new HttpError(401, 'Google sign-in failed. Please try again'); }
  if (!payload?.sub || !payload.email_verified) throw new HttpError(401, 'Use a Google account with a verified email');
  return { sub: payload.sub, email: String(payload.email || '').toLowerCase() };
}
