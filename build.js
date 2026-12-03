// Zero-dependency static build: renders src/ + content/ into public/
const fs = require('fs'), path = require('path');

// Cheap YAML guard so a broken src/admin/config.yml cannot ship (Decap then fails with YAMLSyntaxError).
function validateYamlFile(file) {
  const rel = path.relative(__dirname, file) || file;
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes('\t')) throw new Error(`${rel}: tabs are not allowed in YAML; use spaces`);
  const lines = text.split(/\n/);
  for (let i = 0; i < lines.length; i++) {
    const compact = lines[i].match(/^(\s*)- ([A-Za-z0-9_]+):\s*(.+)$/);
    if (!compact) continue;
    const rest = compact[3].trim();
    if (rest === '' || rest === '|' || rest === '>') continue;
    const dashCol = compact[1].length, keyCol = dashCol + 2;
    for (let j = i + 1; j < lines.length; j++) {
      const n = lines[j];
      if (/^\s*$/.test(n) || /^\s*#/.test(n)) continue;
      const indent = n.match(/^ */)[0].length;
      if (indent <= dashCol) break;
      if (/^\s*- /.test(n)) break;
      if (/^\s*[A-Za-z0-9_]+:/.test(n) && indent !== keyCol) {
        throw new Error(`${rel}:${j + 1}: bad indentation of a mapping entry (expected column ${keyCol} after "${compact[2]}" on line ${i + 1}, found ${indent})`);
      }
      break;
    }
  }
  const names = [];
  for (const line of lines) {
    const m = line.match(/^  - name:\s*(.+)$/);
    if (m) names.push(m[1].replace(/^['"]|['"]$/g, '').trim());
  }
  const seen = new Set();
  for (const n of names) {
    if (seen.has(n)) throw new Error(`${rel}: duplicate collection "${n}"`);
    seen.add(n);
  }
}
validateYamlFile(path.join(__dirname, 'src/admin/config.yml'));

const rd = p => JSON.parse(fs.readFileSync(path.join(__dirname, p), 'utf8'));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paras = s => String(s ?? '').split(/\n{2,}/).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g,'<br>')}</p>`).join('\n');
const safeUrl = u => /^(https?:|mailto:|tel:|\/|#)/i.test(u || '') ? u : '#';
const truthy = v => v === true || v === 'true';

function parseScalar(v) {
  const s = String(v ?? '').trim();
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === '' || s === 'null' || s === '~') return '';
  if (s === '[]') return [];
  if (s === '{}') return {};
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s.replace(/^(['"])(.*)\1$/, '$2');
}

// Nested YAML (maps, lists, multiline) for page frontmatter including optional section blocks.
function parseYaml(text) {
  const lines = String(text).replace(/\r/g, '').split('\n');
  let i = 0;
  const isBlank = s => s == null || /^\s*$/.test(s) || /^\s*#/.test(s);
  const indentOf = s => (s == null ? 0 : s.match(/^ */)[0].length);

  function parseMultiline(base) {
    const bits = [];
    while (i < lines.length && (isBlank(lines[i]) || indentOf(lines[i]) >= base)) {
      if (isBlank(lines[i])) {
        if (i + 1 >= lines.length || (!isBlank(lines[i + 1]) && indentOf(lines[i + 1]) < base)) { i++; break; }
        bits.push('');
        i++;
        continue;
      }
      bits.push(lines[i].slice(base));
      i++;
    }
    return bits.join('\n').replace(/\n+$/, '');
  }

  function parseValueAfter(ind, rest) {
    const r = (rest ?? '').trim();
    if (r === '|' || r === '>') return parseMultiline(ind + 2);
    if (r === '[]') return [];
    if (r === '{}') return {};
    if (r !== '') return parseScalar(r);
    while (i < lines.length && isBlank(lines[i])) i++;
    if (i >= lines.length || indentOf(lines[i]) <= ind) return '';
    return parseAt(indentOf(lines[i]));
  }

  function parseMap(minIndent) {
    const obj = {};
    while (i < lines.length) {
      if (isBlank(lines[i])) { i++; continue; }
      const line = lines[i], ind = indentOf(line);
      if (ind < minIndent) break;
      if (/^\s*- /.test(line) && ind === minIndent) break;
      const km = line.trim().match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!km) { i++; continue; }
      i++;
      obj[km[1]] = parseValueAfter(ind, km[2]);
    }
    return obj;
  }

  function parseSeq(minIndent) {
    const arr = [];
    while (i < lines.length) {
      if (isBlank(lines[i])) { i++; continue; }
      const line = lines[i], ind = indentOf(line);
      if (ind < minIndent) break;
      if (!/^\s*- /.test(line)) break;
      const rest = line.replace(/^\s*- /, '');
      i++;
      const km = rest.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!rest.trim()) {
        while (i < lines.length && isBlank(lines[i])) i++;
        arr.push(i < lines.length && indentOf(lines[i]) > ind ? parseAt(indentOf(lines[i])) : '');
      } else if (km) {
        const item = {};
        item[km[1]] = parseValueAfter(ind, km[2]);
        const child = ind + 2;
        while (i < lines.length) {
          if (isBlank(lines[i])) { i++; continue; }
          const n = lines[i];
          if (indentOf(n) < child) break;
          if (/^\s*- /.test(n)) break;
          const km2 = n.trim().match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
          if (!km2) { i++; continue; }
          const kInd = indentOf(n);
          i++;
          item[km2[1]] = parseValueAfter(kInd, km2[2]);
        }
        arr.push(item);
      } else {
        arr.push(parseScalar(rest));
      }
    }
    return arr;
  }

  function parseAt(minIndent) {
    while (i < lines.length && isBlank(lines[i])) i++;
    if (i >= lines.length || indentOf(lines[i]) < minIndent) return '';
    return /^\s*- /.test(lines[i]) ? parseSeq(minIndent) : parseMap(minIndent);
  }

  return parseAt(0) || {};
}

function frontmatter(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return {body: raw.trim(), _file: file};
  const data = parseYaml(m[1]) || {};
  data.body = m[2].trim();
  data._file = file;
  return data;
}

function inlineMd(escaped) {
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
function md(s) {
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

function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFKD')
    .replace(/[^\w\s-]/g, '').trim().replace(/[_\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}


function facebookPageUrl(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\/(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.com)\//i.test(u)) return '';
  return u;
}

function youtubeEmbed(url) {
  const u = String(url || '').trim();
  const m = u.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : '';
}

function assignIds(sections) {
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

const site = rd('content/site.json');
const homepage = rd('content/homepage.json');
const galleryData = fs.existsSync(path.join(__dirname, 'content/gallery.json')) ? rd('content/gallery.json') : {photos: []};

const evDir = path.join(__dirname, 'content/events');
const now = Date.now() - 24 * 3600 * 1000;
const events = fs.existsSync(evDir) ? fs.readdirSync(evDir).filter(f => f.endsWith('.md')).map(f => frontmatter(path.join(evDir, f)))
  .map(e => ({...e, t: new Date(e.date).getTime(), isSample: truthy(e.sample)}))
  .filter(e => e.isSample || isNaN(e.t) || e.t >= now).sort((a, b) => (a.t || 0) - (b.t || 0)) : [];
const fmtDate = t => isNaN(t) ? '' : new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Toronto', dateStyle: 'full', timeStyle: 'short'}).format(new Date(t));

const reserved = new Set(['admin', 'images', 'thanks', 'index', '']);
const pageDir = path.join(__dirname, 'content/pages');
const usedSlugs = new Set();
const pages = fs.existsSync(pageDir) ? fs.readdirSync(pageDir).filter(f => f.endsWith('.md')).map(f => {
  const p = frontmatter(path.join(pageDir, f));
  const fileSlug = slugify(path.basename(f, '.md'));
  let slug = slugify(p.slug || '') || fileSlug || slugify(p.title) || 'page';
  if (reserved.has(slug)) slug = `${slug}-page`;
  let unique = slug, n = 2;
  while (usedSlugs.has(unique)) unique = `${slug}-${n++}`;
  usedSlugs.add(unique);
  const order = Number(p.menu_order);
  return {
    ...p,
    slug: unique,
    menu_order: isNaN(order) ? 10 : order,
    show_in_menu: p.show_in_menu !== false && p.show_in_menu !== 'false',
    isSample: truthy(p.sample),
    gallery: Array.isArray(p.gallery) ? p.gallery.filter(g => g && g.image) : [],
    sections: assignIds(Array.isArray(p.sections) ? p.sections : [])
  };
}) : [];
const menuPages = pages.filter(p => p.show_in_menu).sort((a, b) => a.menu_order - b.menu_order || String(a.title).localeCompare(String(b.title)));

const homeSections = assignIds(homepage.sections || []);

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

function timesList(services) {
  return (services || []).map(s => `<li><span class="day">${esc(s.day)}</span><span class="time">${esc(s.time)}</span></li>`).join('');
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
      const times = showTimes ? timesList(firstServices(ctx.sections)) : '';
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
    <ul class="times">${timesList(s.services)}</ul>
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
    ${src ? `<div class="video"><iframe src="${esc(src)}" title="${esc(s.title || 'YouTube video')}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>` : '<p class="empty">Add a YouTube link in /admin.</p>'}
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
  <p class="church-login"><a href="/admin/">${esc(login)}</a></p>
</footer>`;
}

function layout({title, description, body}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
<link rel="stylesheet" href="/style.css">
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
  title: `${site.church_name} — Kenora, Ontario`,
  description: `${site.church_name}, ${site.address_line1}, ${site.address_line2}. Services Sunday and Wednesday.`,
  body: homeBody
});

const thanks = layout({
  title: 'Thank you',
  description: '',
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
    title: `${p.title} — ${site.short_name}`,
    description: p.isSample ? `Sample page on the ${site.church_name} website.` : `${p.title} at ${site.church_name}.`,
    body
  });
}

const out = path.join(__dirname, 'public');
fs.rmSync(out, {recursive: true, force: true});
fs.cpSync(path.join(__dirname, 'src'), out, {recursive: true});
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'thanks.html'), thanks);
for (const p of pages) {
  const dir = path.join(out, p.slug);
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(path.join(dir, 'index.html'), pageHtml(p));
}
console.log(`Built: ${events.length} event(s), ${(galleryData.photos || []).filter(p => p.image).length} photo(s), ${pages.length} page(s), ${homeSections.length} homepage section(s)`);
