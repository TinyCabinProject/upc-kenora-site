// Website content for the Church Login editors.
//   GET  /api/content  -> the live content (public; it is all shown on the website anyway)
//   POST /api/content  { editor, data } -> saves one editor (session + that editor's permission)
import { loadContent, saveEdit, EDITORS } from '../staff/lib/content.mjs';
import { can } from '../staff/lib/portal.mjs';
import { json, authorize, readJson } from '../staff/lib/http.mjs';

export default async function handler(req) {
  const method = req.method.toUpperCase();
  try {
    if (method === 'GET') return json(200, await loadContent());
    if (method === 'POST') {
      const peek = await readJson(req);
      const ed = peek && EDITORS[peek.editor];
      if (!ed) {
        const auth = await authorize(req, () => true);
        if (auth instanceof Response) return auth;
        return json(400, { error: 'bad_editor' });
      }
      const auth = await authorize(req, (p) => can(p, ed.perm));
      if (auth instanceof Response) return auth;
      try {
        const c = await saveEdit(peek.editor, peek.data, auth.email);
        return json(200, { ok: true, content: c });
      } catch (e) {
        if (/^(bad_|not_|event_|page_)/.test(e.message)) return json(400, { error: e.message });
        throw e;
      }
    }
    return json(405, { error: 'method_not_allowed' });
  } catch (e) {
    console.error('content-api error', e && e.message);
    return json(500, { error: 'server_error' });
  }
}

export const config = { path: '/api/content' };
