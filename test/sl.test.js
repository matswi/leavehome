import { test } from 'node:test';
import assert from 'node:assert/strict';

// No browser stubs: sl.js must also load in Node, where sensor.js uses it.
const { toJourney, stockholmDateTime, fetchTrips } = await import('../public/sl.js');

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
  assert.equal(j.legs.length, 2);
  assert.equal(j.legs[1].departure.toISOString(), '2026-12-02T06:55:00.000Z');
});

test('toJourney lists every ride with its own times and skips walking between platforms', () => {
  const j = toJourney({
    legs: [
      {
        origin: { name: 'Stocksund', departureTimePlanned: '2026-12-07T06:40:00Z' },
        destination: { name: 'Stockholms östra', arrivalTimePlanned: '2026-12-07T06:52:00Z' },
        transportation: { disassembledName: '27', product: { name: 'Roslagsbanan', class: 4 } },
      },
      {
        origin: { name: 'Stockholms östra' },
        destination: { name: 'Tekniska högskolan' },
        transportation: { product: { name: 'Fotgängare', class: 100 } },
      },
      {
        origin: { disassembledName: 'Tekniska högskolan', departureTimePlanned: '2026-12-07T06:57:00Z', departureTimeEstimated: '2026-12-07T06:58:00Z' },
        destination: { disassembledName: 'T-Centralen', arrivalTimePlanned: '2026-12-07T07:04:00Z' },
        transportation: { disassembledName: '14', product: { name: 'Tunnelbana', class: 2 } },
      },
    ],
  });
  assert.deepEqual(
    j.legs.map((r) => [r.line, r.from, r.to, r.departure.toISOString(), r.arrival.toISOString()]),
    [
      ['Roslagsbanan 27', 'Stocksund', 'Stockholms östra', '2026-12-07T06:40:00.000Z', '2026-12-07T06:52:00.000Z'],
      ['Tunnelbana 14', 'Tekniska högskolan', 'T-Centralen', '2026-12-07T06:58:00.000Z', '2026-12-07T07:04:00.000Z'],
    ],
  );
});

test('toJourney returns null without legs', () => {
  assert.equal(toJourney({ legs: [] }), null);
});

test('stockholmDateTime formats in Stockholm time', () => {
  // 07:10 UTC in December = 08:10 in Stockholm (CET)
  assert.deepEqual(stockholmDateTime(new Date('2026-12-02T07:10:00Z')), { date: '20261202', time: '0810' });
});

test('fetchTrips sends the arrival date and time in the names SL v2 understands', async () => {
  let url;
  globalThis.fetch = async (u) => {
    url = new URL(u);
    return { ok: true, json: async () => ({ journeys: [] }) };
  };
  await fetchTrips({ id: 'A' }, { id: 'B' }, new Date('2026-12-07T07:05:00Z'), 1);
  assert.equal(url.searchParams.get('itd_date'), '20261207');
  assert.equal(url.searchParams.get('itd_time'), '0805');
  assert.equal(url.searchParams.get('itd_trip_date_time_dep_arr'), 'arr');
  assert.equal(url.searchParams.get('max_changes'), '1');
});

test('toJourney keeps the stop ids of each ride so a leg can be searched alone', () => {
  const j = toJourney({
    legs: [
      {
        origin: { id: '9022001000009182001', type: 'platform', departureTimePlanned: '2026-12-07T06:40:00Z', parent: { id: '9021001000009182000', type: 'stop', disassembledName: 'Stocksund' } },
        destination: { id: '9022001000009220002', arrivalTimePlanned: '2026-12-07T06:52:00Z' },
        transportation: { disassembledName: '27', product: { name: 'Roslagsbanan', class: 4 } },
      },
    ],
  });
  assert.equal(j.legs[0].fromId, '9021001000009182000'); // the stop, not the platform
  assert.equal(j.legs[0].toId, '9022001000009220002'); // no parent stop: own id
});
