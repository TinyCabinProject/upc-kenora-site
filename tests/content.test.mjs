// Website content editors, picture uploads and the live site function.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { api, req, login, stores, resetStores } from './helpers.mjs';

const content = (await import('../netlify/functions/content-api.mjs')).default;
const site = (await import('../netlify/functions/site.mjs')).default;
const images = (await import('../netlify/functions/images.mjs')).default;
const siteConfig = (await import('../netlify/functions/site.mjs')).config;

test.beforeEach(() => resetStores());
const post = (cookie, editor, data) => content(req('/api/content', { method: 'POST', cookie, body: { editor, data } }));
const home = async () => (await site(req('/'))).text();

test('homepage still renders every current section from the seed, footer links to /staff-login/', async () => {
  const r = await site(req('/'));
  assert.equal(r.status, 200);
  const html = await r.text();
  for (const id of ['top', 'about', 'giving', 'visit', 'contact']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(html, /<ul class="hero-times">/);
  assert.match(html, /Sunday Morning Service/);
  assert.match(html, /Sunday Evening Service/);
  assert.match(html, /Wednesday Bible Study/);
  assert.doesNotMatch(html, /id="services"/);
  assert.doesNotMatch(html, /<ul class="times">/);
  assert.match(html, /You are welcome here\./);
  assert.match(html, /409 Sixth St S/);
  assert.match(html, /<a href="\/staff-login\/">Church Login<\/a>/);
  assert.doesNotMatch(html, /href="\/admin\/">Church Login/);
  assert.match(html, /name="contact"[^>]*data-netlify="true"/);
  const pg = await site(req('/ministries/'));
  assert.equal(pg.status, 200);
  assert.match(await pg.text(), /<h1>Ministries<\/h1>/);
  assert.equal((await site(req('/ministries'))).status, 301);
  assert.equal((await site(req('/nope/'))).status, 404);
});

test('the site function only takes GET and leaves api/staff/admin/static files alone', () => {
  assert.deepEqual(siteConfig.method, ['GET']);
  assert.equal(siteConfig.preferStatic, true);
  for (const p of ['/api/*', '/staff/*', '/staff-login/*', '/admin/*', '/robots.txt', '/google18e229f41f4555d8.html']) assert.ok(siteConfig.excludedPath.includes(p), p);
  assert.ok(!siteConfig.excludedPath.includes('/sitemap.xml'));
});

test('GET /api/content is public; POST needs a session and the right checkbox', async () => {
  const g = await content(req('/api/content'));
  assert.equal(g.status, 200);
  const c = await g.json();
  assert.equal(c.site.short_name, 'UPC of Kenora');
  assert.ok(c.homepage.sections.every((s) => s.key));
  assert.equal((await post(null, 'hero', { tagline: 'x' })).status, 401);
  const admin = await login('upckenora@gmail.com');
  await api(req('/api/staff/admin', { method: 'POST', cookie: admin, body: { action: 'save', index: -1, person: { emails: 'helper@gmail.com', events: true } } }));
  const helper = await login('helper@gmail.com');
  assert.equal((await post(helper, 'hero', { tagline: 'x' })).status, 403);
  assert.equal((await post(helper, 'layout', { sections: [] })).status, 403);
  assert.equal((await post(helper, 'events', { events: [{ title: 'Carol Sing', date: '2099-12-20T00:00:00.000Z', body: 'All welcome' }] })).status, 200);
  assert.equal((await post(helper, 'nope', {})).status, 400);
  const bad = await content(req('/api/content', { method: 'POST', cookie: helper, origin: 'https://evil.example', body: { editor: 'events', data: { events: [] } } }));
  assert.equal(bad.status, 403);
});

test('Show on website: unticking hides a section, reorder works, adding sections, pages on/off', async () => {
  const admin = await login('adam@calvarykenora.ca');
  const c = await (await content(req('/api/content'))).json();
  const keys = c.homepage.sections.map((s) => s.key);
  const giving = keys.find((k) => k.startsWith('giving'));
  const order = [keys[0], giving, ...keys.slice(1).filter((k) => k !== giving)];
  let r = await post(admin, 'layout', { sections: order.map((k) => ({ key: k, hidden: k === giving })) });
  assert.equal(r.status, 200);
  let html = await home();
  assert.doesNotMatch(html, /id="giving"/);
  assert.match(html, /id="about"/);
  r = await post(admin, 'layout', { sections: order.map((k) => ({ key: k, hidden: false })) });
  html = await home();
  assert.ok(html.indexOf('id="giving"') < html.indexOf('id="services"'), 'giving moved above services');
  r = await post(admin, 'layout', { add: ['gallery', 'events'] });
  html = await home();
  assert.match(html, /id="gallery"/); assert.match(html, /id="events"/);
  assert.equal((await post(admin, 'layout', { add: ['merch'] })).status, 400);
  r = await post(admin, 'layout', { pages: [{ slug: 'ministries', visible: false }] });
  assert.equal((await site(req('/ministries/'))).status, 404);
  assert.doesNotMatch(await home(), /href="\/ministries\/"/);
  assert.ok(stores.content.m.has('homepage'));
});

test('church details, welcome, about, giving and messages show up live (escaped)', async () => {
  const admin = await login('adam@calvarykenora.ca');
  let r = await post(admin, 'details', { address_line1: '1 Test Rd', address_line2: 'Kenora, ON', phone_display: '807-555-0100', email: 'office@example.org', facebook_url: 'https://www.facebook.com/share/g/1KaMUnZa9o/', facebook_label: 'Our group', services: [{ day: 'Sunday', time: '11:00 am' }] });
  assert.equal(r.status, 200);
  r = await post(admin, 'hero', { tagline: 'Hello <Kenora>', hero_text: 'Come & see', hero_image: '/images/uploads/church-building.jpg', show_times: true });
  assert.equal(r.status, 200);
  r = await post(admin, 'about', { title: 'Who we are', body: 'Para one.\n\nPara two.', image: '', pastor_line: 'Pastor Rob' });
  r = await post(admin, 'giving', { title: 'Give', body: 'Thanks', etransfer_email: 'give@example.org' });
  const html = await home();
  for (const s of ['1 Test Rd', 'tel:+18075550100', 'office@example.org', 'Our group', '11:00 am', 'Hello &lt;Kenora&gt;', 'Come &amp; see', 'Who we are', '<p>Para two.</p>', 'give@example.org', 'Pastor Rob']) assert.ok(html.includes(s), s);
  assert.equal((await post(admin, 'hero', { tagline: 'x', hero_image: 'javascript:alert(1)' })).status, 400);
  assert.equal((await post(admin, 'details', { email: 'not-an-email' })).status, 400);
  assert.equal((await post(admin, 'messages', { page_url: 'https://example.com/x' })).status, 400);
  r = await post(admin, 'messages', { page_url: 'https://www.facebook.com/upckenora', heading: 'Sunday Messages' });
  assert.equal(r.status, 200);
  const h2 = await home();
  assert.match(h2, /facebook\.com\/plugins\/page\.php/); assert.match(h2, /Sunday Messages/);
});

test('events, gallery and custom pages', async () => {
  const admin = await login('upckenora@gmail.com');
  await post(admin, 'layout', { add: ['events', 'gallery'] });
  let r = await post(admin, 'events', { events: [
    { title: 'Christmas Service', date: '2099-12-24T23:00:00.000Z', body: 'Join us', image: '' },
    { title: 'Old event', date: '2001-01-01T00:00:00.000Z' },
    { title: 'Hidden', date: '2099-01-01T00:00:00.000Z', visible: false },
  ] });
  assert.equal(r.status, 200);
  assert.equal((await post(admin, 'events', { events: [{ title: '' }] })).status, 400);
  r = await post(admin, 'gallery', { photos: [{ image: '/api/images/0123456789abcdef01234567.jpg', caption: 'Picnic' }] });
  assert.equal(r.status, 200);
  let html = await home();
  assert.match(html, /Christmas Service/); assert.doesNotMatch(html, /Old event|>Hidden</);
  assert.match(html, /\/api\/images\/0123456789abcdef01234567\.jpg/); assert.match(html, /Picnic/);
  r = await post(admin, 'pages', { pages: [
    { slug: 'ministries', title: 'Ministries', body: 'Updated text' },
    { title: 'Sunday School', body: '## Kids\n\nFun for all', cover_image: '' },
    { title: 'Admin' },
  ] });
  assert.equal(r.status, 200);
  const saved = (await r.json()).content.pages;
  assert.deepEqual(saved.map((p) => p.slug), ['ministries', 'sunday-school', 'admin-page']);
  const ss = await site(req('/sunday-school/'));
  assert.equal(ss.status, 200);
  const sh = await ss.text();
  assert.match(sh, /<h2>Kids<\/h2>/);
  html = await home();
  assert.match(html, /href="\/sunday-school\/"/);
  assert.doesNotMatch(await (await site(req('/ministries/'))).text(), /Sample page/);
});

test('picture uploads: need a permission, sniffed type, served back', async () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);
  const up = (cookie, body, ctype = 'image/jpeg') => images(req('/api/images', { method: 'POST', cookie, body, ctype }));
  assert.equal((await up(null, jpg)).status, 401);
  const admin = await login('adam@calvarykenora.ca');
  assert.equal((await up(admin, Buffer.from('<svg></svg>'), 'image/svg+xml')).status, 415);
  assert.equal((await up(admin, Buffer.from('hello world!'), 'image/jpeg')).status, 415);
  const r = await up(admin, jpg);
  assert.equal(r.status, 200);
  const { url } = await r.json();
  assert.match(url, /^\/api\/images\/[a-f0-9]{24}\.jpg$/);
  const g = await images(req(url));
  assert.equal(g.status, 200); assert.equal(g.headers.get('content-type'), 'image/jpeg');
  assert.equal((await images(req('/api/images/../../x'))).status, 404);
});

test('broken Blobs falls back to the seed instead of breaking the homepage', async () => {
  const { __setStoreForTests } = await import('../netlify/staff/lib/store.mjs');
  __setStoreForTests('site-content', { async get() { throw new Error('blobs down'); } });
  const r = await site(req('/'));
  assert.equal(r.status, 200);
  assert.match(await r.text(), /You are welcome here\./);
  __setStoreForTests('site-content', stores.content);
});

test('static login page: friendly set-up message, no Calvary leftovers; /admin still built', () => {
  const html = fs.readFileSync(new URL('../public/staff-login/index.html', import.meta.url), 'utf8');
  assert.match(html, /Sign-in is being set up/);
  assert.match(html, /accounts\.google\.com\/gsi\/client/);
  assert.match(html, /Request access/);
  assert.doesNotMatch(html, /calvary|merch/i);
  assert.ok(fs.existsSync(new URL('../public/admin/index.html', import.meta.url)));
  assert.ok(fs.existsSync(new URL('../public/forms.html', import.meta.url)));
  assert.ok(!fs.existsSync(new URL('../public/index.html', import.meta.url)), 'homepage is served by the site function');
});
