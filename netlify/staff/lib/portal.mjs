// Who can do what in the UPC Church Login. Simple version of Calvary's portal rules:
// admins can do everything (and Manage Staff); everyone else gets the boxes ticked for them.
export const PERMS = [
  { id: 'show_on_website', label: 'Show on website (turn sections and pages on/off, reorder)' },
  { id: 'church_details', label: 'Church details and service times' },
  { id: 'homepage_text', label: 'Welcome, About and Giving text and photos' },
  { id: 'events', label: 'Special events' },
  { id: 'gallery', label: 'Photo gallery' },
  { id: 'pages', label: 'Pages' },
  { id: 'messages', label: 'Recent messages (Facebook Page)' },
];
export const PERM_IDS = PERMS.map((p) => p.id);

export const findPerson = (people, email) =>
  people.find((p) => (p.emails || []).some((e) => e.toLowerCase() === String(email).toLowerCase())) || null;
export const isAdmin = (person) => !!(person && person.admin);
export const can = (person, perm) => !!(person && (person.admin || (PERM_IDS.includes(perm) && person[perm] === true)));
// Picture uploads: anyone who can edit something that takes pictures.
export const canUploadImages = (person) => ['homepage_text', 'events', 'gallery', 'pages'].some((k) => can(person, k));

export function viewFor(person, email) {
  const perms = {};
  for (const id of PERM_IDS) perms[id] = can(person, id);
  return { name: person.name || person.emails[0], email, title: person.title || '', isAdmin: isAdmin(person), perms };
}

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);

// Validates a person posted from Manage Staff. Throws on bad input.
export function sanitizePerson(p) {
  if (!p || typeof p !== 'object') throw new Error('bad_person');
  const emails = [...new Set((Array.isArray(p.emails) ? p.emails : String(p.emails || '').split(/[\s,;]+/))
    .map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
  if (!emails.length || emails.length > 5 || !emails.every((e) => EMAIL_RE.test(e) && e.length <= 254)) throw new Error('bad_email');
  const out = { emails, name: clean(p.name, 80) || emails[0], title: clean(p.title, 80), admin: !!p.admin };
  for (const id of PERM_IDS) out[id] = p[id] === true;
  return out;
}
