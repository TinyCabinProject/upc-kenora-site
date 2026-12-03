// Verifies a Google Identity Services ID token (RS256 JWT) with Google's public keys.
// No third-party libraries: node:crypto does the signature check.
import crypto from 'node:crypto';

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
let cache = { keys: null, until: 0 };
let jwksOverride = null; // tests only (set from code, never from a request)

export function __setJwksForTests(jwks) { jwksOverride = jwks; }

async function getKeys() {
  if (jwksOverride) return jwksOverride.keys;
  const now = Date.now();
  if (cache.keys && cache.until > now) return cache.keys;
  const res = await fetch(CERTS_URL);
  if (!res.ok) throw new Error('certs_fetch_failed');
  const body = await res.json();
  const m = /max-age=(\d+)/.exec(res.headers.get('cache-control') || '');
  cache = { keys: body.keys || [], until: now + (m ? Number(m[1]) * 1000 : 3600_000) };
  return cache.keys;
}

const b64 = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export async function verifyGoogleIdToken(token, clientId) {
  if (!clientId || clientId === 'REPLACE_WITH_CLIENT_ID') throw new Error('client_id_not_set');
  if (typeof token !== 'string' || token.length > 4096) throw new Error('bad_token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('bad_token');
  let header, payload;
  try {
    header = JSON.parse(b64(parts[0]).toString('utf8'));
    payload = JSON.parse(b64(parts[1]).toString('utf8'));
  } catch { throw new Error('bad_token'); }
  if (header.alg !== 'RS256' || !header.kid) throw new Error('bad_alg');
  const jwk = (await getKeys()).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('unknown_key');
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, b64(parts[2]));
  if (!ok) throw new Error('bad_signature');
  const now = Math.floor(Date.now() / 1000);
  if (!ISSUERS.has(payload.iss)) throw new Error('bad_issuer');
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(clientId)) throw new Error('bad_audience');
  if (typeof payload.exp !== 'number' || payload.exp < now - 60) throw new Error('expired');
  if (typeof payload.iat === 'number' && payload.iat > now + 300) throw new Error('bad_iat');
  if (payload.email_verified !== true && payload.email_verified !== 'true') throw new Error('email_not_verified');
  if (!payload.email) throw new Error('no_email');
  return { email: String(payload.email).toLowerCase(), name: payload.name || '', sub: payload.sub };
}
