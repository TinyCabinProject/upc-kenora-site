// Live website content = repo seed (built by build.js) with portal edits from Netlify Blobs on top.
// Each area (site, homepage, events, gallery, pages) is replaced as a whole once it is saved from
// the Church Login; areas nobody has saved keep following the repo (and Decap /admin).
import seed from '../../generated/seed-content.json' with { type: 'json' };
import { loadContentEdits, saveContentArea } from './store.mjs';
import { keySections, slugify, RESERVED_SLUGS } from '../../../lib/render.mjs';

const clone = (v) => JSON.parse(JSON.stringify(v));
export const SEED = seed;

export function mergeContent(base, edits) {
  const c = clone(base);
  for (const [k, v] of Object.entries(edits || {})) if (v != null) c[k] = clone(v);
  c.homepage = { ...(c.homepage || {}), sections: keySections((c.homepage && c.homepage.sections) || []) };
  if (!Array.isArray(c.events)) c.events = [];
  if (!Array.isArray(c.pages)) c.pages = [];
  if (!c.gallery || !Array.isArray(c.gallery.photos)) c.gallery = { photos: [] };
  return c;
}

export async function loadContent() {
  let edits = {};
  try { edits = await loadContentEdits(); } catch (e) { console.error('content load', e && e.message); }
  return mergeContent(seed, edits);
}

