/**
 * Serveur local qui reproduit le comportement de Vercel (cleanUrls, 404.html).
 *
 *   node scripts/serve.mjs [port]
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 4173);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

const isFile = async (p) => {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
};

createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const safe = normalize(url).replace(/^(\.\.[/\\])+/, '');

  // cleanUrls : /page.html → /page
  if (safe.endsWith('.html')) {
    const target = safe === '/index.html' ? '/' : safe.slice(0, -5);
    res.writeHead(308, { Location: target });
    return res.end();
  }
  // trailingSlash: false
  if (safe.length > 1 && safe.endsWith('/')) {
    res.writeHead(308, { Location: safe.slice(0, -1) });
    return res.end();
  }

  const candidates = safe === '/' ? ['index.html'] : [safe, `${safe}.html`];
  for (const c of candidates) {
    const p = join(dist, c);
    if (await isFile(p)) {
      res.writeHead(200, { 'Content-Type': types[extname(p)] || 'application/octet-stream' });
      return res.end(await readFile(p));
    }
  }
  res.writeHead(404, { 'Content-Type': types['.html'] });
  res.end(await readFile(join(dist, '404.html')));
}).listen(port, () => console.log(`→ http://localhost:${port}`));
