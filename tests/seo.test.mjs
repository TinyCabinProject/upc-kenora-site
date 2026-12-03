// Public SEO: titles, meta tags, JSON-LD, robots.txt and sitemap.xml.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { req, resetStores, login } from './helpers.mjs';
import {
  createRenderer, renderPath, churchJsonLd, robotsTxt, sitemapXml, homeTitle, defaultMetaDescription,
} from '../lib/render.mjs';

test.beforeEach(() => resetStores());

const siteFn = (await import('../netlify/functions/site.mjs')).default;

function seed() {
  return JSON.parse(fs.readFileSync(new URL('../netlify/generated/seed-content.json', import.meta.url), 'utf8'));
}

test('homepage has title, description, canonical, Open Graph, Twitter, lang, and Church JSON-LD', async () => {
  const r = await siteFn(req('/'));
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<html lang="en-CA">/);
  assert.match(html, /<title>UPC Kenora \| United Pentecostal Church of Kenora, Ontario<\/title>/);
  assert.match(html, /<meta name="description" content="United Pentecostal Church of Kenora at 409 Sixth St S, Kenora, ON P9N 1N2\. Service times: Sunday Morning Service 10:00 am, Sunday Evening Service 7:00 pm, Wednesday Bible Study 7:00 pm\. Pastor Robert Wittmeier\.">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/upckenora\.netlify\.app\/">/);
  assert.match(html, /<meta property="og:type" content="website">/);
  assert.match(html, /<meta property="og:title" content="UPC Kenora \| United Pentecostal Church of Kenora, Ontario">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/upckenora\.netlify\.app\/">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/upckenora\.netlify\.app\/images\/uploads\/church-building\.jpg">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.doesNotMatch(html, /<meta name="robots"/);
  assert.doesNotMatch(html, /noindex/);
  const m = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/);
  assert.ok(m, 'JSON-LD script');
  const ld = JSON.parse(m[1]);
  assert.deepEqual(ld['@type'], ['Church', 'PlaceOfWorship']);
  assert.equal(ld.name, 'United Pentecostal Church of Kenora');
  assert.equal(ld.url, 'https://upckenora.netlify.app/');
  assert.equal(ld.telephone, '+18074672876');
  assert.equal(ld.email, 'upckenora@gmail.com');
  assert.equal(ld.address.streetAddress, '409 Sixth St S');
  assert.equal(ld.address.addressLocality, 'Kenora');
  assert.equal(ld.address.addressRegion, 'ON');
  assert.equal(ld.address.postalCode, 'P9N 1N2');
  assert.equal(ld.address.addressCountry, 'CA');
  assert.deepEqual(ld.sameAs, ['https://www.facebook.com/groups/1973772196214034']);
  assert.equal(ld.image, 'https://upckenora.netlify.app/images/uploads/church-building.jpg');
  assert.equal(ld.employee.name, 'Pastor Robert Wittmeier');
  const hours = ld.openingHoursSpecification;
  assert.equal(hours.length, 3);
  assert.deepEqual(hours.map((h) => [h.dayOfWeek, h.opens, h.name]), [
    ['Sunday', '10:00', 'Sunday Morning Service 10:00 am'],
    ['Sunday', '19:00', 'Sunday Evening Service 7:00 pm'],
    ['Wednesday', '19:00', 'Wednesday Bible Study 7:00 pm'],
  ]);
  // Red banner still has all three times; the white Service Times section stays hidden.
  assert.match(html, /<ul class="hero-times">[\s\S]*Sunday Morning Service[\s\S]*Sunday Evening Service[\s\S]*Wednesday Bible Study/);
  assert.doesNotMatch(html, /id="services"/);
  assert.doesNotMatch(html, /<ul class="times">/);
});

test('custom pages and the thank-you page have titles, canonicals and social tags', async () => {
  const page = await siteFn(req('/ministries/'));
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<title>Ministries \| UPC of Kenora<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/upckenora\.netlify\.app\/ministries\/">/);
  assert.match(html, /<meta property="og:type" content="article">/);
  assert.doesNotMatch(html, /noindex/);
  const thanks = createRenderer(seed()).thanks();
  assert.match(thanks, /<title>Thank you — UPC of Kenora<\/title>/);
  assert.match(thanks, /<link rel="canonical" href="https:\/\/upckenora\.netlify\.app\/thanks\.html">/);
  assert.match(thanks, /<meta name="robots" content="noindex">/);
  const missing = renderPath(seed(), '/nope/');
  assert.equal(missing.status, 404);
  assert.match(missing.html, /<meta name="robots" content="noindex">/);
});

