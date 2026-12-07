// Vercel entry: vercel.json rewrites /api/<path> to /api/index?__p=<path>.
// Put the original path back so the router sees /api/<path>.
import { handle } from '../lib/app.js';

export default function handler(req, res) {
  res.setHeader("X-Seen-Url", encodeURI(req.url));
  const url = new URL(req.url, 'http://local');
  const p = url.searchParams.get('__p');
  if (p !== null) {
    url.searchParams.delete('__p');
    const qs = url.searchParams.toString();
    req.url = `/api/${p.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
  }
  return handle(req, res);
}
