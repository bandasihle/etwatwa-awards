// Local server: serves public/ and the same API handler Vercel uses.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Load .env if present (no dependency needed).
try {
  for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
  }
} catch { /* no .env */ }

const { handle } = await import('./lib/app.js');
const { SECURITY_HEADERS } = await import('./lib/http.js');
const { getDb } = await import('./lib/db.js');

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };

function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  if (p === '/') p = '/index.html';
  if (!path.extname(p)) p += '.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) { res.statusCode = 403; return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    if (err) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return fs.createReadStream(path.join(PUBLIC, '404.html')).on('error', () => res.end('Not found')).pipe(res);
    }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(data);
  });
}

const port = Number(process.env.PORT || 3000);
await getDb();
http.createServer((req, res) => (req.url.startsWith('/api/') ? handle(req, res) : serveStatic(req, res)))
  .listen(port, () => console.log(`Etwatwa TV Awards running on http://localhost:${port}  (admin: /admin)${process.env.DEMO_MODE === '1' ? '  [demo mode]' : ''}`));
