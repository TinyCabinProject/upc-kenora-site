// Church Login (staff portal) tests, ported from Calvary's tests/staff.test.mjs + email-login.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { api, req, token, login, stores, resetStores } from './helpers.mjs';

const page = (await import('../netlify/functions/staff-page.mjs')).default;
const email = await import('../netlify/staff/lib/email-link.mjs');

test.beforeEach(() => resetStores());

test('config returns the client ID when set up', async () => {
  const j = await (await api(req('/api/staff/config'))).json();
  assert.equal(j.clientId, process.env.GOOGLE_CLIENT_ID);
  assert.equal(j.ready, true);
  assert.equal(j.emailLogin, false);
});

test('config is graceful when GOOGLE_CLIENT_ID / SESSION_SECRET are missing', async () => {
  const saved = { g: process.env.GOOGLE_CLIENT_ID, s: process.env.SESSION_SECRET };
  delete process.env.GOOGLE_CLIENT_ID;
  try {
    const r = await api(req('/api/staff/config'));
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ready, false); assert.equal(j.clientId, ''); assert.match(j.message, /being set up/);
    const l = await api(req('/api/staff/login', { method: 'POST', body: { credential: token() } }));
    assert.equal(l.status, 503);
    process.env.GOOGLE_CLIENT_ID = saved.g; delete process.env.SESSION_SECRET;
    assert.equal((await (await api(req('/api/staff/config'))).json()).ready, false);
  } finally { process.env.GOOGLE_CLIENT_ID = saved.g; process.env.SESSION_SECRET = saved.s; }
});

test('me and admin are 401 without a session; /staff/ redirects to /staff-login/', async () => {
  assert.equal((await api(req('/api/staff/me'))).status, 401);
  assert.equal((await api(req('/api/staff/admin'))).status, 401);
  const r = await page(req('/staff/'));
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/staff-login/');
  assert.equal((await page(req('/staff'))).status, 301);
});

test('token checks: bad audience, issuer, signature, expiry, unverified email, unknown kid', async () => {
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const now = Math.floor(Date.now() / 1000);
  const bad = [
    token({ aud: 'someone-else' }), token({ iss: 'https://evil.example' }), token({}, { key: other }),
    token({ exp: now - 3600 }), token({ email_verified: false }), token({}, { kid: 'nope' }), 'not.a.jwt',
  ];
  for (const t of bad) {
    const r = await api(req('/api/staff/login', { method: 'POST', body: { credential: t } }));
    assert.equal(r.status, 401);
  }
});

test('seed admins can sign in; the cookie is HttpOnly/Secure/SameSite=Lax; /staff/ serves the dashboard', async () => {
  for (const e of ['adam@calvarykenora.ca', 'UPCKenora@gmail.com']) {
    const r = await api(req('/api/staff/login', { method: 'POST', body: { credential: token({ email: e }) } }));
    assert.equal(r.status, 200, e);
    const sc = r.headers.get('set-cookie');
    assert.match(sc, /^upc_session=/); assert.match(sc, /HttpOnly/); assert.match(sc, /Secure/); assert.match(sc, /SameSite=Lax/);
    const cookie = sc.split(';')[0];
    const me = await (await api(req('/api/staff/me', { cookie }))).json();
    assert.equal(me.isAdmin, true);
    assert.ok(Object.values(me.perms).every(Boolean));
    const p = await page(req('/staff/', { cookie }));
    assert.equal(p.status, 200);
    const html = await p.text();
    assert.match(html, /Church Login/); assert.match(html, /Show on website/); assert.match(html, /Manage staff/);
    assert.doesNotMatch(html, /calvary|merch/i);
  }
});

test('adamakmartens@gmail.com is not in the seed (steering change)', async () => {
  const r = await api(req('/api/staff/login', { method: 'POST', body: { credential: token({ email: 'adamakmartens@gmail.com' }) } }));
  assert.equal(r.status, 403);
});

test('tampered or foreign cookies are rejected', async () => {
  const cookie = await login('adam@calvarykenora.ca');
  const [name, val] = cookie.split('=');
  const [data, sig] = val.split('.');
  const forged = Buffer.from(JSON.stringify({ e: 'adam@calvarykenora.ca', iat: 0, exp: 9e9 })).toString('base64url');
  assert.equal((await api(req('/api/staff/me', { cookie: `${name}=${forged}.${sig}` }))).status, 401);
  assert.equal((await api(req('/api/staff/me', { cookie: `${name}=${data}.AAAA` }))).status, 401);
});

test('POSTs need a same-origin Origin header', async () => {
  const r = await api(req('/api/staff/login', { method: 'POST', body: { credential: token() }, origin: 'https://evil.example' }));
  assert.equal(r.status, 403);
});

