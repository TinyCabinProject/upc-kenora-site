// Serves /staff/ only to signed-in staff; everyone else is sent to /staff-login/.
import shell from '../generated/staff-shell.mjs';
import { readSession } from '../staff/lib/session.mjs';
import { loadStaff } from '../staff/lib/store.mjs';
import { findPerson } from '../staff/lib/portal.mjs';

export default async function handler(req) {
  const url = new URL(req.url);
  if (url.pathname !== '/staff/') return Response.redirect(new URL('/staff/', url), 301);
  let ok = false;
  const s = readSession(req);
  if (s) { try { ok = !!findPerson(await loadStaff(), s.email); } catch { ok = false; } }
  if (!ok) return new Response(null, { status: 302, headers: { location: '/staff-login/', 'cache-control': 'no-store' } });
  return new Response(shell, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store, private', 'x-robots-tag': 'noindex, nofollow' },
  });
}

export const config = { path: ['/staff', '/staff/', '/staff/*'] };
