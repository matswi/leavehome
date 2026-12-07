// Client for SL Journey-planner v2 (Trafiklab). No API key required.
// Docs: https://www.trafiklab.se/api/our-apis/sl/journey-planner-2/

// Also imported by sensor.js on the server, where there is no window, CORS or localStorage.
const DIRECT_BASE = 'https://journeyplanner.integration.sl.se/v2/';
const IN_BROWSER = typeof window !== 'undefined';
// Same-origin proxy (see server.js) used when the browser blocks direct calls (CORS).
const PROXY_BASE = IN_BROWSER ? new URL('api/', location.href).href : null;

let base = (IN_BROWSER && localStorage.getItem('leavehome.apiBase')) || DIRECT_BASE;

async function getJson(path, params) {
  const tryBase = async (b) => {
    const url = new URL(path, b);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`SL svarade ${res.status}`);
    return res.json();
  };
  try {
    return await tryBase(base);
  } catch (err) {
    // A TypeError from fetch usually means CORS/network. Fall back to the proxy once.
    if (IN_BROWSER && err instanceof TypeError && base === DIRECT_BASE) {
      const json = await tryBase(PROXY_BASE);
      base = PROXY_BASE;
      localStorage.setItem('leavehome.apiBase', base);
      return json;
    }
    throw err;
  }
}

export async function searchStops(query) {
  const q = query.trim();
  if (q.length < 2) return [];
  const data = await getJson('stop-finder', {
    name_sf: q,
    any_obj_filter_sf: '2', // 2 = stops only
    type_sf: 'any',
  });
  return (data.locations || [])
    .filter((l) => l.type === 'stop')
    .map((l) => ({ id: l.id, name: l.disassembledName || l.name }));
}

/**
 * Fetch journeys that arrive at `destination` no later than `arriveBy` (Date),
 * with at most `maxChanges` changes (0-9, SL's default is 9).
 */
export async function fetchTrips(origin, destination, arriveBy, maxChanges = 9) {
  const { date, time } = stockholmDateTime(arriveBy);
  const data = await getJson('trips', {
    type_origin: 'any',
    name_origin: origin.id,
    type_destination: 'any',
    name_destination: destination.id,
    // SL answers 400 to more than 3 (seen with 6 in version 1.3.0).
    calc_number_of_trips: '3',
    language: 'sv',
    max_changes: String(maxChanges),
    // Arrival-time search. Journey-planner v2 only understands the snake_case names;
    // with any other spelling SL silently ignores them and returns trips leaving now.
    itd_date: date,
    itd_time: time,
    itd_trip_date_time_dep_arr: 'arr',
  });
  return (data.journeys || []).map(toJourney).filter(Boolean);
}

/** Convert a raw API journey into { departure, arrival, lines, legs }. */
export function toJourney(raw) {
  const legs = raw.legs || [];
  if (!legs.length) return null;
  const first = legs[0].origin || {};
  const last = legs[legs.length - 1].destination || {};
  // Prefer real-time estimates, fall back to the timetable.
  const dep = first.departureTimeEstimated || first.departureTimePlanned;
  const arr = last.arrivalTimeEstimated || last.arrivalTimePlanned;
  if (!dep || !arr) return null;
  const rides = legs.map(toRide).filter(Boolean);
  return { departure: new Date(dep), arrival: new Date(arr), lines: rides.map((r) => r.line), legs: rides };
}

// EFA product classes 99 and 100 are walking legs (e.g. between platforms at a change).
const WALK_CLASSES = new Set([99, 100]);

/**
 * One vehicle leg: { line, product, from, to, fromId, toId, departure, arrival }, or null for walking legs.
 * fromId/toId are stop ids that can be passed back to fetchTrips to search just this leg.
 */
function toRide(leg) {
  const t = leg.transportation;
  if (!t || WALK_CLASSES.has(t.product?.class)) return null;
  const name = t.disassembledName || t.number || t.name;
  if (!name) return null;
  const o = leg.origin || {};
  const d = leg.destination || {};
  const dep = o.departureTimeEstimated || o.departureTimePlanned;
  const arr = d.arrivalTimeEstimated || d.arrivalTimePlanned;
  return {
    line: t.product?.name ? `${t.product.name} ${name}` : name,
    product: t.product?.name || '',
    from: stopName(o),
    to: stopName(d),
    fromId: stopId(o),
    toId: stopId(d),
    departure: dep ? new Date(dep) : null,
    arrival: arr ? new Date(arr) : null,
  };
}

const stopName = (p) => p.parent?.disassembledName || p.disassembledName || p.name || '';
// Legs start and end at a platform; its parent is the stop. Search by the stop so that any
// platform there is fine.
const stopId = (p) => (p.parent?.type === 'stop' && p.parent.id) || p.id || null;

export function stockholmDateTime(d) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Stockholm',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(d).map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}${parts.month}${parts.day}`, time: `${parts.hour}${parts.minute}` };
}
