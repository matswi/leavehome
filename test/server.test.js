import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir;
const servers = [];

// Starts server.js on a random port and returns its base URL.
async function startServer(env = {}) {
  const port = 18000 + Math.floor(Math.random() * 1000) + servers.length * 1000;
  const server = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      PORT: String(port),
      SETTINGS_FILE: join(dir, `settings-${port}.json`),
      OPTIONS_FILE: join(dir, 'missing-options.json'),
      ...env,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  servers.push(server);
  await new Promise((resolve) => server.stdout.once('data', resolve));
  return `http://127.0.0.1:${port}`;
}

async function writeOptions(name, options) {
  const file = join(dir, name);
  await writeFile(file, JSON.stringify(options));
  return file;
}

let base;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'leavehome-'));
  base = await startServer();
});

after(async () => {
  for (const server of servers) server.kill();
  await rm(dir, { recursive: true, force: true });
});

test('settings are 404 until saved, then shared', async () => {
  assert.equal((await fetch(`${base}/settings`)).status, 404);
  const put = await fetch(`${base}/settings`, { method: 'PUT', body: JSON.stringify({ walkToStop: 7 }) });
  assert.equal(put.status, 204);
  const get = await fetch(`${base}/settings`);
  assert.equal(get.status, 200);
  assert.deepEqual(await get.json(), { walkToStop: 7 });
});

test('settings reject non-objects and oversized bodies', async () => {
  assert.equal((await fetch(`${base}/settings`, { method: 'PUT', body: '[1]' })).status, 400);
  assert.equal((await fetch(`${base}/settings`, { method: 'PUT', body: 'nope' })).status, 400);
  const big = JSON.stringify({ x: 'a'.repeat(20000) });
  assert.equal((await fetch(`${base}/settings`, { method: 'PUT', body: big })).status, 413);
});

test('serves the app when not running as an add-on', async () => {
  assert.equal((await fetch(`${base}/`)).status, 200);
});

test('as an add-on, only the ingress proxy may connect', async () => {
  const OPTIONS_FILE = await writeOptions('options-locked.json', { allow_direct_access: false });
  const locked = await startServer({ OPTIONS_FILE });
  assert.equal((await fetch(`${locked}/`)).status, 403);
  assert.equal((await fetch(`${locked}/settings`)).status, 403);

  const viaIngress = await startServer({ OPTIONS_FILE, INGRESS_IP: '127.0.0.1' });
  assert.equal((await fetch(`${viaIngress}/`)).status, 200);
});

test('as an add-on, a broken options file stays locked to ingress', async () => {
  const OPTIONS_FILE = join(dir, 'options-broken.json');
  await writeFile(OPTIONS_FILE, 'not json');
  const broken = await startServer({ OPTIONS_FILE });
  assert.equal((await fetch(`${broken}/`)).status, 403);
});

test('as an add-on, allow_direct_access lets anyone connect', async () => {
  const OPTIONS_FILE = await writeOptions('options-open.json', { allow_direct_access: true });
  const open = await startServer({ OPTIONS_FILE });
  assert.equal((await fetch(`${open}/`)).status, 200);
});
