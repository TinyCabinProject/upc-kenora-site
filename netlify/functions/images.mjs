// Picture uploads for the editable website sections.
// POST /api/images  (raw body, content-type image/jpeg|png|webp, max 1.5 MB; the staff page resizes
//   to 1600px on the long edge before upload)  -> { url: '/api/images/<id>' }
// GET  /api/images/<id>  -> the picture (public, cached for a year; ids never change).
// Stored in the 'site-images' Netlify Blobs store. Upload needs a website editing permission.
import { saveImage, loadImage } from '../staff/lib/store.mjs';
import { canUploadImages } from '../staff/lib/portal.mjs';
import { authorize, json } from '../staff/lib/http.mjs';
import crypto from 'node:crypto';

export const MAX_IMAGE_BYTES = 1_500_000;
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function sniffImage(buf) {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}

export default async function handler(req) {
  const method = req.method.toUpperCase();
  try {
    if (method === 'GET' || method === 'HEAD') {
      const id = new URL(req.url).pathname.split('/').filter(Boolean)[2] || '';
      if (!/^[a-f0-9]{24}\.(jpg|png|webp)$/.test(id)) return json(404, { error: 'not_found' });
      const img = await loadImage(id);
      if (!img) return json(404, { error: 'not_found' });
      return new Response(method === 'HEAD' ? null : img.data, {
        status: 200,
        headers: { 'content-type': img.contentType, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
      });
    }
    if (method === 'POST') {
      const auth = await authorize(req, canUploadImages);
      if (auth instanceof Response) return auth;
      const declared = String(req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!TYPES[declared]) return json(415, { error: 'unsupported_type' });
      const len = Number(req.headers.get('content-length') || 0);
      if (len > MAX_IMAGE_BYTES) return json(413, { error: 'too_large' });
      const buf = await req.arrayBuffer();
      if (!buf.byteLength) return json(400, { error: 'empty' });
      if (buf.byteLength > MAX_IMAGE_BYTES) return json(413, { error: 'too_large' });
      const kind = sniffImage(buf);
      if (!kind || kind !== declared) return json(415, { error: 'unsupported_type' });
      const id = crypto.randomBytes(12).toString('hex') + '.' + TYPES[kind];
      await saveImage(id, buf, kind, auth.email);
      return json(200, { ok: true, url: '/api/images/' + id });
    }
    return json(405, { error: 'method_not_allowed' });
  } catch (e) {
    console.error('site-images error', e && e.message);
    return json(500, { error: 'server_error' });
  }
}

export const config = { path: ['/api/images', '/api/images/*'] };
