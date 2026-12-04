# leavehome

A small web app that tells you **when to leave home** to catch SL (Stockholm public transport) and reach school on time.
The user interface is in Swedish ("Dags att gå"); code and docs are in English.

## How it works

1. School start (e.g. 08:15) minus the time from the stop to school (walking, cycling or by car) minus a safety buffer gives the latest arrival time at the stop near school.
2. The app asks [SL Journey-planner v2](https://www.trafiklab.se/api/our-apis/sl/journey-planner-2/) for journeys arriving no later than that (real-time estimates are used when available).
3. It picks the journey that departs latest but still makes it, and subtracts the time from home to the stop. That is when to leave home.

Settings (home stop, school stop, time to/from the stops, buffer and school start per weekday) are stored in the browser's `localStorage`. No account and no API key are needed.

## Run locally

Requires Node.js 18 or later. No dependencies.

```sh
npm start          # serves http://localhost:8080
npm test           # unit tests for the planning logic
```

`server.js` serves `public/` and proxies `/api/*` to SL, so the browser never has to call SL directly.

## CORS and hosting

The browser first calls SL directly. If that is blocked (CORS), it automatically falls back to the same-origin proxy at `api/` and remembers that choice.

Hosting options:

- **Cloudflare Workers (recommended, free tier):** `npx wrangler deploy`. `worker.js` serves `public/` as static assets and provides the `/api/*` proxy.
- **Any Node host** (Render, Fly.io, a Raspberry Pi at home): run `node server.js`.
- **GitHub Pages:** publish the `public/` folder. This only works if SL allows direct browser calls, since Pages cannot run the proxy.

## Add to the iPhone home screen

Open the page in Safari, tap Share and choose "Add to Home Screen". It opens full screen like an app.

## Project layout

| Path | Purpose |
| --- | --- |
| `public/index.html`, `public/style.css` | UI (Swedish) |
| `public/app.js` | UI logic and settings |
| `public/sl.js` | SL API client (stop search, arrival-time trip search) |
| `public/planner.js` | Pure planning logic (unit tested) |
| `server.js` | Zero-dependency static server and SL proxy |
| `worker.js`, `wrangler.toml` | Cloudflare Worker deployment |
| `test/` | Tests run with `node --test` |
