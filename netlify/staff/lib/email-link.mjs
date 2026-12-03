// Short-lived signed email sign-in links, plus optional Resend delivery.
// Disabled unless RESEND_API_KEY and STAFF_FROM_EMAIL (an address on a domain verified in Resend) are set.
import crypto from 'node:crypto';

export const fromEmail = () => (process.env.STAFF_FROM_EMAIL || '').trim();
export const FROM_NAME = 'UPC of Kenora';
export const LINK_TTL = 20 * 60; // 20 minutes

export function emailLoginEnabled() {
  return !!(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim() && fromEmail());
}

function secret() {
  const s = process.env.SESSION_SECRET || '';
  if (s.length < 32) throw new Error('session_secret_missing');
  return s;
}
const sign = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

export function makeEmailLink(email) {
  const now = Math.floor(Date.now() / 1000);
  const data = Buffer.from(JSON.stringify({
    e: String(email || '').toLowerCase(),
    iat: now,
    exp: now + LINK_TTL,
    p: 'el',
  })).toString('base64url');
  return data + '.' + sign(data);
}

export function readEmailLink(token) {
  const val = String(token || '');
  const [data, sig] = val.split('.');
  if (!data || !sig) return null;
  let expected;
  try { expected = sign(data); } catch { return null; }
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (p.p !== 'el' || !p.e || typeof p.exp !== 'number' || p.exp < Math.floor(Date.now() / 1000)) return null;
    return { email: String(p.e).toLowerCase() };
  } catch { return null; }
}

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
export function validEmail(s) {
  const e = String(s || '').trim().toLowerCase();
  return EMAIL_RE.test(e) && e.length <= 254 ? e : '';
}

let fetchImpl = (...a) => fetch(...a);
export function __setEmailFetchForTests(f) { fetchImpl = f || ((...a) => fetch(...a)); }

const lastSent = new Map(); // email -> timestamp, tests + warm instances only
export function __clearEmailCooldownForTests() { lastSent.clear(); }

export function onCooldown(email, now = Date.now()) {
  const prev = lastSent.get(email) || 0;
  return now - prev < 60_000;
}
export function markSent(email, now = Date.now()) { lastSent.set(email, now); }

export function emailLoginUrl(req, token) {
  const base = new URL(req.url);
  return `${base.protocol}//${base.host}/api/staff/email-login?token=${encodeURIComponent(token)}`;
}

export async function sendSignInEmail({ to, url }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('email_login_off');
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + key,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: `${FROM_NAME} <${fromEmail()}>`,
      to: [to],
      subject: 'Your UPC of Kenora Church Login link',
      text: 'Open this link to sign in. It expires in 20 minutes.\n\n' + url + '\n',
      html: '<p>Open this link to sign in. It expires in 20 minutes.</p><p><a href="' + url + '">Sign in</a></p>',
    }),
  });
  if (!res || !res.ok) throw new Error('send_failed');
  return true;
}
