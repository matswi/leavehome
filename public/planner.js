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
 * Find a plan for `s.homeStop` → `s.schoolStop`.
 * `fetchTrips(origin, destination, arriveBy, maxChanges)` returns journeys arriving no later
 * than `arriveBy`. SL only returns the journey that leaves latest for each arrival, which is
 * usually the one with the tightest change, so a minimum change time is handled by searching
 * each leg on its own, from the last one backwards:
 *  1. a normal search finds the route (lines and change stops),
 *  2. the last leg must arrive by school start − walk − buffer,
 *  3. each earlier leg must arrive by the next leg's departure − minimum change time,
 *  4. leave home = first departure − walk to the stop.
 * Without a minimum change time only the normal search is made.
 */
export async function planJourney(fetchTrips, schoolStart, s) {
  const deadline = mustArriveAtStop(schoolStart, s);
  const journeys = await fetchTrips(s.homeStop, s.schoolStop, deadline, s.maxChanges);
  const minChange = s.minChangeTime || 0;
  if (!minChange) return buildPlan(journeys, schoolStart, s);

  const inTime = journeys.filter((j) => j.arrival <= deadline);
  if (!inTime.length) throw new PlannerError('Hittade ingen resa som hinner fram i tid.');
  // Already roomy enough: no need for more requests.
  const ok = inTime.filter((j) => changeTimes(j).every((m) => m >= minChange));
  if (ok.length) return buildPlan(ok, schoolStart, s);

  // Use the route of the latest journey and search its legs one at a time.
  const route = inTime.reduce((a, b) => (b.departure > a.departure ? b : a));
  const rides = route.legs || [];
  if (rides.length < 2 || rides.some((r) => !r.fromId || !r.toId)) {
    throw new PlannerError(`Hittade ingen resa i tid med minst ${minChange} min för varje byte.`);
  }
  const picked = [];
  let arriveBy = deadline;
  for (let i = rides.length - 1; i >= 0; i--) {
    const r = rides[i];
    const found = await fetchTrips({ id: r.fromId, name: r.from }, { id: r.toId, name: r.to }, arriveBy, 0);
    const direct = found
      .filter((j) => j.legs?.length === 1 && j.legs[0].departure && j.legs[0].arrival <= arriveBy)
      .map((j) => j.legs[0]);
    if (!direct.length) {
      throw new PlannerError(
        `Hittade ingen avgång ${r.from} → ${r.to} som ger minst ${minChange} min för varje byte och hinner fram i tid.`,
      );
    }
    const ride = direct.reduce((a, b) => (b.departure > a.departure ? b : a));
    picked.unshift(ride);
    arriveBy = new Date(ride.departure.getTime() - minChange * 60_000);
  }
  const journey = {
    departure: picked[0].departure,
    arrival: picked.at(-1).arrival,
    lines: picked.map((r) => r.line),
    legs: picked,
  };
  return buildPlan([journey], schoolStart, s);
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