test('unknown Google account gets not_staff, can request access, admin approves with checkboxes', async () => {
  const r = await api(req('/api/staff/login', { method: 'POST', body: { credential: token({ email: 'helper@gmail.com', name: 'Helper' }) } }));
  assert.equal(r.status, 403);
  assert.equal((await r.json()).error, 'not_staff');
  const rq = await api(req('/api/staff/request', { method: 'POST', body: { credential: token({ email: 'helper@gmail.com', name: 'Helper' }), note: 'I run <b>Sunday School</b>' } }));
  assert.equal(rq.status, 200);
  const admin = await login('upckenora@gmail.com');
  let d = await (await api(req('/api/staff/admin', { cookie: admin }))).json();
  assert.equal(d.requests.length, 1);
  assert.doesNotMatch(d.requests[0].note, /</);
  assert.ok(d.perms.some((p) => p.id === 'show_on_website'));
  const save = await api(req('/api/staff/admin', { method: 'POST', cookie: admin, body: { action: 'save', index: -1, person: { emails: 'helper@gmail.com', name: 'Helper', events: true, gallery: true, admin: false, bogus: true } } }));
  assert.equal(save.status, 200);
  d = await (await api(req('/api/staff/admin', { cookie: admin }))).json();
  assert.equal(d.requests.length, 0, 'approved request is cleared');
  const helper = d.people.find((p) => p.emails.includes('helper@gmail.com'));
  assert.equal(helper.events, true); assert.equal(helper.pages, false); assert.equal(helper.bogus, undefined);
  const hc = await login('helper@gmail.com');
  const me = await (await api(req('/api/staff/me', { cookie: hc }))).json();
  assert.equal(me.isAdmin, false); assert.equal(me.perms.events, true); assert.equal(me.perms.church_details, false);
  assert.equal((await api(req('/api/staff/admin', { cookie: hc }))).status, 403);
});

test('admin rules: one admin always, cannot remove own admin, no duplicate emails', async () => {
  const admin = await login('adam@calvarykenora.ca');
  const d = await (await api(req('/api/staff/admin', { cookie: admin }))).json();
  const iAdam = d.people.findIndex((p) => p.emails.includes('adam@calvarykenora.ca'));
  const iUpc = d.people.findIndex((p) => p.emails.includes('upckenora@gmail.com'));
  let r = await api(req('/api/staff/admin', { method: 'POST', cookie: admin, body: { action: 'save', index: iAdam, person: { emails: 'adam@calvarykenora.ca', admin: false } } }));
  assert.equal((await r.json()).error, 'cannot_remove_own_admin');
  r = await api(req('/api/staff/admin', { method: 'POST', cookie: admin, body: { action: 'save', index: -1, person: { emails: 'upckenora@gmail.com' } } }));
  assert.equal((await r.json()).error, 'email_in_use');
  r = await api(req('/api/staff/admin', { method: 'POST', cookie: admin, body: { action: 'remove', index: iUpc } }));
  assert.equal(r.status, 200);
  r = await api(req('/api/staff/admin', { method: 'POST', cookie: admin, body: { action: 'remove', index: 0 } }));
  assert.equal(r.status, 400);
  assert.ok(stores.staff.m.has('staff'));
});

test('email sign-in link is off without RESEND_API_KEY + STAFF_FROM_EMAIL', async () => {
  const r = await api(req('/api/staff/email-link', { method: 'POST', body: { email: 'adam@calvarykenora.ca' } }));
  assert.equal(r.status, 503);
});

test('email sign-in link: sends only to staff, link signs in, tampered link fails', async () => {
  process.env.RESEND_API_KEY = 're_test'; process.env.STAFF_FROM_EMAIL = 'login@example.org';
  const sent = [];
  email.__setEmailFetchForTests(async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; });
  email.__clearEmailCooldownForTests();
  try {
    assert.equal((await (await api(req('/api/staff/config'))).json()).emailLogin, true);
    let r = await api(req('/api/staff/email-link', { method: 'POST', body: { email: 'stranger@gmail.com' } }));
    assert.equal(r.status, 200); assert.equal(sent.length, 0);
    r = await api(req('/api/staff/email-link', { method: 'POST', body: { email: 'upckenora@gmail.com' } }));
    assert.equal(r.status, 200); assert.equal(sent.length, 1);
    assert.match(sent[0].from, /login@example\.org/); assert.match(sent[0].subject, /UPC of Kenora/);
    const link = sent[0].text.match(/https:\/\/\S+/)[0];
    const ok = await api(req(new URL(link).pathname + new URL(link).search));
    assert.equal(ok.status, 302); assert.equal(ok.headers.get('location'), '/staff/'); assert.match(ok.headers.get('set-cookie'), /upc_session=/);
    const bad = await api(req('/api/staff/email-login?token=' + encodeURIComponent(new URL(link).searchParams.get('token') + 'x')));
    assert.equal(bad.headers.get('location'), '/staff-login/?error=link');
  } finally {
    delete process.env.RESEND_API_KEY; delete process.env.STAFF_FROM_EMAIL; email.__setEmailFetchForTests(null);
  }
});
