// Minimal dev/hosting server with zero dependencies.
// Serves ./public and proxies /api/* to SL Journey-planner v2, which avoids CORS issues in the browser.
// Usage: node server.js   (PORT env var optional, default 8080)

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = process.env.PORT || 8080;
const PUBLIC_DIR = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const SL_BASE = 'https://journeyplanner.integration.sl.se/v2/';
const ALLOWED_ENDPOINTS = new Set(['stop-finder', 'trips']);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

async function proxy(req, res, url) {
  const endpoint = url.pathname.slice('/api/'.length);
  if (!ALLOWED_ENDPOINTS.has(endpoint)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const upstream = await fetch(SL_BASE + endpoint + url.search);
    res.writeHead(upstream.status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (err) {
    console.error(err);
    res.writeHead(502).end();
  }
}

async function serveStatic(res, url) {
  const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
  if (path.includes('..')) {
    res.writeHead(400).end();
    return;
  }
  try {
    const body = await readFile(join(PUBLIC_DIR, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return proxy(req, res, url);
    return serveStatic(res, url);
  })
  .listen(PORT, () => console.log(`leavehome running at http://localhost:${PORT}`));