// ---------- validation helpers ----------
export const txt = (s, max = 500) => String(s ?? '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim().slice(0, max);
export const line = (s, max = 200) => txt(s, max).replace(/\n+/g, ' ');
export function img(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  if (/^\/api\/images\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(s)) return s;
  if (/^\/images\/[\w./-]+$/.test(s) && !s.includes('..')) return s;
  if (/^https:\/\/[^\s"'<>()]+$/.test(s) && s.length < 600) return s;
  throw new Error('bad_image');
}
export function link(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s) && s.length < 600) return s;
  throw new Error('bad_link');
}
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
function email(s) {
  const e = String(s || '').trim();
  if (!e) return '';
  if (!EMAIL_RE.test(e) || e.length > 254) throw new Error('bad_email');
  return e;
}
const fbUrl = (u) => {
  const s = link(u);
  if (s && !/^https?:\/\/(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.com)\//i.test(s)) throw new Error('not_facebook');
  return s;
};
const isTrue = (v) => v === true || v === 'true';

function firstOf(sections, type) { return sections.find((s) => s.type === type); }
function ensureSection(sections, type, defaults) {
  let s = firstOf(sections, type);
  if (!s) {
    s = { type, ...defaults };
    const at = sections.findIndex((x) => x.type === 'visit' || x.type === 'contact');
    if (at >= 0) sections.splice(at, 0, s); else sections.push(s);
  }
  return s;
}

export const ADDABLE = {
  events: { nav_label: 'Events', title: 'Special Events', intro: '', empty_text: 'No special events are scheduled right now.' },
  gallery: { nav_label: 'Gallery', title: 'Photo Gallery', intro: '', empty_text: 'Photos coming soon.' },
  facebook: { nav_label: '', heading: 'Recent Messages', intro: '', page_url: '', height: 600 },
};

// Which permission each editor needs, and which areas it writes.
export const EDITORS = {
  details: { perm: 'church_details' },
  hero: { perm: 'homepage_text' },
  about: { perm: 'homepage_text' },
  giving: { perm: 'homepage_text' },
  messages: { perm: 'messages' },
  layout: { perm: 'show_on_website' },
  events: { perm: 'events' },
  gallery: { perm: 'gallery' },
  pages: { perm: 'pages' },
};

// Applies one editor's save to the merged content. Returns the list of areas that changed.
// Throws Error('bad_...') on invalid input.
export function applyEdit(c, editor, d) {
  if (!d || typeof d !== 'object') throw new Error('bad_data');
  const secs = c.homepage.sections;
  switch (editor) {
    case 'details': {
      const site = c.site;
      if ('church_name' in d) site.church_name = line(d.church_name, 120) || site.church_name;
      site.address_line1 = line(d.address_line1, 120);
      site.address_line2 = line(d.address_line2, 120);
      site.phone_display = line(d.phone_display, 40);
      const digits = site.phone_display.replace(/\D/g, '');
      site.phone_link = digits ? (digits.length === 10 ? '+1' + digits : '+' + digits) : '';
      site.email = email(d.email);
      site.facebook_url = link(d.facebook_url);
      site.facebook_label = line(d.facebook_label, 80) || 'Join us on Facebook';
      const changed = ['site'];
      if (Array.isArray(d.services)) {
        const list = d.services.slice(0, 20).map((s) => ({ day: line(s && s.day, 40), time: line(s && s.time, 60), ...(s && (s.hero_only === true || s.hero_only === 'true') ? { hero_only: true } : {}) })).filter((s) => s.day || s.time);
        ensureSection(secs, 'services', { nav_label: 'Services', title: 'Service Times', intro: '' }).services = list;
        changed.push('homepage');
      }
      return changed;
    }
    case 'hero': {
      const s = ensureSection(secs, 'hero', { nav_label: '' });
      s.tagline = line(d.tagline, 120);
      s.hero_text = txt(d.hero_text, 400);
      s.hero_image = img(d.hero_image);
      s.show_times = d.show_times !== false;
      return ['homepage'];
    }
    case 'about': {
      const s = ensureSection(secs, 'about', { nav_label: 'About' });
      s.title = line(d.title, 120) || 'About Us';
      s.body = txt(d.body, 6000);
      s.image = img(d.image);
      if ('pastor_line' in d) { const ct = firstOf(secs, 'contact'); if (ct) ct.pastor_line = line(d.pastor_line, 120); }
      return ['homepage'];
    }
    case 'giving': {
      const s = ensureSection(secs, 'giving', { nav_label: 'Giving' });
      s.title = line(d.title, 120) || 'Giving';
      s.body = txt(d.body, 3000);
      s.etransfer_email = email(d.etransfer_email);
      return ['homepage'];
    }
    case 'messages': {
      const s = ensureSection(secs, 'facebook', ADDABLE.facebook);
      s.page_url = fbUrl(d.page_url);
      s.heading = line(d.heading, 120) || 'Recent Messages';
      s.intro = txt(d.intro, 600);
      if (s.page_url && !('hidden' in d)) s.hidden = false;
      return ['homepage'];
    }
    case 'layout': {
      const changed = [];
      if (Array.isArray(d.add)) {
        for (const t of d.add.slice(0, 5)) {
          if (!ADDABLE[t]) throw new Error('bad_type');
          if (!firstOf(secs, t)) secs.push({ type: t, ...clone(ADDABLE[t]) });
        }
      }
      if (Array.isArray(d.sections)) {
        const byKey = new Map(keySections(secs).map((s) => [s.key, s]));
        const out = [];
        for (const it of d.sections.slice(0, 60)) {
          const s = it && byKey.get(String(it.key));
          if (!s) continue;
          byKey.delete(s.key);
          out.push({ ...s, hidden: isTrue(it.hidden) });
        }
        for (const s of byKey.values()) out.push(s); // anything left out keeps its place at the end
        c.homepage.sections = out;
      } else {
        c.homepage.sections = keySections(secs);
      }
      changed.push('homepage');
      if (Array.isArray(d.pages)) {
        const want = new Map(d.pages.map((p) => [String(p && p.slug), p]));
        for (const p of c.pages) {
          const w = want.get(String(p.slug));
          if (!w) continue;
          p.visible = !(w.visible === false);
          p.show_in_menu = !(w.show_in_menu === false);
        }
        changed.push('pages');
      }
      return changed;
    }
    case 'events': {
      if (!Array.isArray(d.events) || d.events.length > 50) throw new Error('bad_events');
      c.events = d.events.map((e, i) => {
        const title = line(e && e.title, 120);
        if (!title) throw new Error('event_title_required');
        const date = String((e && e.date) || '').trim();
        if (date && isNaN(new Date(date).getTime())) throw new Error('bad_date');
        return {
          id: String((e && e.id) || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40) || 'event-' + (i + 1),
          title, date: date.slice(0, 40), image: img(e.image), body: txt(e.body, 3000), visible: e.visible !== false,
        };
      });
      return ['events'];
    }
    case 'gallery': {
      if (!Array.isArray(d.photos) || d.photos.length > 200) throw new Error('bad_photos');
      c.gallery = { photos: d.photos.map((p) => ({ image: img(p && p.image), caption: line(p && p.caption, 200) })).filter((p) => p.image) };
      return ['gallery'];
    }
    case 'pages': {
      if (!Array.isArray(d.pages) || d.pages.length > 30) throw new Error('bad_pages');
      const old = new Map(c.pages.map((p) => [p.slug, p]));
      const used = new Set();
      c.pages = d.pages.map((p) => {
        const title = line(p && p.title, 120);
        if (!title) throw new Error('page_title_required');
        let slug = slugify(p.slug || '') || slugify(title) || 'page';
        if (RESERVED_SLUGS.has(slug)) slug += '-page';
        let u = slug, n = 2;
        while (used.has(u)) u = `${slug}-${n++}`;
        used.add(u);
        const prev = old.get(p.slug) || old.get(u) || {};
        const order = Number(p.menu_order);
        return {
          ...prev, title, slug: u, body: txt(p.body, 20000), cover_image: img(p.cover_image),
          show_in_menu: p.show_in_menu !== false, visible: p.visible !== false,
          menu_order: isNaN(order) ? (prev.menu_order ?? 10) : order, sample: false,
        };
      });
      return ['pages'];
    }
    default:
      throw new Error('bad_editor');
  }
}

export async function saveEdit(editor, data, by) {
  const c = await loadContent();
  const changed = applyEdit(c, editor, data);
  for (const area of changed) await saveContentArea(area, area === 'homepage' ? c.homepage : c[area], by);
  return c;
}
