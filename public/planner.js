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
  const inTime = journeys.filter((j) => j.arrival <= deadline);
  if (!inTime.length) throw new PlannerError('Hittade ingen resa som hinner fram i tid.');
  const minChange = s.minChangeTime || 0;
  const ok = inTime.filter((j) => changeTimes(j).every((m) => m >= minChange));
  if (!ok.length) {
    throw new PlannerError(`Hittade ingen resa i tid med minst ${minChange} min för varje byte.`);
  }
  const best = ok.reduce((a, b) => (b.departure > a.departure ? b : a));
  return {
    journey: best,
    schoolStart,
    leaveHome: new Date(best.departure.getTime() - s.walkToStop * 60_000),
    arriveSchool: new Date(best.arrival.getTime() + s.walkToSchool * 60_000),
  };
}

/**
 * Find a plan, asking SL for earlier journeys when a minimum change time rules out the ones
 * found so far. SL only returns 3 journeys per request, all arriving close to the deadline.
 * `fetchTrips(arriveBy)` returns journeys arriving no later than `arriveBy`.
 */
export async function planJourney(fetchTrips, schoolStart, s, maxRequests = 5) {
  let arriveBy = mustArriveAtStop(schoolStart, s);
  const journeys = [];
  for (let i = 1; ; i++) {
    const found = await fetchTrips(arriveBy);
    journeys.push(...found);
    try {
      return buildPlan(journeys, schoolStart, s);
    } catch (err) {
      // Only an unmet change time is worth searching earlier for.
      if (!(err instanceof PlannerError) || !s.minChangeTime || !found.length || i >= maxRequests) throw err;
      const earliest = Math.min(...found.map((j) => j.arrival.getTime()));
      arriveBy = new Date(earliest - 60_000);
    }
  }
}

/**
 * Minutes between arriving with one vehicle and departing with the next, one entry per change.
 * Includes any walk between platforms. Changes with unknown times are left out.
 */
export function changeTimes(journey) {
  const rides = journey.legs || [];
  const times = [];
  for (let i = 1; i < rides.length; i++) {
    const arr = rides[i - 1].arrival;
    const dep = rides[i].departure;
    if (arr && dep) times.push(Math.round((dep - arr) / 60_000));
  }
  return times;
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
