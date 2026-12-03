// Shared HTML renderer for the public site. Used by build.js (static seed) and by the
// netlify/functions/site.mjs function (live content from the staff portal, Netlify Blobs).
// Pure: takes a content object, returns HTML strings. No fs, no network.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const paras = s => String(s ?? '').split(/\n{2,}/).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g,'<br>')}</p>`).join('\n');
export const safeUrl = u => /^(https?:|mailto:|tel:|\/|#)/i.test(u || '') ? u : '#';
export const truthy = v => v === true || v === 'true';

export function inlineMd(escaped) {
  let h = escaped;
  h = h.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, u) => {
    const url = safeUrl(String(u).replace(/&amp;/g, '&'));
    return `<img src="${esc(url)}" alt="${alt}">`;
  });
  h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => {
    const url = safeUrl(String(u).replace(/&amp;/g, '&'));
    return `<a href="${esc(url)}">${t}</a>`;
  });
  h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/__(.+?)__/g, '<strong>$1</strong>');
  h = h.replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/_(.+?)_/g, '<em>$1</em>');
  return h;
}
export function md(s) {
  const lines = String(s ?? '').replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  const isFence = line =>
    /^(#{1,6})\s+/.test(line) || /^>\s?/.test(line) || /^\s*[-*+]\s+/.test(line) || /^\s*\d+\.\s+/.test(line);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const hm = line.match(/^(#{1,6})\s+(.+)$/);
    if (hm) {
      const n = hm[1].length;
      out.push(`<h${n}>${inlineMd(esc(hm[2]))}</h${n}>`);
      i++; continue;
    }
    if (/^>\s?/.test(line)) {
      const bits = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        bits.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      out.push(`<blockquote>${inlineMd(esc(bits.join('\n'))).replace(/\n/g, '<br>')}</blockquote>`);
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${inlineMd(esc(lines[i].replace(/^\s*[-*+]\s+/, '')))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${inlineMd(esc(lines[i].replace(/^\s*\d+\.\s+/, '')))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !isFence(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    out.push(`<p>${inlineMd(esc(para.join('\n'))).replace(/\n/g, '<br>')}</p>`);
  }
  return out.join('\n');
}

export function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFKD')
    .replace(/[^\w\s-]/g, '').trim().replace(/[_\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}


export function facebookPageUrl(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\/(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.com)\//i.test(u)) return '';
  return u;
}

export function youtubeEmbed(url) {
  const u = String(url || '').trim();
  const m = u.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : '';
}

export function assignIds(sections) {
  const used = new Set();
  const prefer = {hero: 'top', services: 'services', events: 'events', gallery: 'gallery', about: 'about', giving: 'giving', visit: 'visit', contact: 'contact'};
  return (sections || []).filter(s => s && s.type).map((s, idx) => {
    let id = slugify(s.nav_label) || (prefer[s.type] && !used.has(prefer[s.type]) ? prefer[s.type] : '') || s.type || 'section';
    let unique = id, n = 2;
    while (used.has(unique) || unique === 'admin' || unique === 'images') unique = `${id}-${n++}`;
    used.add(unique);
    return {...s, id: unique, _index: idx};
  });
}

const fmtDate = t => isNaN(t) ? '' : new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Toronto', dateStyle: 'full', timeStyle: 'short'}).format(new Date(t));
export const RESERVED_SLUGS = new Set(['admin', 'images', 'thanks', 'index', '', 'api', 'staff', 'staff-login', 'style.css', 'netlify', 'robots.txt', 'sitemap.xml']);

const DEFAULT_SITE_URL = 'https://upckenora.netlify.app';

export function siteOrigin(content) {
  const raw = String((content && content.seo && content.seo.site_url) || '').trim().replace(/\/$/, '');
  return /^https?:\/\//i.test(raw) ? raw : DEFAULT_SITE_URL;
}

export function absolutize(content, path) {
  if (/^https?:\/\//i.test(path || '')) return path;
  const base = siteOrigin(content);
  if (!path || path === '/') return base + '/';
  return base + (String(path).startsWith('/') ? path : '/' + path);
}

function postalAddress(site) {
  const addr = { '@type': 'PostalAddress' };
  if (site.address_line1) addr.streetAddress = site.address_line1;
  const line2 = String(site.address_line2 || '').trim();
  const m = line2.match(/^(.+?),\s*([A-Za-z]{2})\s+([A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d)$/);
  if (m) {
    addr.addressLocality = m[1];
    addr.addressRegion = m[2].toUpperCase();
    addr.postalCode = m[3].toUpperCase().replace(/\s+/, ' ');
    addr.addressCountry = 'CA';
  } else if (line2) {
    addr.addressLocality = line2;
  }
  return addr;
}

function dayOfWeek(day) {
  const s = String(day || '').toLowerCase();
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    .find(d => s.includes(d.toLowerCase())) || '';
}

function to24h(t) {
  const m = String(t || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return '';
  let h = parseInt(m[1], 10);
  const min = m[2] || '00';
  const ap = (m[3] || '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 23 || parseInt(min, 10) > 59) return '';
  return String(h).padStart(2, '0') + ':' + min;
}

export function firstServicesList(content) {
  const sections = (content && content.homepage && content.homepage.sections) || [];
  const s = sections.find(x => x && x.type === 'services');
  return s && Array.isArray(s.services) ? s.services : [];
}

export function defaultMetaDescription(content) {
  const site = (content && content.site) || {};
  const custom = String((content && content.seo && content.seo.description) || '').trim();
  if (custom) return custom.slice(0, 300);
  const bits = [];
  const name = site.church_name || site.short_name || '';
  const addr = [site.address_line1, site.address_line2].filter(Boolean).join(', ');
  if (name && addr) bits.push(`${name} at ${addr}.`);
  else if (name) bits.push(`${name}.`);
  const times = firstServicesList(content).filter(s => s && (s.day || s.time))
    .map(s => [s.day, s.time].filter(Boolean).join(' '));
  if (times.length) bits.push('Service times: ' + times.join(', ') + '.');
  const contact = ((content && content.homepage && content.homepage.sections) || []).find(s => s && s.type === 'contact');
  if (contact && contact.pastor_line) bits.push(String(contact.pastor_line).trim() + '.');
  return bits.join(' ').slice(0, 300);
}

export function homeTitle(content) {
  const custom = String((content && content.seo && content.seo.title) || '').trim();
  if (custom) return custom;
  const site = (content && content.site) || {};
  const name = site.church_name || site.short_name || 'UPC Kenora';
  return `UPC Kenora | ${name}, Ontario`;
}

export function churchJsonLd(content) {
  const site = (content && content.site) || {};
  const sections = (content && content.homepage && content.homepage.sections) || [];
  const hero = sections.find(s => s && s.type === 'hero');
  const contact = sections.find(s => s && s.type === 'contact');
  const obj = {
    '@context': 'https://schema.org',
    '@type': ['Church', 'PlaceOfWorship'],
    name: site.church_name || site.short_name || '',
    url: absolutize(content, '/'),
  };
  if (site.phone_link || site.phone_display) obj.telephone = site.phone_link || site.phone_display;
  if (site.email) obj.email = site.email;
  if (site.address_line1 || site.address_line2) obj.address = postalAddress(site);
  if (site.facebook_url) obj.sameAs = [site.facebook_url];
  const hours = firstServicesList(content).map(s => {
    if (!s) return null;
    const spec = { '@type': 'OpeningHoursSpecification' };
    const label = [s.day, s.time].filter(Boolean).join(' ');
    if (label) spec.name = label;
    const day = dayOfWeek(s.day);
    if (day) spec.dayOfWeek = day;
    const opens = to24h(s.time);
    if (opens) spec.opens = opens;
    return (spec.dayOfWeek || spec.opens || spec.name) ? spec : null;
  }).filter(Boolean);
  if (hours.length) obj.openingHoursSpecification = hours;
  if (hero && hero.hero_image) obj.image = absolutize(content, hero.hero_image);
  if (contact && contact.pastor_line) obj.employee = { '@type': 'Person', name: String(contact.pastor_line).trim() };
  return obj;
}

export function jsonLdScript(obj) {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
}

export function publicPagePaths(content) {
  const pages = normalizePages(content && content.pages).filter(p => p.visible);
  return ['/', ...pages.map(p => `/${p.slug}/`)];
}

export function robotsTxt(content) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${absolutize(content, '/sitemap.xml')}\n`;
}

export function sitemapXml(content) {
  const urls = publicPagePaths(content).map(p => absolutize(content, p));
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(u => `  <url><loc>${esc(u)}</loc></url>`).join('\n') +
    '\n</urlset>\n';
}

// Gives every homepage section a stable key (used by the portal's Show-on-website list).
export function keySections(sections) {
  const used = new Set();
  return (sections || []).filter(s => s && s.type).map((s, i) => {
    let k = String(s.key || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40) || `${s.type}-${i + 1}`;
    let u = k, n = 2;
    while (used.has(u)) u = `${k}-${n++}`;
    used.add(u);
    return {...s, key: u};
  });
}

export function normalizePages(list) {
  const usedSlugs = new Set();
  return (Array.isArray(list) ? list : []).filter(p => p && (p.title || p.slug)).map(p => {
    let slug = slugify(p.slug || '') || slugify(p.title) || 'page';
    if (RESERVED_SLUGS.has(slug)) slug = `${slug}-page`;
    let unique = slug, n = 2;
    while (usedSlugs.has(unique)) unique = `${slug}-${n++}`;
    usedSlugs.add(unique);
    const order = Number(p.menu_order);
    return {
      ...p,
      title: String(p.title || unique),
      slug: unique,
      body: String(p.body || ''),
      cover_image: p.cover_image || '',
      menu_order: isNaN(order) ? 10 : order,
      show_in_menu: p.show_in_menu !== false && p.show_in_menu !== 'false',
      visible: p.visible !== false && p.visible !== 'false',
      isSample: truthy(p.sample),
      gallery: Array.isArray(p.gallery) ? p.gallery.filter(g => g && g.image) : [],
      sections: assignIds(Array.isArray(p.sections) ? p.sections : [])
    };
  });
}

export function normalizeEvents(list, nowMs = Date.now()) {
  const now = nowMs - 24 * 3600 * 1000;
  return (Array.isArray(list) ? list : []).filter(e => e && e.title && e.visible !== false && e.visible !== 'false')
    .map(e => ({...e, body: String(e.body || ''), t: new Date(e.date).getTime(), isSample: truthy(e.sample)}))
    .filter(e => e.isSample || isNaN(e.t) || e.t >= now).sort((a, b) => (a.t || 0) - (b.t || 0));
}

// content = { site, homepage: {sections}, events: [...], gallery: {photos}, pages: [...] }
export function createRenderer(content, opts = {}) {
  const site = content.site || {};
  const galleryData = content.gallery && Array.isArray(content.gallery.photos) ? content.gallery : {photos: []};
  const events = normalizeEvents(content.events, opts.now);
  const allPages = normalizePages(content.pages);
  const pages = allPages.filter(p => p.visible);
const menuPages = pages.filter(p => p.show_in_menu).sort((a, b) => a.menu_order - b.menu_order || String(a.title).localeCompare(String(b.title)));

const homeSections = assignIds(keySections((content.homepage && content.homepage.sections) || []).filter(s => s.hidden !== true && s.hidden !== 'true'));
function navLinks(homeSecs) {
  const items = [];
  for (const s of homeSecs) {
    if (String(s.nav_label || '').trim()) items.push({href: `/#${s.id}`, label: String(s.nav_label).trim(), type: s.type});
  }
  const pageItems = menuPages.map(p => ({href: `/${p.slug}/`, label: p.title}));
  const contactAt = items.findIndex(i => i.type === 'contact');
  if (contactAt >= 0) items.splice(contactAt, 0, ...pageItems);
  else items.push(...pageItems);
  return items.map(i => `<a href="${esc(i.href)}">${esc(i.label)}</a>`).join('');
}

function timesList(services, skipHeroOnly) {
  return (services || []).filter(s => !(skipHeroOnly && (s.hero_only === true || s.hero_only === 'true'))).map(s => `<li><span class="day">${esc(s.day)}</span><span class="time">${esc(s.time)}</span></li>`).join('');
}

function eventsHtml(emptyText) {
  if (!events.length) return `<p class="empty">${esc(emptyText || 'No special events are scheduled right now.')}</p>`;
  return events.map(e => `
  <article class="card event${e.isSample ? ' sample' : ''}">
    ${e.image ? `<img src="${esc(e.image)}" alt="${esc(e.title)}" loading="lazy">` : ''}
    <div class="card-body">
      ${e.isSample ? '<span class="badge">Sample event — delete me in /admin</span>' : ''}
      <h3>${esc(e.title)}</h3>
      ${e.isSample ? '' : `<p class="when">${esc(fmtDate(e.t))}</p>`}
      ${md(e.body)}
    </div>
  </article>`).join('\n');
}

function galleryHtml(emptyText) {
  const photos = (galleryData.photos || []).filter(p => p.image);
  if (!photos.length) return `<p class="empty">${esc(emptyText || 'Photos coming soon.')}</p>`;
  return `<div class="gallery">${photos.map(p => `
  <figure><a href="${esc(p.image)}" target="_blank" rel="noopener"><img src="${esc(p.image)}" alt="${esc(p.caption || 'Church photo')}" loading="lazy"></a>${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`).join('')}</div>`;
}

const fullAddress = [site.address_line1, site.address_line2].filter(Boolean).join(', ');
const mapQuery = encodeURIComponent(fullAddress);
const mapEmbed = `https://www.google.com/maps?q=${mapQuery}&output=embed`;
const mapDirections = `https://www.google.com/maps/dir/?api=1&destination=${mapQuery}`;

function firstServices(sections) {
  const s = (sections || []).find(x => x.type === 'services');
  return s && s.services ? s.services : [];
}

function renderSection(s, ctx) {
  const id = esc(s.id);
  const band = ['services', 'gallery', 'giving', 'contact', 'cta'].includes(s.type);
  const wrapOpen = `<section id="${id}"${band ? ' class="band"' : ''}>`;
  switch (s.type) {
    case 'hero': {
      const heroStyle = s.hero_image
        ? ` style="background-image:linear-gradient(rgba(60,20,25,.72),rgba(60,20,25,.72)),url('${esc(s.hero_image)}');background-size:cover;background-position:center;"`
        : '';
      const showTimes = s.show_times !== false && s.show_times !== 'false';
      const times = showTimes ? timesList(firstServices((content.homepage && content.homepage.sections) || [])) : '';
      return `<section class="hero" id="${id}"${heroStyle}>
  <div class="hero-inner">
    <p class="eyebrow">${esc(site.church_name)}</p>
    <h1>${esc(s.tagline || site.short_name)}</h1>
    ${s.hero_text ? `<p class="lead">${esc(s.hero_text)}</p>` : ''}
    ${times ? `<ul class="hero-times">${times}</ul>` : ''}
    <a class="btn" href="${ctx.isHome ? '#contact' : '/#contact'}">Plan a visit</a>
  </div>
</section>`;
    }
    case 'text': {
      const pos = s.image_position === 'left' ? 'left' : 'right';
      const img = s.image ? `<img class="text-img" src="${esc(s.image)}" alt="">` : '';
      return `${wrapOpen}<div class="wrap text-block${s.image ? ` has-img img-${pos}` : ''}">
    ${img}
    <div>${s.heading ? `<h2>${esc(s.heading)}</h2>` : ''}
    ${s.body ? md(s.body) : ''}</div>
  </div></section>`;
    }
    case 'services':
      return `${wrapOpen}<div class="wrap">
    <h2>${esc(s.title || 'Service Times')}</h2>
    ${s.intro ? `<p class="intro">${esc(s.intro)}</p>` : ''}
    <ul class="times">${timesList(s.services, true)}</ul>
    <p class="addr"><strong>${esc(site.address_line1)}</strong><br>${esc(site.address_line2)}</p>
  </div></section>`;
    case 'events':
      return `${wrapOpen}<div class="wrap">
    <h2>${esc(s.title || 'Special Events')}</h2>
    ${s.intro ? `<p class="intro">${esc(s.intro)}</p>` : ''}
    <div class="events">${eventsHtml(s.empty_text)}</div>
  </div></section>`;
    case 'gallery':
      return `${wrapOpen}<div class="wrap">
    <h2>${esc(s.title || 'Photo Gallery')}</h2>
    ${s.intro ? `<p class="intro">${esc(s.intro)}</p>` : ''}
    ${galleryHtml(s.empty_text)}
  </div></section>`;
    case 'about':
      return `${wrapOpen}<div class="wrap about">
    ${s.image ? `<img class="about-img" src="${esc(s.image)}" alt="">` : ''}
    <div><h2>${esc(s.title || 'About Us')}</h2>${s.body ? (String(s.body).includes('\\n\\n') || /\n/.test(s.body) ? (String(s.body).includes('**') || String(s.body).includes('# ') ? md(s.body) : paras(s.body)) : paras(s.body)) : ''}
    <p><a href="${esc(site.denomination_url)}" target="_blank" rel="noopener">${esc(site.denomination_text)}</a></p></div>
  </div></section>`;
    case 'giving':
      return `${wrapOpen}<div class="wrap narrow">
    <h2>${esc(s.title || 'Giving')}</h2>
    ${s.body ? (/\*|\#|\[/.test(s.body) ? md(s.body) : paras(s.body)) : ''}
    <p class="big"><a href="mailto:${esc(s.etransfer_email || site.email)}">${esc(s.etransfer_email || site.email)}</a></p>
    <p class="small">e-Transfer</p>
  </div></section>`;
    case 'visit':
      return `${wrapOpen}<div class="wrap">
    <h2>${esc(s.title || 'Visit Us')}</h2>
    <div class="visit-grid">
      <div>
        <p class="addr"><strong>${esc(site.address_line1)}</strong><br>${esc(site.address_line2)}</p>
        <p><a class="btn" href="${esc(mapDirections)}" target="_blank" rel="noopener">Get directions</a></p>
      </div>
      <div class="map"><iframe title="Map to ${esc(site.church_name)}" src="${esc(mapEmbed)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
    </div>
  </div></section>`;
    case 'contact':
      return `${wrapOpen}<div class="wrap">
    <h2>${esc(s.title || 'Contact Us')}</h2>
    ${s.intro ? `<p class="intro">${esc(s.intro)}</p>` : ''}
    <div class="contact-grid">
      <div class="contact-info">
        ${s.pastor_line ? `<p><strong>${esc(s.pastor_line)}</strong></p>` : ''}
        <p>Phone: <a href="tel:${esc(site.phone_link)}">${esc(site.phone_display)}</a></p>
        <p>Email: <a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
        <p>${esc(site.address_line1)}<br>${esc(site.address_line2)}</p>
        <p><a href="${esc(site.facebook_url)}" target="_blank" rel="noopener">${esc(site.facebook_label)}</a></p>
      </div>
      <form name="contact" method="POST" data-netlify="true" netlify-honeypot="bot-field" action="/thanks.html">
        <input type="hidden" name="form-name" value="contact">
        <p class="hp"><label>Don’t fill this out: <input name="bot-field"></label></p>
        <label>Your name<input type="text" name="name" required autocomplete="name"></label>
        <label>Your email<input type="email" name="email" required autocomplete="email"></label>
        <label>Message<textarea name="message" rows="5" required></textarea></label>
        <button class="btn" type="submit">Send message</button>
      </form>
    </div>
  </div></section>`;
    case 'facebook': {
      const pageUrl = facebookPageUrl(s.page_url);
      if (!pageUrl) return '';
      const h = Math.min(2000, Math.max(200, parseInt(s.height, 10) || 600));
      const src = `https://www.facebook.com/plugins/page.php?href=${encodeURIComponent(pageUrl)}&tabs=timeline&width=500&height=${h}&small_header=false&adapt_container_width=true&hide_cover=false`;
      return `${wrapOpen}<div class="wrap">
    <h2>${esc(s.heading || 'Recent Messages')}</h2>
    ${s.intro ? `<p class="intro">${esc(s.intro)}</p>` : ''}
    <div class="fb-feed"><iframe src="${esc(src)}" title="${esc(s.heading || 'Facebook feed')}" width="500" height="${h}" style="border:none;overflow:hidden" scrolling="no" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe></div>
  </div></section>`;
    }
    case 'youtube': {
      const src = youtubeEmbed(s.url);
      return `${wrapOpen}<div class="wrap narrow">
    ${s.title ? `<h2>${esc(s.title)}</h2>` : ''}
    ${src ? `<div class="video"><iframe src="${esc(src)}" title="${esc(s.title || 'YouTube video')}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>` : '<p class="empty">Add a YouTube link in the Church Login.</p>'}
    ${s.caption ? `<p class="intro">${esc(s.caption)}</p>` : ''}
  </div></section>`;
    }
    case 'cta':
      return `${wrapOpen}<div class="wrap narrow">
    ${s.heading ? `<h2>${esc(s.heading)}</h2>` : ''}
    ${s.body ? paras(s.body) : ''}
    ${s.button_label ? `<p><a class="btn" href="${esc(safeUrl(s.button_url))}">${esc(s.button_label)}</a></p>` : ''}
  </div></section>`;
    case 'cards': {
      const cards = (s.cards || []).map(c => {
        const inner = `
        ${c.image ? `<img src="${esc(c.image)}" alt="${esc(c.title || '')}" loading="lazy">` : ''}
        <div class="card-body">
          ${c.title ? `<h3>${esc(c.title)}</h3>` : ''}
          ${c.text ? paras(c.text) : ''}
        </div>`;
        return c.url ? `<a class="card card-link" href="${esc(safeUrl(c.url))}">${inner}</a>` : `<article class="card">${inner}</article>`;
      }).join('\n');
      return `${wrapOpen}<div class="wrap">
    ${s.title ? `<h2>${esc(s.title)}</h2>` : ''}
    ${s.intro ? `<p class="intro">${esc(s.intro)}</p>` : ''}
    <div class="events">${cards}</div>
  </div></section>`;
    }
    default:
      return '';
  }
}

function renderSections(sections) {
  const ctx = {sections, isHome: sections === homeSections};
  // isHome compare by reference is OK when we pass homeSections
  return sections.map(s => renderSection(s, {sections, isHome: ctx.isHome})).join('\n\n');
}

// Hide Identity "Coded by Netlify" and the injected Powered by Netlify HUD badge
// (#nl-badge-frame is a srcdoc iframe Netlify injects at the edge; CSS can hide the frame).
const hideNetlifyBrand = `
<style id="hide-netlify-ui">
#nl-badge-frame,#nl-hud-frame,iframe[title="Powered by Netlify"],iframe[title*="Powered by Netlify"]{display:none!important;visibility:hidden!important;pointer-events:none!important;opacity:0!important;width:0!important;height:0!important;position:absolute!important;left:-9999px!important;border:0!important}
</style>
<script>
(function () {
  var identCss = '.callOut,.netlifyLogo{display:none!important;height:0!important;margin:0!important;padding:0!important;overflow:hidden!important;visibility:hidden!important;pointer-events:none!important;}';
  function injectIdent(doc) {
    if (!doc) return;
    try {
      if (doc.getElementById('hide-netlify-brand')) return;
      var s = doc.createElement('style');
      s.id = 'hide-netlify-brand';
      s.textContent = identCss;
      (doc.head || doc.documentElement).appendChild(s);
    } catch (e) {}
  }
  function hookIdent(iframe) {
    if (!iframe || iframe.getAttribute('data-brand-hooked')) return;
    iframe.setAttribute('data-brand-hooked', '1');
    var go = function () { try { injectIdent(iframe.contentDocument); } catch (e) {} };
    go();
    iframe.addEventListener('load', go);
    var n = 0, t = setInterval(function () { go(); if (++n > 60) clearInterval(t); }, 250);
  }
  function hideBadge() {
    var nodes = document.querySelectorAll('#nl-badge-frame,#nl-hud-frame,iframe[title="Powered by Netlify"],iframe[title*="Powered by Netlify"]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].style.setProperty('display', 'none', 'important');
      nodes[i].style.setProperty('visibility', 'hidden', 'important');
      nodes[i].style.setProperty('pointer-events', 'none', 'important');
      nodes[i].setAttribute('hidden', '');
      nodes[i].setAttribute('aria-hidden', 'true');
    }
    hookIdent(document.getElementById('netlify-identity-widget'));
  }
  hideBadge();
  try { new MutationObserver(hideBadge).observe(document.documentElement, {childList: true, subtree: true}); } catch (e) {}
})();
</script>`;

const identityScripts = `
<script src="https://identity.netlify.com/v1/netlify-identity-widget.js"></script>
<script>
  if (window.netlifyIdentity) {
    window.netlifyIdentity.on("init", function (user) {
      if (!user) {
        window.netlifyIdentity.on("login", function () {
          document.location.href = "/admin/";
        });
      }
    });
  }
</script>
${hideNetlifyBrand}`;

function footerHtml() {
  const login = site.login_label || 'Church Login';
  return `<footer>
  <p>${esc(site.footer_text)}</p>
  <p class="small">${esc(site.address_line1)}, ${esc(site.address_line2)} · <a href="tel:${esc(site.phone_link)}">${esc(site.phone_display)}</a> · <a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
  <p class="small"><a href="${esc(site.denomination_url)}" target="_blank" rel="noopener">United Pentecostal Church International</a></p>
  <p class="credit"><a href="${esc(site.credit_url)}" target="_blank" rel="noopener">${esc(site.credit_text)}</a></p>
  <p class="church-login"><a href="/staff-login/">${esc(login)}</a></p>
</footer>`;
}

function seoImage(explicit) {
  if (explicit) return /^https?:\/\//i.test(explicit) ? explicit : absolutize(content, explicit);
  const hero = ((content.homepage && content.homepage.sections) || []).find(s => s && s.type === 'hero');
  return hero && hero.hero_image ? absolutize(content, hero.hero_image) : '';
}

function layout({title, description, body, path, image, jsonLd, robots}) {
  const url = absolutize(content, path || '/');
  const img = seoImage(image);
  const verify = String((content.seo && content.seo.google_site_verification) || '').trim();
  const isHome = !path || path === '/';
  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
${robots ? `<meta name="robots" content="${esc(robots)}">` : ''}
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="${isHome ? 'website' : 'article'}">
<meta property="og:site_name" content="${esc(site.church_name || site.short_name)}">
<meta property="og:locale" content="en_CA">
<meta property="og:title" content="${esc(title)}">
${description ? `<meta property="og:description" content="${esc(description)}">` : ''}
<meta property="og:url" content="${esc(url)}">
${img ? `<meta property="og:image" content="${esc(img)}">` : ''}
<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(title)}">
${description ? `<meta name="twitter:description" content="${esc(description)}">` : ''}
${img ? `<meta name="twitter:image" content="${esc(img)}">` : ''}
${verify ? `<meta name="google-site-verification" content="${esc(verify)}" />` : ''}
<link rel="stylesheet" href="/style.css">
${jsonLd ? jsonLdScript(jsonLd) : ''}
</head>
<!-- upc-build:homepage-sections -->
<body data-upc-build="homepage-sections">
<header class="nav">
  <a class="brand" href="/">${esc(site.short_name)}</a>
  <nav>${navLinks(homeSections)}</nav>
</header>
${body}
${footerHtml()}
${identityScripts}
</body></html>`;
}

const homeBody = `<main id="top">
${renderSections(homeSections)}
</main>`;

const html = layout({
  title: homeTitle(content),
  description: defaultMetaDescription(content),
  path: '/',
  jsonLd: churchJsonLd(content),
  body: homeBody
});

const thanks = layout({
  title: `Thank you — ${site.short_name || 'UPC Kenora'}`,
  description: `Your message was sent to ${site.church_name || site.short_name || 'the church'}.`,
  path: '/thanks.html',
  robots: 'noindex',
  body: `<main class="wrap narrow" style="padding:6rem 1rem;text-align:center"><h1>Thank you!</h1><p>Your message was sent. We will be in touch soon.</p><p><a class="btn" href="/">Back to home</a></p></main>`
});

function pageHtml(p) {
  const cover = p.cover_image
    ? ` style="background-image:linear-gradient(rgba(60,20,25,.72),rgba(60,20,25,.72)),url('${esc(p.cover_image)}');background-size:cover;background-position:center;"`
    : '';
  const gal = p.gallery.length ? `<div class="gallery page-gallery">${p.gallery.map(g => `
    <figure><a href="${esc(g.image)}" target="_blank" rel="noopener"><img src="${esc(g.image)}" alt="${esc(g.caption || p.title)}" loading="lazy"></a>${g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ''}</figure>`).join('')}</div>` : '';
  const extra = p.sections.length ? renderSections(p.sections) : '';
  const body = `<main class="page">
  <section class="page-hero"${cover}>
    <div class="hero-inner">
      ${p.isSample ? '<p><span class="badge">Sample page — delete or edit me in /admin</span></p>' : ''}
      <h1>${esc(p.title)}</h1>
    </div>
  </section>
  ${p.body || gal ? `<div class="wrap page-body">${p.body ? md(p.body) : ''}${gal}</div>` : ''}
  ${extra}
</main>`;
  return layout({
    title: `${p.title} | ${site.short_name || 'UPC Kenora'}`,
    description: p.isSample ? `Sample page on the ${site.church_name} website.` : `${p.title} at ${site.church_name}.`,
    path: `/${p.slug}/`,
    image: p.cover_image || '',
    body
  });
}

  const notFound = layout({
    title: `Page not found | ${site.short_name || 'UPC Kenora'}`,
    description: '',
    path: '/',
    robots: 'noindex',
    body: `<main class="wrap narrow" style="padding:6rem 1rem;text-align:center"><h1>Page not found</h1><p>Sorry, we couldn’t find that page.</p><p><a class="btn" href="/">Back to home</a></p></main>`
  });

  return {
    home: () => html,
    thanks: () => thanks,
    notFound: () => notFound,
    pages,
    page: slug => { const p = pages.find(x => x.slug === slug); return p ? pageHtml(p) : null; },
    stats: {events: events.length, photos: (galleryData.photos || []).filter(p => p.image).length, pages: pages.length, sections: homeSections.length}
  };
}

// Path -> { status, html } for the live site function.
export function renderPath(content, pathname, opts) {
  const path = String(pathname || '/').replace(/\/index\.html$/, '/');
  if (path === '/robots.txt') return {status: 200, body: robotsTxt(content), type: 'text/plain; charset=utf-8'};
  if (path === '/sitemap.xml') return {status: 200, body: sitemapXml(content), type: 'application/xml; charset=utf-8'};
  const r = createRenderer(content, opts);
  if (path === '/' || path === '') return {status: 200, html: r.home()};
  if (path === '/thanks.html' || path === '/thanks/' || path === '/thanks') return {status: 200, html: r.thanks()};
  const m = path.match(/^\/([a-z0-9-]+)\/?$/);
  if (m) {
    const html = r.page(m[1]);
    if (html) return {status: 200, html, redirect: path.endsWith('/') ? null : `/${m[1]}/`};
  }
  return {status: 404, html: r.notFound()};
}
