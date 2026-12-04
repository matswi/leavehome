import { searchStops, fetchTrips } from './sl.js';
import { buildPlan, mustArriveAtStop, nextSchoolStart, nextSchoolStartOn, isoWeekdayOf } from './planner.js';

const STORAGE_KEY = 'leavehome.settings';
const DEFAULTS = {
  homeStop: null,
  schoolStop: null,
  walkToStop: 5,
  walkToSchool: 5,
  buffer: 5,
  maxChanges: 1,
  startTimes: { 1: '08:15', 2: '08:15', 3: '08:15', 4: '08:15', 5: '08:15' },
};

let settings = loadSettings();
const $ = (sel) => document.querySelector(sel);

function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY)) };
  } catch {
    return { ...DEFAULTS };
  }
}
function saveSettings() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

const fmtTime = (d) =>
  d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' });

const fmtDay = (d) =>
  d.toLocaleDateString('sv-SE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Stockholm' });

// Selected ISO weekday (1 = Monday … 5 = Friday). The date is always the next occurrence of that day.
let selectedDay = null;

function countdown(target) {
  const min = Math.floor((target - Date.now()) / 60_000);
  if (min < 0) return 'Tiden har redan passerat';
  if (min < 60) return `om ${min} min`;
  if (min >= 1440) return `om ${Math.floor(min / 1440)} d ${Math.floor((min % 1440) / 60)} h`;
  return `om ${Math.floor(min / 60)} h ${min % 60} min`;
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const productIcon = (product) => {
  const p = product.toLowerCase();
  if (p.includes('tunnelbana')) return '🚇';
  if (p.includes('buss')) return '🚌';
  if (p.includes('spårväg') || p.includes('lokalbana')) return '🚊';
  if (p.includes('båt') || p.includes('färja')) return '⛴️';
  return '🚆';
};

/** One line per vehicle, so every change shows its own departure time. */
function rideSteps(journey, schoolStopName) {
  const rides = journey.legs || [];
  if (!rides.length) {
    return `<li>🚆 ${fmtTime(journey.departure)} avgår resan</li>
      <li>📍 ${fmtTime(journey.arrival)} framme vid ${escapeHtml(schoolStopName)}</li>`;
  }
  return rides
    .map((r, i) => {
      const dep = r.departure ? fmtTime(r.departure) : '';
      const arr = r.arrival ? `<br><span class="muted">framme ${fmtTime(r.arrival)} ${escapeHtml(r.to)}</span>` : '';
      const verb = i === 0 ? 'avgår' : 'byte till';
      return `<li>${productIcon(r.product)} ${dep} ${verb} ${escapeHtml(r.line)} från ${escapeHtml(r.from)}${arr}</li>`;
    })
    .join('');
}

// ---------- Main view ----------

let requestId = 0;

async function refresh() {
  const result = $('#result');
  if (!settings.homeStop || !settings.schoolStop) {
    result.innerHTML = '<p class="muted">Börja med att välja hållplatser under ⚙︎ Inställningar.</p>';
    return;
  }
  // Recompute on every refresh so a day that has passed rolls over to next week.
  const schoolStart = selectedDay && nextSchoolStartOn(selectedDay, settings.startTimes);
  $('#school-start').textContent = schoolStart
    ? `Skolan börjar ${fmtDay(schoolStart)} kl ${fmtTime(schoolStart)}`
    : 'Ingen skolstart inställd för den dagen.';
  if (!schoolStart) {
    result.innerHTML = '<p class="muted">Välj en dag med skolstart, eller ställ in tider under ⚙︎ Inställningar.</p>';
    return;
  }

  const id = ++requestId;
  result.innerHTML = '<p class="muted">Hämtar avgångar från SL …</p>';
  try {
    const journeys = await fetchTrips(settings.homeStop, settings.schoolStop, mustArriveAtStop(schoolStart, settings), settings.maxChanges);
    const plan = buildPlan(journeys, schoolStart, settings);
    if (id !== requestId) return; // a newer request has started
    result.innerHTML = `
      <p class="leave-label">Gå hemifrån senast</p>
      <p class="leave-time">${fmtTime(plan.leaveHome)}</p>
      <p class="countdown">${countdown(plan.leaveHome)}</p>
      <ul class="steps">
        <li>🚶 ${settings.walkToStop} min promenad till ${escapeHtml(settings.homeStop.name)}</li>
        ${rideSteps(plan.journey, settings.schoolStop.name)}
        <li>🏫 ${fmtTime(plan.arriveSchool)} framme vid skolan (start ${fmtTime(plan.schoolStart)})</li>
      </ul>`;
  } catch (err) {
    if (id !== requestId) return;
    console.error(err);
    const msg = err instanceof TypeError ? 'Kunde inte nå SL. Kontrollera nätverket.' : err.message;
    result.innerHTML = `<p class="error">${escapeHtml(msg)}</p>`;
  }
}

// ---------- Settings dialog ----------

function fillSettingsForm() {
  const form = $('#settings-form');
  form.walkToStop.value = settings.walkToStop;
  form.walkToSchool.value = settings.walkToSchool;
  form.buffer.value = settings.buffer;
  form.maxChanges.value = String(settings.maxChanges);
  for (let d = 1; d <= 5; d++) form[`start${d}`].value = settings.startTimes[d] || '';
  document.querySelectorAll('.stop-picker').forEach(renderChosen);
}

function renderChosen(picker) {
  const stop = settings[picker.dataset.key];
  picker.querySelector('.chosen').textContent = stop ? `Vald: ${stop.name}` : 'Ingen vald';
}

function setupStopPicker(picker) {
  const input = picker.querySelector('input');
  const list = picker.querySelector('.suggestions');
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    // Debounce so we don't call SL for every keystroke.
    timer = setTimeout(async () => {
      try {
        const stops = await searchStops(input.value);
        list.replaceChildren(
          ...stops.slice(0, 8).map((stop) => {
            const li = document.createElement('li');
            li.textContent = stop.name;
            li.addEventListener('click', () => {
              settings[picker.dataset.key] = stop;
              input.value = '';
              list.replaceChildren();
              saveSettings();
              renderChosen(picker);
            });
            return li;
          }),
        );
      } catch (err) {
        console.error(err);
        list.innerHTML = '<li class="error">Kunde inte söka hållplatser</li>';
      }
    }, 350);
  });
}

