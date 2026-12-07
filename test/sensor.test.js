import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startSensors, sensorStates, nextDelay, SENSOR_ID, BINARY_SENSOR_ID } from '../sensor.js';

process.env.TZ = 'Europe/Stockholm';

let dir, ha, apiBase;
const posts = [];

// A stand-in for Home Assistant's REST API that records what was posted.
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'leavehome-sensor-'));
  ha = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    posts.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
    res.writeHead(req.url.includes('fail') ? 500 : 200).end('{}');
  });
  await new Promise((resolve) => ha.listen(0, '127.0.0.1', resolve));
  apiBase = `http://127.0.0.1:${ha.address().port}/api`;
});

after(async () => {
  ha.close();
  await rm(dir, { recursive: true, force: true });
});

const SETTINGS = {
  homeStop: { id: 'H', name: 'Hemma' },
  schoolStop: { id: 'S', name: 'Skolan' },
  walkToStop: 5,
  walkToSchool: 5,
  buffer: 5,
  maxChanges: 1,
  startTimes: { 1: '08:15', 2: '08:15', 3: '08:15', 4: '08:15', 5: '08:15' },
};

// Monday 7 December 2026, Stockholm time (UTC+1).
const MONDAY = (hhmm) => new Date(`2026-12-07T${hhmm}:00+01:00`);

function journey(dep, arr, lines = ['Buss 4']) {
  return {
    departure: MONDAY(dep),
    arrival: MONDAY(arr),
    lines,
    legs: lines.map((line) => ({ line, from: 'Hemma', to: 'Skolan' })),
  };
}

async function settingsFile(name, settings) {
  const file = join(dir, name);
  if (settings) await writeFile(file, JSON.stringify(settings));
  return file;
}

function lastPosted(entityId) {
  return posts.filter((p) => p.url === `/api/states/${entityId}`).at(-1)?.body;
}

test('publishes when to leave for the next school start', async () => {
  const calls = [];
  const sensors = startSensors({
    settingsFile: await settingsFile('ok.json', SETTINGS),
    token: 'secret',
    apiBase,
    schedule: false,
    now: () => MONDAY('07:20'),
    fetchTrips: async (...args) => {
      calls.push(args);
      return [journey('07:35', '07:58'), journey('07:45', '08:05'), journey('07:55', '08:10')];
    },
  });
  const delay = await sensors.tick();

  // Must arrive at the school stop by 08:15 - 5 - 5 = 08:05.
  assert.equal(calls[0][2].toISOString(), MONDAY('08:05').toISOString());
  assert.equal(calls[0][3], 1);

  const sensor = lastPosted(SENSOR_ID);
  assert.equal(sensor.state, MONDAY('07:40').toISOString()); // 07:45 departure - 5 min walk
  assert.equal(sensor.attributes.device_class, 'timestamp');
  assert.equal(sensor.attributes.minutes_left, 20);
  assert.deepEqual(sensor.attributes.lines, ['Buss 4']);
  assert.equal(sensor.attributes.leave_time, '07:40');
  assert.equal(sensor.attributes.leave_day, 'måndag');
  assert.equal(sensor.attributes.departure_time, '07:45');
  assert.equal(sensor.attributes.arrival_time, '08:10');
  assert.equal(sensor.attributes.summary, 'måndag 07:40, Buss 4 07:45');
  assert.deepEqual(sensor.attributes.change_minutes, []);
  assert.equal(lastPosted(BINARY_SENSOR_ID).state, 'off');
  assert.equal(posts.at(-1).auth, 'Bearer secret');
  assert.equal(delay, 60_000); // school starts within 3 hours: update every minute
});

test('the binary sensor turns on shortly before it is time to leave', () => {
  const plan = {
    journey: journey('07:45', '08:05'),
    leaveHome: MONDAY('07:40'),
    arriveSchool: MONDAY('08:10'),
    schoolStart: MONDAY('08:15'),
  };
  const at = (hhmm) => sensorStates({ plan, now: MONDAY(hhmm), leadMinutes: 5 })[BINARY_SENSOR_ID].state;
  assert.equal(at('07:34'), 'off');
  assert.equal(at('07:35'), 'on');
  assert.equal(at('07:39'), 'on');
  assert.equal(at('07:40'), 'off');
});

test('publishes unknown with a reason when stops are not set', async () => {
  const sensors = startSensors({
    settingsFile: await settingsFile('missing.json'),
    token: 't',
    apiBase,
    schedule: false,
    now: () => MONDAY('07:20'),
    fetchTrips: async () => assert.fail('should not call SL'),
  });
  assert.equal(await sensors.tick(), 15 * 60_000);
  const sensor = lastPosted(SENSOR_ID);
  assert.equal(sensor.state, 'unknown');
  assert.match(sensor.attributes.reason, /Hållplatser/);
  assert.equal(lastPosted(BINARY_SENSOR_ID).state, 'off');
});

test('publishes unknown and retries sooner when SL fails', async () => {
  const errors = [];
  const sensors = startSensors({
    settingsFile: await settingsFile('ok2.json', SETTINGS),
    token: 't',
    apiBase,
    schedule: false,
    now: () => MONDAY('07:20'),
    fetchTrips: async () => {
      throw new Error('SL svarade 503');
    },
    log: { error: (m) => errors.push(m) },
  });
  assert.equal(await sensors.tick(), 5 * 60_000);
  assert.equal(lastPosted(SENSOR_ID).state, 'unknown');
  assert.equal(lastPosted(SENSOR_ID).attributes.reason, 'SL svarade 503');
  await sensors.tick();
  assert.equal(errors.length, 1, 'the same problem is logged once');
});

test('a Home Assistant error is logged, not thrown', async () => {
  const errors = [];
  const sensors = startSensors({
    settingsFile: await settingsFile('ok3.json', SETTINGS),
    token: 't',
    apiBase: `${apiBase}/fail`,
    schedule: false,
    now: () => MONDAY('07:20'),
    fetchTrips: async () => [journey('07:45', '08:05')],
    log: { error: (m) => errors.push(m) },
  });
  assert.equal(await sensors.tick(), 5 * 60_000);
  assert.match(errors[0], /500/);
});

test('updates rarely when school is far away', () => {
  assert.equal(nextDelay(MONDAY('08:15'), new Date('2026-12-06T20:00:00+01:00')), 15 * 60_000);
  assert.equal(nextDelay(null, MONDAY('09:00')), 15 * 60_000);
});

test('refresh() updates right away with the new settings', async () => {
  const file = join(dir, 'later.json');
  const sensors = startSensors({
    settingsFile: file,
    token: 't',
    apiBase,
    now: () => MONDAY('07:20'),
    fetchTrips: async () => [journey('07:45', '08:05')],
  });
  await sensors.refresh(); // joins the first update started by startSensors
  assert.equal(lastPosted(SENSOR_ID).state, 'unknown');

  await writeFile(file, JSON.stringify(SETTINGS));
  await sensors.refresh();
  sensors.stop();
  assert.equal(lastPosted(SENSOR_ID).state, MONDAY('07:40').toISOString());
});
