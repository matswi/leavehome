import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, changeTimes, planJourney, mustArriveAtStop, nextSchoolStart, nextSchoolStartOn, PlannerError } from '../public/planner.js';

const s = { walkToStop: 6, walkToSchool: 4, buffer: 5 };
const at = (hhmm) => new Date(`2026-12-02T${hhmm}:00`);
const journey = (dep, arr) => ({ departure: at(dep), arrival: at(arr), lines: ['Buss 1'] });

test('deadline subtracts walk to school and buffer', () => {
  assert.deepEqual(mustArriveAtStop(at('08:15'), s), at('08:06'));
});

test('picks the latest journey that still arrives in time', () => {
  const plan = buildPlan(
    [journey('07:40', '07:58'), journey('07:48', '08:05'), journey('07:55', '08:10')],
    at('08:15'),
    s,
  );
  assert.deepEqual(plan.journey.departure, at('07:48'));
  assert.deepEqual(plan.leaveHome, at('07:42'));
  assert.deepEqual(plan.arriveSchool, at('08:09'));
});

test('throws when no journey arrives in time', () => {
  assert.throws(() => buildPlan([journey('08:00', '08:10')], at('08:15'), s), PlannerError);
});

test('next school start is today if not passed', () => {
  // 2026-12-02 is a Wednesday (ISO weekday 3)
  const next = nextSchoolStart({ 3: '08:15' }, at('07:00'));
  assert.deepEqual(next, at('08:15'));
});

test('next school start skips to next weekday after start has passed', () => {
  const next = nextSchoolStart({ 3: '08:15', 4: '09:00' }, at('10:00'));
  assert.deepEqual(next, new Date('2026-12-03T09:00:00'));
});

test('next school start skips the weekend', () => {
  // Friday 2026-12-04 after start -> Monday 2026-12-07
  const next = nextSchoolStart({ 1: '08:00', 5: '08:00' }, new Date('2026-12-04T12:00:00'));
  assert.deepEqual(next, new Date('2026-12-07T08:00:00'));
});

const weekdays = { 1: '08:15', 2: '08:15', 3: '09:00', 4: '08:15', 5: '08:15' };

test('chosen weekday later this week gives that date', () => {
  // Wednesday 2026-12-02 07:00 -> Friday 2026-12-04
  assert.deepEqual(nextSchoolStartOn(5, weekdays, at('07:00')), new Date('2026-12-04T08:15:00'));
});

test('chosen weekday that is today and not passed gives today', () => {
  assert.deepEqual(nextSchoolStartOn(3, weekdays, at('07:00')), at('09:00'));
});

test('chosen weekday that is today but passed rolls to next week', () => {
  assert.deepEqual(nextSchoolStartOn(3, weekdays, at('10:00')), new Date('2026-12-09T09:00:00'));
});

test('chosen weekday earlier in the week gives next week', () => {
  assert.deepEqual(nextSchoolStartOn(1, weekdays, at('07:00')), new Date('2026-12-07T08:15:00'));
});

test('chosen weekday without start time gives null', () => {
  assert.equal(nextSchoolStartOn(6, weekdays, at('07:00')), null);
});

const ride = (dep, arr) => ({ departure: at(dep), arrival: at(arr) });
const withChange = (dep1, arr1, dep2, arr2) => ({
  departure: at(dep1),
  arrival: at(arr2),
  lines: ['Buss 1', 'Tunnelbana 17'],
  legs: [ride(dep1, arr1), ride(dep2, arr2)],
});

test('changeTimes lists the minutes for each change', () => {
  assert.deepEqual(changeTimes(withChange('07:40', '07:50', '07:53', '08:00')), [3]);
  assert.deepEqual(changeTimes(journey('07:40', '08:00')), []);
  const unknown = { legs: [{ departure: at('07:40'), arrival: null }, ride('07:53', '08:00')] };
  assert.deepEqual(changeTimes(unknown), []);
});

test('skips journeys with too short changes', () => {
  const tight = withChange('07:48', '07:55', '07:57', '08:05'); // 2 min change
  const roomy = withChange('07:40', '07:47', '07:52', '08:00'); // 5 min change
  const plan = buildPlan([tight, roomy], at('08:15'), { ...s, minChangeTime: 4 });
  assert.equal(plan.journey, roomy);
  // Without the setting the later, tighter journey wins as before.
  assert.equal(buildPlan([tight, roomy], at('08:15'), s).journey, tight);
});

test('says when only the change time rules out every journey', () => {
  const tight = withChange('07:48', '07:55', '07:57', '08:05');
  assert.throws(() => buildPlan([tight], at('08:15'), { ...s, minChangeTime: 4 }), /minst 4 min för varje byte/);
});

const stop = (id) => ({ id, name: id });
const home = stop('Hemma');
const school = stop('Skolan');
const sp = { ...s, homeStop: home, schoolStop: school, maxChanges: 1 };
const leg = (from, to, dep, arr, line) => ({ line, from, to, fromId: from, toId: to, departure: at(dep), arrival: at(arr) });
const trip = (...legs) => ({ departure: legs[0].departure, arrival: legs.at(-1).arrival, lines: legs.map((l) => l.line), legs });

