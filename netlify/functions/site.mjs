// Renders the public homepage and custom pages from live content (repo seed + Church Login edits
// in Netlify Blobs), so portal edits show up without a rebuild. Static files (style.css, images,
// /admin, /staff-login, thanks.html) are still served directly (preferStatic).
import { renderPath } from '../../lib/render.mjs';
import { loadContent, SEED, mergeContent } from '../staff/lib/content.mjs';

export default async function handler(req) {
  const url = new URL(req.url);
  let content;
  try { content = await loadContent(); } catch (e) { console.error('site content', e && e.message); content = mergeContent(SEED, {}); }
  let r;
  try { r = renderPath(content, url.pathname); }
  catch (e) { console.error('site render', e && e.message); r = renderPath(mergeContent(SEED, {}), url.pathname); }
  if (r.redirect) return new Response(null, { status: 301, headers: { location: r.redirect } });
  const type = r.type || 'text/html; charset=utf-8';
  const body = r.body != null ? r.body : r.html;
  return new Response(req.method === 'HEAD' ? null : body, {
    status: r.status,
    headers: {
      'content-type': type,
      'cache-control': 'public, max-age=0, must-revalidate',
      'netlify-cdn-cache-control': 'no-store',
    },
  });
}

export const config = {
  path: ['/', '/*'],
  excludedPath: ['/api/*', '/staff', '/staff/*', '/staff-login', '/staff-login/*', '/admin', '/admin/*', '/images/*', '/.netlify/*', '/robots.txt', '/google18e229f41f4555d8.html'],
  method: ['GET'],
  preferStatic: true,
};