test('google-site-verification meta tag and HTML file are present when configured', () => {
  const TOKEN = '5Jg73um0s70X1jbmeQl4COT6ZfKXy_LHl91JrArw6TY';
  const TAG = `<meta name="google-site-verification" content="${TOKEN}" />`;
  const base = seed();
  assert.equal(base.seo.google_site_verification, TOKEN);
  const home = createRenderer(base).home();
  assert.ok(home.includes(TAG), 'exact Google HTML-tag snippet in <head>');
  assert.match(home.split('</head>')[0], /google-site-verification/);
  const empty = createRenderer({ ...base, seo: { ...base.seo, google_site_verification: '' } }).home();
  assert.doesNotMatch(empty, /google-site-verification/);
  const other = createRenderer({ ...base, seo: { ...base.seo, google_site_verification: 'abc-verify-token' } }).home();
  assert.ok(other.includes('<meta name="google-site-verification" content="abc-verify-token" />'));
  const file = new URL('../public/google18e229f41f4555d8.html', import.meta.url);
  assert.ok(fs.existsSync(file));
  assert.equal(fs.readFileSync(file, 'utf8'), 'google-site-verification: google18e229f41f4555d8.html');
});

test('robots.txt allows all and points at the sitemap; the site function serves a live sitemap', async () => {
  const c = seed();
  const robots = robotsTxt(c);
  assert.equal(robots, 'User-agent: *\nAllow: /\n\nSitemap: https://upckenora.netlify.app/sitemap.xml\n');
  assert.ok(fs.existsSync(new URL('../public/robots.txt', import.meta.url)));
  assert.equal(fs.readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8'), robots);
  assert.ok(!fs.existsSync(new URL('../public/sitemap.xml', import.meta.url)), 'sitemap is served by the site function, not a frozen static file');
  const res = await siteFn(req('/sitemap.xml'));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/xml/);
  const xml = await res.text();
  assert.match(xml, /<loc>https:\/\/upckenora\.netlify\.app\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/upckenora\.netlify\.app\/ministries\/<\/loc>/);
  assert.doesNotMatch(xml, /thanks|staff|admin|robots/);
  const hidden = sitemapXml({ ...c, pages: c.pages.map((p) => ({ ...p, visible: false })) });
  assert.doesNotMatch(hidden, /ministries/);
  assert.match(hidden, /<loc>https:\/\/upckenora\.netlify\.app\/<\/loc>/);
});


test('live sitemap omits pages hidden in the Church Login', async () => {
  const content = (await import('../netlify/functions/content-api.mjs')).default;
  const admin = await login('adam@calvarykenora.ca');
  const r = await content(req('/api/content', { method: 'POST', cookie: admin, body: { editor: 'layout', data: { pages: [{ slug: 'ministries', visible: false }] } } }));
  assert.equal(r.status, 200);
  const xml = await (await siteFn(req('/sitemap.xml'))).text();
  assert.doesNotMatch(xml, /ministries/);
  assert.match(xml, /<loc>https:\/\/upckenora\.netlify\.app\/<\/loc>/);
  assert.equal((await siteFn(req('/ministries/'))).status, 404);
});

test('JSON-LD and titles use only provided content, and a custom SEO description wins', () => {
  const c = {
    site: { church_name: 'Test Church', short_name: 'Test', address_line1: '1 Main' },
    homepage: { sections: [] },
    pages: [],
    seo: { site_url: 'https://example.test', title: 'Custom Title', description: 'Custom blurb.' },
  };
  assert.equal(homeTitle(c), 'Custom Title');
  assert.equal(defaultMetaDescription(c), 'Custom blurb.');
  const ld = churchJsonLd(c);
  assert.equal(ld.name, 'Test Church');
  assert.equal(ld.url, 'https://example.test/');
  assert.equal(ld.address.streetAddress, '1 Main');
  assert.equal(ld.sameAs, undefined);
  assert.equal(ld.openingHoursSpecification, undefined);
  assert.equal(ld.employee, undefined);
});