// A fake SL: the full route returns only the tightest journey, leg searches return departures from a timetable.
function fakeSl(timetable, route) {
  const calls = [];
  const fetchTrips = async (origin, destination, arriveBy, maxChanges) => {
    calls.push({ from: origin.id, to: destination.id, arriveBy, maxChanges });
    if (origin.id === 'Hemma' && destination.id === 'Skolan') return route;
    const legs = (timetable[`${origin.id}-${destination.id}`] || [])
      .map(([dep, arr, line]) => leg(origin.id, destination.id, dep, arr, line))
      .filter((l) => l.arrival <= arriveBy)
      .slice(-3); // SL gives at most 3, the latest ones
    return legs.map((l) => trip(l));
  };
  return { fetchTrips, calls };
}

const timetable = {
  // Buss 1 every 10 min, Tunnelbana 17 every 5 min.
  'Hemma-Byte': [['07:20', '07:30', 'Buss 1'], ['07:30', '07:40', 'Buss 1'], ['07:40', '07:50', 'Buss 1'], ['07:50', '08:00', 'Buss 1']],
  'Byte-Skolan': [['07:42', '07:52', 'Tunnelbana 17'], ['07:47', '07:57', 'Tunnelbana 17'], ['07:52', '08:02', 'Tunnelbana 17'], ['07:57', '08:07', 'Tunnelbana 17']],
};
const tightRoute = [trip(leg('Hemma', 'Byte', '07:40', '07:50', 'Buss 1'), leg('Byte', 'Skolan', '07:52', '08:02', 'Tunnelbana 17'))];

test('planJourney searches each leg backwards to get the minimum change time', async () => {
  const { fetchTrips, calls } = fakeSl(timetable, tightRoute);
  const plan = await planJourney(fetchTrips, at('08:15'), { ...sp, minChangeTime: 10 });
  // Must be at Skolan by 08:06: Tunnelbana 07:52–08:02. Bus must arrive by 07:42: Buss 07:30–07:40.
  assert.deepEqual(plan.journey.legs.map((l) => [l.departure, l.line]), [[at('07:30'), 'Buss 1'], [at('07:52'), 'Tunnelbana 17']]);
  assert.deepEqual(changeTimes(plan.journey), [12]);
  assert.deepEqual(plan.leaveHome, at('07:24'));
  assert.deepEqual(plan.arriveSchool, at('08:06'));
  assert.deepEqual(calls, [
    { from: 'Hemma', to: 'Skolan', arriveBy: at('08:06'), maxChanges: 1 },
    { from: 'Byte', to: 'Skolan', arriveBy: at('08:06'), maxChanges: 0 },
    { from: 'Hemma', to: 'Byte', arriveBy: at('07:42'), maxChanges: 0 },
  ]);
});

test('planJourney handles two changes', async () => {
  const route = [trip(
    leg('Hemma', 'A', '07:30', '07:40', 'Buss 1'),
    leg('A', 'B', '07:41', '07:50', 'Pendeltåg 40'),
    leg('B', 'Skolan', '07:51', '08:00', 'Buss 2'),
  )];
  const tt = {
    'Hemma-A': [['07:10', '07:20', 'Buss 1'], ['07:20', '07:30', 'Buss 1'], ['07:30', '07:40', 'Buss 1']],
    'A-B': [['07:26', '07:35', 'Pendeltåg 40'], ['07:41', '07:50', 'Pendeltåg 40']],
    'B-Skolan': [['07:51', '08:00', 'Buss 2']],
  };
  const { fetchTrips } = fakeSl(tt, route);
  const plan = await planJourney(fetchTrips, at('08:15'), { ...sp, minChangeTime: 5 });
  // Buss 2 07:51 → Pendeltåg must arrive by 07:46: 07:26. → Buss 1 must arrive by 07:21: 07:10.
  assert.deepEqual(plan.journey.legs.map((l) => l.departure), [at('07:10'), at('07:26'), at('07:51')]);
  assert.deepEqual(plan.journey.lines, ['Buss 1', 'Pendeltåg 40', 'Buss 2']);
});

test('planJourney asks SL once when there is no minimum change time', async () => {
  const { fetchTrips, calls } = fakeSl(timetable, tightRoute);
  const plan = await planJourney(fetchTrips, at('08:15'), sp);
  assert.deepEqual(plan.journey.departure, at('07:40'));
  assert.equal(calls.length, 1);
});

test('planJourney asks SL once when the journey found already has long enough changes', async () => {
  const { fetchTrips, calls } = fakeSl(timetable, tightRoute);
  const plan = await planJourney(fetchTrips, at('08:15'), { ...sp, minChangeTime: 2 });
  assert.deepEqual(plan.journey.departure, at('07:40'));
  assert.equal(calls.length, 1);
});

test('planJourney says which leg has no departure early enough', async () => {
  const { fetchTrips } = fakeSl({ 'Byte-Skolan': timetable['Byte-Skolan'], 'Hemma-Byte': [['07:40', '07:50', 'Buss 1']] }, tightRoute);
  await assert.rejects(planJourney(fetchTrips, at('08:15'), { ...sp, minChangeTime: 10 }), /Hemma → Byte.*minst 10 min/);
});

test('planJourney reports when nothing arrives in time', async () => {
  const { fetchTrips } = fakeSl({}, [journey('08:00', '08:10')]);
  await assert.rejects(planJourney(fetchTrips, at('08:15'), { ...sp, minChangeTime: 10 }), /hinner fram i tid/);
});
