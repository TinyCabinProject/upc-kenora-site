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

function parseScalar(v) {
  const s = String(v ?? '').trim();
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === '' || s === 'null' || s === '~' || s === '[]') return s === '[]' ? [] : '';
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s.replace(/^(['"])(.*)\1$/, '$2');
}

// Minimal YAML-ish frontmatter: scalars, booleans, numbers, and lists of mappings or scalars.
function frontmatter(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const data = {};
  if (!m) { data.body = raw.trim(); data._file = file; return data; }
  const lines = m[1].split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line)) { i++; continue; }
    const km = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!km) { i++; continue; }
    const key = km[1], rest = km[2];
    if (rest === '' || rest === '|' || rest === '>') {
      i++;
      const items = [];
      const block = [];
      while (i < lines.length && (/^  /.test(lines[i]) || lines[i].trim() === '')) {
        const l = lines[i];
        if (/^  - /.test(l)) {
          const itemRest = l.replace(/^  -\s*/, '');
          const obj = {};
          const im = itemRest.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
          if (im) obj[im[1]] = parseScalar(im[2]);
          else if (itemRest !== '') items.push(parseScalar(itemRest));
          i++;
          while (i < lines.length && /^    /.test(lines[i])) {
            const nest = lines[i].trim();
            const nm = nest.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
            if (nm) obj[nm[1]] = parseScalar(nm[2]);
            i++;
          }
          if (Object.keys(obj).length) items.push(obj);
        } else if (l.trim() === '') {
          i++;
        } else {
          block.push(l.replace(/^  /, ''));
          i++;
        }
      }
      data[key] = items.length ? items : block.join('\n');
    } else {
      data[key] = parseScalar(rest);
      i++;
    }
  }
  data.body = m[2].trim();
  data._file = file;
  return data;
}

// Built-in markdown: headings, bold/italic, links, images, lists, paragraphs, blockquotes.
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

const site = rd('content/site.json'), services = rd('content/services.json'), evSec = rd('content/events-section.json'),
      gallery = rd('content/gallery.json'), about = rd('content/about.json'), giving = rd('content/giving.json'), contact = rd('content/contact.json');

const evDir = path.join(__dirname, 'content/events');
const now = Date.now() - 24 * 3600 * 1000;
const events = fs.existsSync(evDir) ? fs.readdirSync(evDir).filter(f => f.endsWith('.md')).map(f => frontmatter(path.join(evDir, f)))
  .map(e => ({...e, t: new Date(e.date).getTime(), isSample: e.sample === true || e.sample === 'true'}))
  .filter(e => e.isSample || isNaN(e.t) || e.t >= now).sort((a, b) => (a.t || 0) - (b.t || 0)) : [];
const fmtDate = t => isNaN(t) ? '' : new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Toronto', dateStyle: 'full', timeStyle: 'short'}).format(new Date(t));

const eventsHtml = events.length ? events.map(e => `
  <article class="card event${e.isSample ? ' sample' : ''}">
    ${e.image ? `<img src="${esc(e.image)}" alt="${esc(e.title)}" loading="lazy">` : ''}
    <div class="card-body">
      ${e.isSample ? '<span class="badge">Sample event — delete me in /admin</span>' : ''}
      <h3>${esc(e.title)}</h3>
      ${e.isSample ? '' : `<p class="when">${esc(fmtDate(e.t))}</p>`}
      ${md(e.body)}
    </div>
  </article>`).join('\n') : `<p class="empty">${esc(evSec.empty_text)}</p>`;

const photos = (gallery.photos || []).filter(p => p.image);
const galleryHtml = photos.length ? `<div class="gallery">${photos.map(p => `
  <figure><a href="${esc(p.image)}" target="_blank" rel="noopener"><img src="${esc(p.image)}" alt="${esc(p.caption || 'Church photo')}" loading="lazy"></a>${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`).join('')}</div>`
  : `<p class="empty">${esc(gallery.empty_text)}</p>`;

const times = (services.services || []).map(s => `<li><span class="day">${esc(s.day)}</span><span class="time">${esc(s.time)}</span></li>`).join('');
const heroStyle = site.hero_image
  ? ` style="background-image:linear-gradient(rgba(60,20,25,.72),rgba(60,20,25,.72)),url('${esc(site.hero_image)}');background-size:cover;background-position:center;"`
  : '';

const fullAddress = [site.address_line1, site.address_line2].filter(Boolean).join(', ');
const mapQuery = encodeURIComponent(fullAddress);
const mapEmbed = `https://www.google.com/maps?q=${mapQuery}&output=embed`;
const mapDirections = `https://www.google.com/maps/dir/?api=1&destination=${mapQuery}`;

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
  const order = (typeof p.menu_order === 'number' && !isNaN(p.menu_order)) ? p.menu_order : Number(p.menu_order);
  return {
    ...p,
    slug: unique,
    menu_order: isNaN(order) ? 10 : order,
    show_in_menu: p.show_in_menu !== false && p.show_in_menu !== 'false',
    isSample: p.sample === true || p.sample === 'true',
    gallery: Array.isArray(p.gallery) ? p.gallery.filter(g => g && g.image) : []
  };
}) : [];
const menuPages = pages.filter(p => p.show_in_menu).sort((a, b) => a.menu_order - b.menu_order || String(a.title).localeCompare(String(b.title)));

