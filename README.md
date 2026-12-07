# leavehome

A small web app that tells you **when to leave home** to catch SL (Stockholm public transport) and reach school on time.
The user interface is in Swedish ("Dags att gå"); code and docs are in English.

## How it works

1. School start (e.g. 08:15) minus the time from the stop to school (walking, cycling or by car) minus a safety buffer gives the latest arrival time at the stop near school.
2. The app asks [SL Journey-planner v2](https://www.trafiklab.se/api/our-apis/sl/journey-planner-2/) for journeys arriving no later than that (real-time estimates are used when available).
3. It skips journeys where a change is shorter than the minimum change time, picks the one that departs latest but still makes it, and subtracts the time from home to the stop. That is when to leave home.

Settings (home stop, school stop, time to/from the stops, buffer, max changes, minimum time for each change and school start per weekday) are shared: `server.js` stores them in `settings.json` (or the path in `SETTINGS_FILE`), so everyone using the same server sees the same settings. There is no login, so anyone who can reach the server can change them; fine on a home network, but don't expose `server.js` to the internet as is. Each browser also keeps a copy in `localStorage`, used if the server can't be reached. No account and no API key are needed.

## Run locally

Requires Node.js 18 or later. No dependencies.

```sh
npm start          # serves http://localhost:8080
npm test           # unit tests for the planning logic
```

`server.js` serves `public/`, proxies `/api/*` to SL so the browser never has to call SL directly, and stores the shared settings at `/settings`.

## CORS

The browser first calls SL directly. If that is blocked (CORS), it automatically falls back to the same-origin proxy at `api/` and remembers that choice.

## Home Assistant add-on

This repository is also a Home Assistant add-on repository (`repository.yaml` plus the add-on in `ha-addon/`). The add-on opens in the Home Assistant sidebar through ingress, so everyone logs in with their own Home Assistant account. It runs on amd64 (e.g. a NUC) and aarch64 (e.g. a Raspberry Pi 4/5).

Install:

1. In Home Assistant, go to **Settings > Apps > Install app**, open the menu in the top right and choose **Repositories**.
2. Add `https://github.com/matswi/leavehome` (or use [this link](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fmatswi%2Fleavehome)).
3. Install **Resa hemifrån**, turn on **Show in sidebar** and **Start on boot**, and start it.

How it works:

- The Home Assistant build context is only `ha-addon/`, so `ha-addon/Dockerfile` downloads the source of the GitHub tag that matches `version` in `ha-addon/config.yaml` (version `1.1.0` builds tag `v1.1.0`). Home Assistant builds the image on the device.
- Settings are stored in `/data/settings.json`, which survives restarts and updates and is included in Home Assistant backups.
- `server.js` reads `/data/options.json`. When it exists, only the ingress proxy (`172.30.32.2`) may connect, unless the add-on option `allow_direct_access` is on. Outside Home Assistant nothing changes.
- With `homeassistant_api` access, `sensor.js` publishes `sensor.time_to_leave` (when to leave home, a timestamp) and `binary_sensor.time_to_leave_now` (on `lead_minutes` before that) through the Supervisor's REST API proxy, using the same planning code as the app. It updates every minute in the three hours before school starts and every 15 minutes otherwise. See `ha-addon/DOCS.md` for an example automation.
- The frontend only uses relative URLs, which is what makes it work under the ingress path (`/api/hassio_ingress/<token>/`).

Releasing a new version:

1. Merge the change to `main`.
2. Create a release or tag `vX.Y.Z` on that commit.
3. Bump `version` in `ha-addon/config.yaml` to `X.Y.Z` and add a line to `ha-addon/CHANGELOG.md`. Home Assistant then offers the update.

The tag has to exist before Home Assistant sees the new `version`, or the build fails. To try a branch on a test instance before merging, tag a commit on the branch (e.g. `v1.1.0-rc1`), set that version in `config.yaml` on the branch, and add the repository as `https://github.com/matswi/leavehome#<branch>`.

## Add to the iPhone home screen

Open the page in Safari, tap Share and choose "Add to Home Screen". It opens full screen like an app.

## Project layout

| Path | Purpose |
| --- | --- |
| `public/index.html`, `public/style.css` | UI (Swedish) |
| `public/app.js` | UI logic and settings |
| `public/sl.js` | SL API client (stop search, arrival-time trip search) |
| `public/planner.js` | Pure planning logic (unit tested) |
| `server.js` | Zero-dependency static server, SL proxy and shared settings |
| `sensor.js` | Publishes the Home Assistant sensors (add-on only) |
| `repository.yaml`, `ha-addon/` | Home Assistant add-on repository and add-on |
| `test/` | Tests run with `node --test` |
