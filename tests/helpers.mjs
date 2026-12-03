// Test helpers: in-memory Blobs stores, a mock Google signing key, request builder.
import crypto from 'node:crypto';

process.env.SESSION_SECRET = crypto.randomBytes(32).toString('hex');
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
delete process.env.RESEND_API_KEY;
delete process.env.STAFF_FROM_EMAIL;

export const { __setJwksForTests } = await import('../netlify/staff/lib/google.mjs');
export const { __setStoreForTests } = await import('../netlify/staff/lib/store.mjs');

export function memStore() {
  const m = new Map();
  return {
    m,
    async get(k, o) { if (!m.has(k)) return null; const v = m.get(k); return o && o.type === 'json' ? JSON.parse(v.data) : v.data; },
    async setJSON(k, v) { m.set(k, { data: JSON.stringify(v) }); },
    async set(k, data, o) { m.set(k, { data, metadata: (o && o.metadata) || {} }); },
    async getWithMetadata(k) { return m.has(k) ? { data: m.get(k).data, metadata: m.get(k).metadata } : null; },
  };
}
export const stores = { staff: memStore(), content: memStore(), images: memStore() };
__setStoreForTests('staff-portal', stores.staff);
__setStoreForTests('site-content', stores.content);
__setStoreForTests('site-images', stores.images);
export function resetStores() { for (const s of Object.values(stores)) s.m.clear(); }

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
__setJwksForTests({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] });

export const ORIGIN = 'https://upckenora.netlify.app';
export function token(claims = {}, { key = privateKey, kid = 'k1' } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    iss: 'https://accounts.google.com', aud: process.env.GOOGLE_CLIENT_ID, sub: '123',
    email: 'adam@calvarykenora.ca', email_verified: true, name: 'Adam', iat: now, exp: now + 3600, ...claims,
  })).toString('base64url');
  const sig = crypto.sign('RSA-SHA256', Buffer.from(header + '.' + payload), key).toString('base64url');
  return header + '.' + payload + '.' + sig;
}
export function req(path, { method = 'GET', body, cookie, origin = ORIGIN, ctype } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = ctype || 'application/json';
  if (cookie) headers.cookie = cookie;
  if (origin && method !== 'GET') headers.origin = origin;
  const b = body === undefined ? undefined : (ctype ? body : JSON.stringify(body));
  return new Request(ORIGIN + path, { method, headers, body: b });
}
export const api = (await import('../netlify/functions/staff-api.mjs')).default;
export async function login(email) {
  const r = await api(req('/api/staff/login', { method: 'POST', body: { credential: token({ email }) } }));
  if (r.status !== 200) throw new Error('login failed for ' + email + ': ' + r.status);
  return r.headers.get('set-cookie').split(';')[0];
}