function navLinks() {
  const items = [
    {href: '/#services', label: 'Services'},
    {href: '/#events', label: 'Events'},
    {href: '/#gallery', label: 'Gallery'},
    {href: '/#about', label: 'About'},
    ...menuPages.map(p => ({href: `/${p.slug}/`, label: p.title})),
    {href: '/#giving', label: 'Giving'},
    {href: '/#contact', label: 'Contact'}
  ];
  return items.map(i => `<a href="${esc(i.href)}">${esc(i.label)}</a>`).join('');
}

// Hide the Identity widget's "Coded by Netlify" footer (.callOut / .netlifyLogo).
// The widget writes into a same-origin about:blank iframe (#netlify-identity-widget).
const hideNetlifyBrand = `
<script>
(function () {
  var css = '.callOut,.netlifyLogo{display:none!important;height:0!important;margin:0!important;padding:0!important;overflow:hidden!important;visibility:hidden!important;pointer-events:none!important;}';
  function inject(doc) {
    if (!doc) return;
    try {
      if (doc.getElementById('hide-netlify-brand')) return;
      var s = doc.createElement('style');
      s.id = 'hide-netlify-brand';
      s.textContent = css;
      (doc.head || doc.documentElement).appendChild(s);
    } catch (e) {}
  }
  function hook(iframe) {
    if (!iframe || iframe.getAttribute('data-brand-hooked')) return;
    iframe.setAttribute('data-brand-hooked', '1');
    var go = function () { try { inject(iframe.contentDocument); } catch (e) {} };
    go();
    iframe.addEventListener('load', go);
    var n = 0, t = setInterval(function () { go(); if (++n > 60) clearInterval(t); }, 250);
  }
  function scan() { hook(document.getElementById('netlify-identity-widget')); }
  scan();
  try { new MutationObserver(scan).observe(document.documentElement, {childList: true, subtree: true}); } catch (e) {}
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
<body>
<header class="nav">
  <a class="brand" href="/">${esc(site.short_name)}</a>
  <nav>${navLinks()}</nav>
</header>
${body}
${footerHtml()}
${identityScripts}
</body></html>`;
}

const homeBody = `<main id="top">
<section class="hero"${heroStyle}>
  <div class="hero-inner">
    <p class="eyebrow">${esc(site.church_name)}</p>
    <h1>${esc(site.tagline)}</h1>
    <p class="lead">${esc(site.hero_text)}</p>
    <ul class="hero-times">${times}</ul>
    <a class="btn" href="#contact">Plan a visit</a>
  </div>
</section>

<section id="services" class="band">
  <div class="wrap">
    <h2>${esc(services.title)}</h2>
    <p class="intro">${esc(services.intro)}</p>
    <ul class="times">${times}</ul>
    <p class="addr"><strong>${esc(site.address_line1)}</strong><br>${esc(site.address_line2)}</p>
  </div>
</section>

<section id="events"><div class="wrap">
  <h2>${esc(evSec.title)}</h2>
  <p class="intro">${esc(evSec.intro)}</p>
  <div class="events">${eventsHtml}</div>
</div></section>

<section id="gallery" class="band"><div class="wrap">
  <h2>${esc(gallery.title)}</h2>
  <p class="intro">${esc(gallery.intro)}</p>
  ${galleryHtml}
</div></section>

<section id="about"><div class="wrap about">
  ${about.image ? `<img class="about-img" src="${esc(about.image)}" alt="">` : ''}
  <div><h2>${esc(about.title)}</h2>${paras(about.body)}
  <p><a href="${esc(site.denomination_url)}" target="_blank" rel="noopener">${esc(site.denomination_text)}</a></p></div>
</div></section>

<section id="giving" class="band"><div class="wrap narrow">
  <h2>${esc(giving.title)}</h2>
  ${paras(giving.body)}
  <p class="big"><a href="mailto:${esc(giving.etransfer_email)}">${esc(giving.etransfer_email)}</a></p>
  <p class="small">e-Transfer</p>
</div></section>

<section id="visit"><div class="wrap">
  <h2>Visit Us</h2>
  <div class="visit-grid">
    <div>
      <p class="addr"><strong>${esc(site.address_line1)}</strong><br>${esc(site.address_line2)}</p>
      <p><a class="btn" href="${esc(mapDirections)}" target="_blank" rel="noopener">Get directions</a></p>
    </div>
    <div class="map"><iframe title="Map to ${esc(site.church_name)}" src="${esc(mapEmbed)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
  </div>
</div></section>

<section id="contact" class="band"><div class="wrap">
  <h2>${esc(contact.title)}</h2>
  <p class="intro">${esc(contact.intro)}</p>
  <div class="contact-grid">
    <div class="contact-info">
      <p><strong>${esc(contact.pastor_line)}</strong></p>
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
</div></section>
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
  const body = `<main class="page">
  <section class="page-hero"${cover}>
    <div class="hero-inner">
      ${p.isSample ? '<p><span class="badge">Sample page — delete or edit me in /admin</span></p>' : ''}
      <h1>${esc(p.title)}</h1>
    </div>
  </section>
  <div class="wrap page-body">
    ${md(p.body)}
    ${gal}
  </div>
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
console.log(`Built: ${events.length} event(s), ${photos.length} photo(s), ${pages.length} page(s)`);
