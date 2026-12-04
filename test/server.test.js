import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 18000 + Math.floor(Math.random() * 1000);
const base = `http://localhost:${PORT}`;
let server, dir;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'leavehome-'));
  server = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: String(PORT), SETTINGS_FILE: join(dir, 'settings.json') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => server.stdout.once('data', resolve));
});

after(async () => {
  server.kill();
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
