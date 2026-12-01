import { test } from 'node:test';
import assert from 'node:assert/strict';

// sl.js reads location/localStorage at import time; provide minimal stubs.
globalThis.location = { href: 'http://localhost/' };
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
const { toJourney, stockholmDateTime } = await import('../public/sl.js');

test('toJourney prefers real-time and lists lines', () => {
  const j = toJourney({
    legs: [
      {
        origin: { departureTimePlanned: '2026-12-02T06:40:00Z', departureTimeEstimated: '2026-12-02T06:41:00Z' },
        destination: { arrivalTimePlanned: '2026-12-02T06:50:00Z' },
        transportation: { disassembledName: '4', product: { name: 'Buss' } },
      },
      {
        origin: { departureTimePlanned: '2026-12-02T06:55:00Z' },
        destination: { arrivalTimePlanned: '2026-12-02T07:05:00Z', arrivalTimeEstimated: '2026-12-02T07:06:00Z' },
        transportation: { disassembledName: '17', product: { name: 'Tunnelbana' } },
      },
    ],
  });
  assert.equal(j.departure.toISOString(), '2026-12-02T06:41:00.000Z');
  assert.equal(j.arrival.toISOString(), '2026-12-02T07:06:00.000Z');
  assert.deepEqual(j.lines, ['Buss 4', 'Tunnelbana 17']);
});

test('toJourney returns null without legs', () => {
  assert.equal(toJourney({ legs: [] }), null);
});

test('stockholmDateTime formats in Stockholm time', () => {
  // 07:10 UTC in December = 08:10 in Stockholm (CET)
  assert.deepEqual(stockholmDateTime(new Date('2026-12-02T07:10:00Z')), { date: '20261202', time: '0810' });
});
