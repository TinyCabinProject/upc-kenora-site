// UPC Church Login API (ported from Calvary's staff portal, simplified).
//   GET  /api/staff/config       -> { clientId, ready, emailLogin }          (public)
//   POST /api/staff/login        -> verifies Google ID token, sets session cookie
//   POST /api/staff/request      -> records an access request (Google-verified email)
//   POST /api/staff/email-link   -> emails a sign-in link (only when RESEND_API_KEY + STAFF_FROM_EMAIL are set)
//   GET  /api/staff/email-login  -> signs in from an emailed link
//   POST /api/staff/logout       -> clears session cookie
//   GET  /api/staff/me           -> who is signed in and what they can edit (401 without session)
//   GET  /api/staff/admin        -> Manage Staff data (admins only)
//   POST /api/staff/admin        -> save / remove person, dismiss request (admins only)
import { verifyGoogleIdToken } from '../staff/lib/google.mjs';
import { makeSession, sessionCookie, clearCookie } from '../staff/lib/session.mjs';
import { loadStaff, saveStaff, loadRequests, saveRequests } from '../staff/lib/store.mjs';
import { findPerson, viewFor, sanitizePerson, PERMS } from '../staff/lib/portal.mjs';
import { json, sameOrigin, readJson, currentPerson } from '../staff/lib/http.mjs';
import {
  emailLoginEnabled, validEmail, makeEmailLink, readEmailLink,
  onCooldown, markSent, emailLoginUrl, sendSignInEmail,
} from '../staff/lib/email-link.mjs';

const clientId = () => (process.env.GOOGLE_CLIENT_ID || '').trim();
const sessionReady = () => (process.env.SESSION_SECRET || '').length >= 32;

export default async function handler(req) {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/staff\/?/, '').replace(/\/$/, '');
  const method = req.method.toUpperCase();

  try {
    if (route === 'config' && method === 'GET') {
      const id = clientId();
      const ready = !!id && sessionReady();
      return json(200, {
        clientId: ready ? id : '',
        ready,
        emailLogin: sessionReady() && emailLoginEnabled(),
        message: ready ? '' : 'Sign-in is being set up. Please check back soon.',
      });
    }

    if (method === 'POST' && !sameOrigin(req)) return json(403, { error: 'bad_origin' });

    if ((route === 'login' || route === 'request') && method === 'POST') {
      if (!clientId() || !sessionReady()) return json(503, { error: 'not_set_up' });
      const b = await readJson(req, 100_000);
      if (!b || !b.credential) return json(400, { error: 'missing_credential' });
      let g;
      try { g = await verifyGoogleIdToken(b.credential, clientId()); }
      catch (e) { return json(401, { error: 'invalid_token', reason: e.message }); }
      const people = await loadStaff();
      const person = findPerson(people, g.email);
      if (route === 'login') {
        if (!person) return json(403, { error: 'not_staff', email: g.email, name: g.name });
        return json(200, { ok: true, name: person.name }, { 'set-cookie': sessionCookie(makeSession(g.email)) });
      }
      if (person) return json(200, { ok: true, already: true });
      const requests = (await loadRequests()).filter((r) => r.email !== g.email);
      if (requests.length >= 50) return json(429, { error: 'too_many_requests' });
      requests.push({
        email: g.email,
        name: String(g.name || '').slice(0, 80),
        note: String(b.note || '').replace(/[\u0000-\u001f<>]/g, ' ').slice(0, 300),
        when: new Date().toISOString(),
      });
      await saveRequests(requests);
      return json(200, { ok: true });
    }

    if (route === 'email-link' && method === 'POST') {
      if (!emailLoginEnabled() || !sessionReady()) return json(503, { error: 'email_login_off' });
      const b = await readJson(req, 10_000);
      const email = validEmail(b && b.email);
      if (!email) return json(400, { error: 'bad_email' });
      // Always look successful so the page does not reveal who is on the staff list.
      const person = findPerson(await loadStaff(), email);
      if (person && !onCooldown(email)) {
        try {
          await sendSignInEmail({ to: email, url: emailLoginUrl(req, makeEmailLink(email)) });
          markSent(email);
        } catch (e) { console.error('email-link send', e && e.message); }
      }
      return json(200, { ok: true });
    }

    if (route === 'email-login' && method === 'GET') {
      const redirect = (path, cookie) => new Response(null, {
        status: 302,
        headers: { location: path, 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) },
      });
      const link = readEmailLink(url.searchParams.get('token') || '');
      if (!link) return redirect('/staff-login/?error=link');
      if (!findPerson(await loadStaff(), link.email)) return redirect('/staff-login/?error=link');
      return redirect('/staff/', sessionCookie(makeSession(link.email)));
    }

    if (route === 'logout' && method === 'POST') {
      return json(200, { ok: true }, { 'set-cookie': clearCookie() });
    }

    if (route === 'me' && method === 'GET') {
      const { person, email } = await currentPerson(req);
      if (!person) return json(401, { error: 'not_signed_in' }, { 'set-cookie': clearCookie() });
      return json(200, viewFor(person, email));
    }

    if (route === 'admin') {
      const { people, person, email } = await currentPerson(req);
      if (!person) return json(401, { error: 'not_signed_in' });
      if (!person.admin) return json(403, { error: 'not_admin' });
      if (method === 'GET') return json(200, { people, requests: await loadRequests(), perms: PERMS, me: email });
      if (method === 'POST') {
        const b = await readJson(req, 100_000);
        if (!b || !b.action) return json(400, { error: 'bad_request' });
        const next = people.slice();
        if (b.action === 'save') {
          let p;
          try { p = sanitizePerson(b.person); } catch (e) { return json(400, { error: e.message }); }
          const idx = Number.isInteger(b.index) ? b.index : -1;
          if (idx >= next.length) return json(400, { error: 'bad_index' });
          const clash = next.findIndex((q, i) => i !== idx && q.emails.some((e) => p.emails.includes(e.toLowerCase())));
          if (clash !== -1) return json(400, { error: 'email_in_use' });
          if (idx >= 0) next[idx] = p; else next.push(p);
        } else if (b.action === 'remove') {
          const idx = b.index;
          if (!Number.isInteger(idx) || idx < 0 || idx >= next.length) return json(400, { error: 'bad_index' });
          next.splice(idx, 1);
        } else if (b.action === 'dismiss') {
          await saveRequests((await loadRequests()).filter((r) => r.email !== String(b.email || '').toLowerCase()));
          return json(200, { ok: true });
        } else {
          return json(400, { error: 'bad_action' });
        }
        if (!next.some((p) => p.admin)) return json(400, { error: 'need_one_admin' });
        if (!findPerson(next, email)?.admin) return json(400, { error: 'cannot_remove_own_admin' });
        await saveStaff(next, email);
        const added = new Set(next.flatMap((p) => p.emails));
        const reqs = await loadRequests();
        const left = reqs.filter((r) => !added.has(r.email));
        if (left.length !== reqs.length) await saveRequests(left);
        return json(200, { ok: true, people: next });
      }
    }

    return json(404, { error: 'not_found' });
  } catch (e) {
    console.error('staff-api error', e && e.message);
    return json(500, { error: 'server_error' });
  }
}

export const config = { path: '/api/staff/*' };
