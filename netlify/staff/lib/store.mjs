// Netlify Blobs access. Staff list + access requests live in store 'staff-portal' (keys 'staff',
// 'requests'); website content edits in store 'site-content' (one key per area); uploaded
// pictures in store 'site-images'. Everything falls back to the bundled seeds until first save.
import seed from '../data/staff.json' with { type: 'json' };

const overrides = {}; // tests only: in-memory stores keyed by store name
export function __setStoreForTests(name, s) { overrides[name] = s; }

async function store(name) {
  if (overrides[name]) return overrides[name];
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name, consistency: 'strong' });
}

export async function loadStaff() {
  const s = await store('staff-portal');
  const v = await s.get('staff', { type: 'json' });
  if (v && Array.isArray(v.people)) return v.people;
  return JSON.parse(JSON.stringify(seed.people));
}
export async function saveStaff(people, by) {
  const s = await store('staff-portal');
  await s.setJSON('staff', { people, updated: new Date().toISOString(), by });
}
export async function loadRequests() {
  const s = await store('staff-portal');
  const v = await s.get('requests', { type: 'json' });
  return v && Array.isArray(v.requests) ? v.requests : [];
}
export async function saveRequests(requests) {
  const s = await store('staff-portal');
  await s.setJSON('requests', { requests });
}

export const AREAS = ['site', 'homepage', 'events', 'gallery', 'pages'];
// Returns { area: value } for every area saved from the portal (missing areas use the seed).
export async function loadContentEdits() {
  const s = await store('site-content');
  const out = {};
  await Promise.all(AREAS.map(async (a) => {
    const v = await s.get(a, { type: 'json' });
    if (v && typeof v === 'object' && 'doc' in v) out[a] = v.doc;
  }));
  return out;
}
export async function saveContentArea(area, doc, by) {
  if (!AREAS.includes(area)) throw new Error('bad_area');
  const s = await store('site-content');
  await s.setJSON(area, { doc, updated: new Date().toISOString(), by });
}

export async function saveImage(key, bytes, contentType, by) {
  const s = await store('site-images');
  await s.set(key, bytes, { metadata: { contentType, by, uploaded: new Date().toISOString() } });
}
export async function loadImage(key) {
  const s = await store('site-images');
  const r = await s.getWithMetadata(key, { type: 'arrayBuffer' });
  if (!r || !r.data) return null;
  return { data: r.data, contentType: (r.metadata && r.metadata.contentType) || 'application/octet-stream' };
}
