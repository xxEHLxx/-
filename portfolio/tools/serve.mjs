#!/usr/bin/env node
/**
 * tools/serve.mjs — zero-dependency static server for local development.
 * Mirrors Vercel's behaviour for this project: real files only, 404.html
 * for unknown paths, query strings ignored when resolving files, plus the
 * short redirects declared in vercel.json.
 *
 * Usage: node tools/serve.mjs [port]   (default 4173)  —  or `npm run dev`
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] || process.env.PORT || 4173);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.mp4': 'video/mp4',
};

let redirects = [];
try {
  const conf = JSON.parse(await readFile(path.join(ROOT, 'vercel.json'), 'utf8'));
  redirects = conf.redirects || [];
} catch {
  redirects = [];
}

function matchRedirect(pathname) {
  for (const r of redirects) {
    const keys = [];
    const pattern = r.source.replace(/:(\w+)/g, (_, k) => {
      keys.push(k);
      return '([^/]+)';
    });
    const m = pathname.match(new RegExp(`^${pattern}/?$`));
    if (m) {
      let dest = r.destination;
      keys.forEach((k, i) => {
        dest = dest.replace(`:${k}`, encodeURIComponent(m[i + 1]));
      });
      return { dest, status: r.permanent ? 308 : 307 };
    }
  }
  return null;
}

async function send(res, file, status = 200) {
  const body = await readFile(file);
  res.writeHead(status, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let pathname = decodeURIComponent(url.pathname);

  const redirect = matchRedirect(pathname);
  if (redirect) {
    res.writeHead(redirect.status, { Location: redirect.dest });
    return res.end();
  }

  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.join(ROOT, pathname);
  if (!file.startsWith(ROOT) || pathname.startsWith('/tools/')) {
    return send(res, path.join(ROOT, '404.html'), 404);
  }
  try {
    const info = await stat(file);
    if (info.isDirectory()) return send(res, path.join(file, 'index.html'));
    return send(res, file);
  } catch {
    return send(res, path.join(ROOT, '404.html'), 404);
  }
});

server.listen(PORT, () => {
  console.log(`WARREN LIONEL® — http://localhost:${PORT}`);
});
