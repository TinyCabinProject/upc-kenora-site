// Signed session cookie: base64url(JSON) + "." + HMAC-SHA256, secret from env SESSION_SECRET.
import crypto from 'node:crypto';

export const COOKIE = 'upc_session';
export const MAX_AGE = 14 * 24 * 3600; // 14 days

function secret() {
  const s = process.env.SESSION_SECRET || '';
  if (s.length < 32) throw new Error('session_secret_missing');
  return s;
}
const sign = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

export function makeSession(email) {
  const now = Math.floor(Date.now() / 1000);
  const data = Buffer.from(JSON.stringify({ e: email, iat: now, exp: now + MAX_AGE })).toString('base64url');
  return data + '.' + sign(data);
}

export function readSession(req) {
  const raw = req.headers.get('cookie') || '';
  const m = raw.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!m) return null;
  const val = m.slice(COOKIE.length + 1);
  const [data, sig] = val.split('.');
  if (!data || !sig) return null;
  let expected;
  try { expected = sign(data); } catch { return null; }
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!p.e || typeof p.exp !== 'number' || p.exp < Math.floor(Date.now() / 1000)) return null;
    return { email: String(p.e).toLowerCase() };
  } catch { return null; }
}

export function sessionCookie(value) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`;
}
export function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
