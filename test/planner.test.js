import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, changeTimes, mustArriveAtStop, nextSchoolStart, nextSchoolStartOn, PlannerError } from '../public/planner.js';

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
