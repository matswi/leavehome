// Minimal dev/hosting server with zero dependencies.
// Serves ./public and proxies /api/* to SL Journey-planner v2, which avoids CORS issues in the browser.
// Also stores the shared settings in a JSON file (GET/PUT /settings), so everyone using
// this server sees the same settings. There is no login: anyone who can reach the server can change them.
// Usage: node server.js   (PORT env var optional, default 8080;
//                          SETTINGS_FILE optional, default ./settings.json)
//
// As a Home Assistant add-on (see ha-addon/), the Supervisor writes the add-on options to
// /data/options.json (or OPTIONS_FILE). When that file exists, only Home Assistant's ingress
// proxy may connect, unless the option allow_direct_access is true. With the Supervisor's token
// (homeassistant_api in config.yaml) it also publishes "time to leave" sensors, see sensor.js.

import http from 'node:http';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSensors } from './sensor.js';

const PORT = process.env.PORT || 8080;
const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC_DIR = join(ROOT_DIR, 'public');
const SETTINGS_FILE = process.env.SETTINGS_FILE || join(ROOT_DIR, 'settings.json');
const OPTIONS_FILE = process.env.OPTIONS_FILE || '/data/options.json';
// The only address Home Assistant's ingress proxy connects from. Overridable for tests.
const INGRESS_IP = process.env.INGRESS_IP || '172.30.32.2';
const MAX_SETTINGS_BYTES = 16 * 1024;
const SL_BASE = 'https://journeyplanner.integration.sl.se/v2/';
const ALLOWED_ENDPOINTS = new Set(['stop-finder', 'trips']);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

// Returns the add-on options, or null when not running as a Home Assistant add-on.
async function loadOptions() {
  try {
    return JSON.parse(await readFile(OPTIONS_FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    // The file exists but can't be read: stay locked down to ingress.
    console.error(`Could not read ${OPTIONS_FILE}:`, err.message);
    return {};
  }
}

const options = await loadOptions();
// Set when the Home Assistant sensors run, so saving settings updates them right away.
let sensors = null;
const ingressOnly = options !== null && options.allow_direct_access !== true;

function clientIp(req) {
  return (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}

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

async function settingsHandler(req, res) {
  const json = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
  if (req.method === 'GET') {
    try {
      const body = await readFile(SETTINGS_FILE);
      res.writeHead(200, json).end(body);
    } catch (err) {
      if (err.code === 'ENOENT') res.writeHead(404, json).end('{}');
      else {
        console.error(err);
        res.writeHead(500).end();
      }
    }
    return;
  }
  if (req.method !== 'PUT') {
    res.writeHead(405, { allow: 'GET, PUT' }).end();
    return;
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_SETTINGS_BYTES) {
      res.writeHead(413).end();
      return;
    }
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    data = null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    res.writeHead(400).end();
    return;
  }
  try {
    // Write to a temp file and rename, so a crash never leaves a half-written file.
    const tmp = `${SETTINGS_FILE}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, SETTINGS_FILE);
    res.writeHead(204).end();
    sensors?.refresh();
  } catch (err) {
    console.error(err);
    res.writeHead(500).end();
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
    if (ingressOnly && clientIp(req) !== INGRESS_IP) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Forbidden');
      return;
    }
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return proxy(req, res, url);
    if (url.pathname === '/settings') return settingsHandler(req, res);
    return serveStatic(res, url);
  })
  .listen(PORT, () => {
    console.log(`leavehome running at http://localhost:${PORT}`);
    if (ingressOnly) console.log(`Home Assistant add-on: only ingress (${INGRESS_IP}) may connect`);
    else if (options) console.log('Home Assistant add-on: direct access allowed');
    if (options && options.publish_sensors !== false && process.env.SUPERVISOR_TOKEN) {
      console.log('Home Assistant add-on: publishing sensor.time_to_leave and binary_sensor.time_to_leave_now');
      sensors = startSensors({
        settingsFile: SETTINGS_FILE,
        token: process.env.SUPERVISOR_TOKEN,
        apiBase: process.env.HA_API_BASE || 'http://supervisor/core/api',
        leadMinutes: Number(options.lead_minutes) || 5,
      });
    }
  });
