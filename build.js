// Zero-dependency static build: renders src/ + content/ into public/
const fs = require('fs'), path = require('path');
const rd = p => JSON.parse(fs.readFileSync(path.join(__dirname, p), 'utf8'));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paras = s => String(s ?? '').split(/\n{2,}/).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g,'<br>')}</p>`).join('\n');
const safeUrl = u => /^(https?:|mailto:|tel:|\/)/i.test(u || '') ? u : '#';

// minimal, safe markdown (bold, italic, links, paragraphs)
function md(s) {
  return String(s ?? '').split(/\n{2,}/).filter(Boolean).map(p => {
    let h = esc(p);
    h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
         .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => `<a href="${esc(safeUrl(u.replace(/&amp;/g,'&')))}">${t}</a>`);
    return `<p>${h.replace(/\n/g, '<br>')}</p>`;
  }).join('\n');
}
function frontmatter(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const data = {};
  if (m) m[1].split('\n').forEach(l => {
    const i = l.indexOf(':'); if (i < 0) return;
    let v = l.slice(i + 1).trim();
    v = v.replace(/^(['"])(.*)\1$/, '$2');
    data[l.slice(0, i).trim()] = v;
  });
  data.body = (m ? m[2] : raw).trim();
  return data;
}

const site = rd('content/site.json'), services = rd('content/services.json'), evSec = rd('content/events-section.json'),
      gallery = rd('content/gallery.json'), about = rd('content/about.json'), giving = rd('content/giving.json'), contact = rd('content/contact.json');

const evDir = path.join(__dirname, 'content/events');
const now = Date.now() - 24 * 3600 * 1000;
const events = fs.existsSync(evDir) ? fs.readdirSync(evDir).filter(f => f.endsWith('.md')).map(f => frontmatter(path.join(evDir, f)))
  .map(e => ({...e, t: new Date(e.date).getTime(), isSample: String(e.sample) === 'true'}))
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
const heroStyle = site.hero_image ? ` style="background-image:linear-gradient(rgba(60,20,25,.72),rgba(60,20,25,.72)),url('${esc(site.hero_image)}')"` : '';

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(site.church_name)} — Kenora, Ontario</title>
<meta name="description" content="${esc(site.church_name)}, ${esc(site.address_line1)}, ${esc(site.address_line2)}. Services Sunday and Wednesday.">
<link rel="stylesheet" href="/style.css">
</head>
<body>
<header class="nav">
  <a class="brand" href="#top">${esc(site.short_name)}</a>
  <nav><a href="#services">Services</a><a href="#events">Events</a><a href="#gallery">Gallery</a><a href="#about">About</a><a href="#giving">Giving</a><a href="#contact">Contact</a></nav>
</header>
<main id="top">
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
    <div class="map"><iframe title="Map to ${esc(site.church_name)}" src="${esc(site.map_embed_url)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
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

<section id="contact"><div class="wrap">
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
</main>
<footer>
  <p>${esc(site.footer_text)}</p>
  <p class="small">${esc(site.address_line1)}, ${esc(site.address_line2)} · <a href="tel:${esc(site.phone_link)}">${esc(site.phone_display)}</a> · <a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
  <p class="small"><a href="${esc(site.denomination_url)}" target="_blank" rel="noopener">United Pentecostal Church International</a></p>
  <p class="credit"><a href="${esc(site.credit_url)}" target="_blank" rel="noopener">${esc(site.credit_text)}</a></p>
</footer>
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
</body></html>`;

const thanks = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Thank you</title><link rel="stylesheet" href="/style.css"></head><body><main class="wrap narrow" style="padding:6rem 1rem;text-align:center"><h1>Thank you!</h1><p>Your message was sent. We will be in touch soon.</p><p><a class="btn" href="/">Back to home</a></p></main></body></html>`;

const out = path.join(__dirname, 'public');
fs.rmSync(out, {recursive: true, force: true});
fs.cpSync(path.join(__dirname, 'src'), out, {recursive: true});
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'thanks.html'), thanks);
console.log(`Built: ${events.length} event(s), ${photos.length} photo(s)`);
