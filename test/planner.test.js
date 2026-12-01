import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, mustArriveAtStop, nextSchoolStart, PlannerError } from '../public/planner.js';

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
