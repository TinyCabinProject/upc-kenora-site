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

// ---- Load the repo content (the "seed"). The staff portal saves edits to Netlify Blobs; the
// site function (netlify/functions/site.mjs) renders this seed merged with those edits.
const site = rd('content/site.json');
const homepage = rd('content/homepage.json');
const gallery = fs.existsSync(path.join(__dirname, 'content/gallery.json')) ? rd('content/gallery.json') : {photos: []};
const seo = fs.existsSync(path.join(__dirname, 'content/seo.json')) ? rd('content/seo.json') : {site_url: 'https://upckenora.netlify.app', title: '', description: '', google_site_verification: ''};
const strip = o => { const {_file, ...rest} = o; return rest; };
const evDir = path.join(__dirname, 'content/events');
const events = fs.existsSync(evDir) ? fs.readdirSync(evDir).filter(f => f.endsWith('.md')).sort()
  .map(f => ({...strip(frontmatter(path.join(evDir, f))), id: path.basename(f, '.md')})) : [];
const pageDir = path.join(__dirname, 'content/pages');
const pages = fs.existsSync(pageDir) ? fs.readdirSync(pageDir).filter(f => f.endsWith('.md')).sort().map(f => {
  const p = strip(frontmatter(path.join(pageDir, f)));
  return {...p, slug: p.slug || path.basename(f, '.md')};
}) : [];
const seed = {site, homepage, events, gallery, pages, seo};

(async () => {
  const {createRenderer, robotsTxt, sitemapXml} = await import('./lib/render.mjs');
  const r = createRenderer(seed);
  const out = path.join(__dirname, 'public');
  fs.rmSync(out, {recursive: true, force: true});
  fs.cpSync(path.join(__dirname, 'src'), out, {recursive: true});
  // Seed content, bundled into the site/content functions.
  const genDir = path.join(__dirname, 'netlify/generated');
  fs.mkdirSync(genDir, {recursive: true});
  fs.writeFileSync(path.join(genDir, 'seed-content.json'), JSON.stringify(seed, null, 1));
  // Church Login dashboard shell, served by netlify/functions/staff-page.mjs to signed-in staff only.
  const shell = fs.readFileSync(path.join(__dirname, 'netlify/staff/templates/portal.html'), 'utf8');
  fs.writeFileSync(path.join(genDir, 'staff-shell.mjs'), `// Generated by build.js from netlify/staff/templates/portal.html\nexport default ${JSON.stringify(shell)};\n`);
  // The homepage and custom pages are served live by netlify/functions/site.mjs; thanks.html stays static.
  fs.writeFileSync(path.join(out, 'thanks.html'), r.thanks());
  fs.writeFileSync(path.join(out, 'robots.txt'), robotsTxt(seed));
  fs.writeFileSync(path.join(out, 'sitemap.xml'), sitemapXml(seed));
  // Netlify Forms are detected from static HTML at deploy time. The homepage is rendered by a
  // function, so keep a hidden copy of the contact form here so submissions keep working.
  fs.writeFileSync(path.join(out, 'forms.html'), `<!doctype html><html><head><meta name="robots" content="noindex"><title>Forms</title></head><body>
<form name="contact" method="POST" data-netlify="true" netlify-honeypot="bot-field" action="/thanks.html" hidden>
<input type="hidden" name="form-name" value="contact"><input name="bot-field"><input type="text" name="name"><input type="email" name="email"><textarea name="message"></textarea>
</form></body></html>`);
  if (process.argv.includes('--preview')) {
    // Static copies for local checks only (not deployed): node build.js --preview
    const pv = path.join(__dirname, 'preview-html');
    fs.rmSync(pv, {recursive: true, force: true});
    fs.mkdirSync(pv, {recursive: true});
    fs.writeFileSync(path.join(pv, 'index.html'), r.home());
    for (const p of r.pages) fs.writeFileSync(path.join(pv, `${p.slug}.html`), r.page(p.slug));
  }
  const s = r.stats;
  console.log(`Built: ${s.events} event(s), ${s.photos} photo(s), ${s.pages} page(s), ${s.sections} homepage section(s)`);
})().catch(e => { console.error(e); process.exit(1); });
