// Shared request helpers (same pattern as Calvary's site-content.mjs).
import { readSession } from './session.mjs';
import { loadStaff } from './store.mjs';
import { findPerson } from './portal.mjs';

export const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...headers },
  });

export function sameOrigin(req) {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).host === new URL(req.url).host; } catch { return false; }
}

export async function readJson(req, max = 300_000) {
  if (!(req.headers.get('content-type') || '').includes('application/json')) return null;
  try { const t = await req.text(); return t.length > max ? null : JSON.parse(t); } catch { return null; }
}

export async function currentPerson(req) {
  const s = readSession(req);
  if (!s) return { people: null, person: null, email: null };
  const people = await loadStaff();
  return { people, person: findPerson(people, s.email), email: s.email };
}

// Returns { person, email } or a Response (401/403). `allowed(person)` decides the permission.
export async function authorize(req, allowed) {
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && !sameOrigin(req)) return json(403, { error: 'bad_origin' });
  const { person, email } = await currentPerson(req);
  if (!person) return json(401, { error: 'not_signed_in' });
  if (!allowed(person)) return json(403, { error: 'forbidden' });
  return { person, email };
}