$('#settings-form').addEventListener('submit', () => {
  const form = $('#settings-form');
  const num = (v, fallback) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : fallback);
  settings.walkToStop = num(form.walkToStop.value, DEFAULTS.walkToStop);
  settings.walkToSchool = num(form.walkToSchool.value, DEFAULTS.walkToSchool);
  settings.buffer = num(form.buffer.value, DEFAULTS.buffer);
  settings.maxChanges = num(form.maxChanges.value, DEFAULTS.maxChanges);
  settings.startTimes = {};
  for (let d = 1; d <= 5; d++) {
    const v = form[`start${d}`].value;
    if (v) settings.startTimes[d] = v;
  }
  saveSettings();
  renderDayButtons();
  refresh();
});

$('#open-settings').addEventListener('click', () => {
  fillSettingsForm();
  $('#settings').showModal();
});

// ---------- Start ----------

function renderDayButtons() {
  if (!selectedDay || !settings.startTimes[selectedDay]) {
    const next = nextSchoolStart(settings.startTimes);
    selectedDay = next ? isoWeekdayOf(next) : null;
  }
  document.querySelectorAll('.day-buttons button').forEach((btn) => {
    const day = Number(btn.dataset.day);
    btn.disabled = !settings.startTimes[day];
    btn.setAttribute('aria-pressed', String(day === selectedDay));
  });
}

document.querySelectorAll('.day-buttons button').forEach((btn) =>
  btn.addEventListener('click', () => {
    selectedDay = Number(btn.dataset.day);
    renderDayButtons();
    refresh();
  }),
);

document.querySelectorAll('.stop-picker').forEach(setupStopPicker);
$('#refresh').addEventListener('click', refresh);
renderDayButtons();
refresh();
if (!settings.homeStop || !settings.schoolStop) {
  fillSettingsForm();
  $('#settings').showModal();
}
