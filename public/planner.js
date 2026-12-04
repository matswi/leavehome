// Pure planning logic, kept free of DOM and network code so it can be unit tested.

export class PlannerError extends Error {}

/**
 * Latest time we may arrive at the stop near school.
 * @param {Date} schoolStart
 * @param {{walkToSchool:number, buffer:number}} s
 */
export function mustArriveAtStop(schoolStart, s) {
  return new Date(schoolStart.getTime() - (s.walkToSchool + s.buffer) * 60_000);
}

/**
 * Pick the journey that departs latest but still arrives in time,
 * and compute when to leave home.
 */
export function buildPlan(journeys, schoolStart, s) {
  const deadline = mustArriveAtStop(schoolStart, s);
  const ok = journeys.filter((j) => j.arrival <= deadline);
  if (!ok.length) throw new PlannerError('Hittade ingen resa som hinner fram i tid.');
  const best = ok.reduce((a, b) => (b.departure > a.departure ? b : a));
  return {
    journey: best,
    schoolStart,
    leaveHome: new Date(best.departure.getTime() - s.walkToStop * 60_000),
    arriveSchool: new Date(best.arrival.getTime() + s.walkToSchool * 60_000),
  };
}

/**
 * Next school start after `now`: today if not yet passed, otherwise the next weekday with a start time.
 * `startTimes` maps ISO weekday (1 = Monday … 7 = Sunday) to "HH:MM".
 * Times are interpreted in the device's local time zone (expected to be Stockholm).
 */
export function nextSchoolStart(startTimes, now = new Date()) {
  for (let offset = 0; offset < 8; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const start = startOn(day, startTimes);
    if (start && start > now) return start;
  }
  return null;
}

/**
 * Next school start on a given ISO weekday (1 = Monday … 7 = Sunday):
 * today if that is the weekday and school has not started yet, otherwise the coming one.
 * Returns null if the weekday has no start time.
 */
export function nextSchoolStartOn(isoWeekday, startTimes, now = new Date()) {
  if (!startTimes[isoWeekday]) return null;
  for (let offset = 0; offset < 8; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    if (isoWeekdayOf(day) !== isoWeekday) continue;
    const start = startOn(day, startTimes);
    if (start > now) return start;
  }
  return null;
}

export const isoWeekdayOf = (d) => ((d.getDay() + 6) % 7) + 1;

function startOn(day, startTimes) {
  const hhmm = startTimes[isoWeekdayOf(day)];
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  const start = new Date(day);
  start.setHours(h, m, 0, 0);
  return start;
}
