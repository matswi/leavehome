// Publishes "time to leave home" to Home Assistant as two entities, using the same planning
// logic as the app:
//   sensor.time_to_leave          timestamp: when to leave home for the next school start
//   binary_sensor.time_to_leave_now on from `leadMinutes` before that time until it has passed
// Used by server.js when it runs as a Home Assistant add-on with homeassistant_api access.
// Entities set through the REST API have no unique_id, so they can't be renamed in the UI and
// disappear when Home Assistant restarts until the next update (at most a few minutes).

import { readFile } from 'node:fs/promises';
import { fetchTrips as slFetchTrips } from './public/sl.js';
import { buildPlan, changeTimes, mustArriveAtStop, nextSchoolStart } from './public/planner.js';

export const SENSOR_ID = 'sensor.time_to_leave';
export const BINARY_SENSOR_ID = 'binary_sensor.time_to_leave_now';

const MINUTE = 60_000;
// Poll SL every minute in the hours before school starts, otherwise rarely.
const ACTIVE_WINDOW = 3 * 60 * MINUTE;
const ACTIVE_INTERVAL = MINUTE;
const IDLE_INTERVAL = 15 * MINUTE;
const ERROR_INTERVAL = 5 * MINUTE;

const DEFAULTS = { walkToStop: 5, walkToSchool: 5, buffer: 5, maxChanges: 1, minChangeTime: 0, startTimes: {} };

const iso = (d) => (d ? d.toISOString() : null);
// "07:40" and "måndag" in Stockholm time, for cards that show a clock time instead of "in 13 hours".
const hhmm = (d) =>
  d ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' }).format(d) : null;
const weekday = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'long' }).format(d);

/**
 * The two entity states for a plan (or for no plan, with `reason`).
 * Pure, so it can be unit tested.
 */
export function sensorStates({ plan = null, schoolStart = null, reason = null, now, leadMinutes }) {
  const base = { friendly_name: 'Leave home', icon: 'mdi:walk' };
  if (!plan) {
    return {
      [SENSOR_ID]: {
        state: 'unknown',
        attributes: { ...base, device_class: 'timestamp', school_start: iso(schoolStart), reason },
      },
      [BINARY_SENSOR_ID]: {
        state: 'off',
        attributes: { friendly_name: 'Leave home now', icon: 'mdi:walk' },
      },
    };
  }
  const { journey, leaveHome } = plan;
  const minutesLeft = Math.round((leaveHome - now) / MINUTE);
  const soon = leaveHome - now <= leadMinutes * MINUTE && leaveHome > now;
  return {
    [SENSOR_ID]: {
      state: iso(leaveHome),
      attributes: {
        ...base,
        device_class: 'timestamp',
        minutes_left: minutesLeft,
        leave_time: hhmm(leaveHome),
        leave_day: weekday(leaveHome),
        departure_time: hhmm(journey.departure),
        arrival_time: hhmm(plan.arriveSchool),
        summary: `${weekday(leaveHome)} ${hhmm(leaveHome)}, ${journey.lines.join(', ')} ${hhmm(journey.departure)}`,
        departure: iso(journey.departure),
        arrival_at_stop: iso(journey.arrival),
        arrival_at_school: iso(plan.arriveSchool),
        school_start: iso(plan.schoolStart),
        lines: journey.lines,
        changes: Math.max(0, journey.legs.length - 1),
        change_minutes: changeTimes(journey),
        first_stop: journey.legs[0]?.from || null,
      },
    },
    [BINARY_SENSOR_ID]: {
      state: soon ? 'on' : 'off',
      attributes: {
        friendly_name: 'Leave home now',
        icon: soon ? 'mdi:run-fast' : 'mdi:walk',
        minutes_left: minutesLeft,
        leave_at: iso(leaveHome),
      },
    },
  };
}

/** Milliseconds until the next update. */
export function nextDelay(schoolStart, now, failed = false) {
  if (failed) return ERROR_INTERVAL;
  if (schoolStart && schoolStart - now <= ACTIVE_WINDOW) return ACTIVE_INTERVAL;
  return IDLE_INTERVAL;
}

/**
 * Starts publishing. Returns { tick, stop }; tick() runs one update and resolves to the
 * delay before the next one. Dependencies can be replaced in tests.
 */
export function startSensors({
  settingsFile,
  token,
  apiBase = 'http://supervisor/core/api',
  leadMinutes = 5,
  fetchTrips = slFetchTrips,
  now = () => new Date(),
  schedule = true,
  log = console,
}) {
  let timer = null;
  let lastProblem = null;

  async function readSettings() {
    try {
      return { ...DEFAULTS, ...JSON.parse(await readFile(settingsFile, 'utf8')) };
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }

  async function publish(states) {
    for (const [entityId, body] of Object.entries(states)) {
      const res = await fetch(`${apiBase}/states/${entityId}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`Home Assistant answered ${res.status} for ${entityId}`);
    }
  }

  // Log a problem once, not on every update.
  function problem(text) {
    if (text !== lastProblem) log.error(`Sensor: ${text}`);
    lastProblem = text;
  }

  async function tick() {
    const t = now();
    let schoolStart = null;
    let states;
    let failed = false;
    try {
      const s = await readSettings();
      if (!s?.homeStop || !s?.schoolStop) {
        states = sensorStates({ reason: 'Hållplatser är inte inställda i appen', now: t, leadMinutes });
      } else {
        schoolStart = nextSchoolStart(s.startTimes, t);
        if (!schoolStart) {
          states = sensorStates({ reason: 'Ingen skolstart är inställd', now: t, leadMinutes });
        } else {
          try {
            const journeys = await fetchTrips(s.homeStop, s.schoolStop, mustArriveAtStop(schoolStart, s), s.maxChanges);
            const plan = buildPlan(journeys, schoolStart, s);
            states = sensorStates({ plan, now: t, leadMinutes });
          } catch (err) {
            failed = true;
            // fetch() throws a TypeError when SL can't be reached at all.
            const reason = err instanceof TypeError ? `Kunde inte nå SL (${err.message})` : err.message;
            states = sensorStates({ schoolStart, reason, now: t, leadMinutes });
          }
        }
      }
      await publish(states);
      if (failed) problem(states[SENSOR_ID].attributes.reason);
      else lastProblem = null;
    } catch (err) {
      failed = true;
      problem(err.message);
    }
    return nextDelay(schoolStart, t, failed);
  }

  let running = null;
  let again = false;
  let stopped = false;

  // Runs one update and schedules the next. A call while an update runs queues one more.
  async function loop() {
    if (running) {
      again = true;
      return running;
    }
    clearTimeout(timer);
    running = (async () => {
      let delay;
      do {
        again = false;
        delay = await tick();
      } while (again);
      if (schedule && !stopped) timer = setTimeout(loop, delay);
    })();
    try {
      await running;
    } finally {
      running = null;
    }
  }

  if (schedule) loop();
  return {
    tick,
    // Update now instead of waiting, e.g. right after the settings were saved.
    refresh: loop,
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
