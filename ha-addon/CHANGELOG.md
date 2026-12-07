# Changelog

## 1.3.3

- Minimum change time now works when SL only offers the tightest change: after a normal search for the route, each leg is searched on its own from the last one backwards, so every leg must arrive at least the minimum change time before the next one departs. With 0 minutes only the normal search is made, as before.

## 1.3.2

- Minimum change time now searches earlier journeys (up to 5 requests to SL) when the latest ones have too short changes, instead of giving up after SL's first 3.

## 1.3.1

- Fix "SL svarade 400": ask SL for 3 journeys again, as before 1.3.0.

## 1.3.0

- New setting in the app: minimum time for each change (minutes, 0 = no limit). Journeys with a shorter change are skipped, and the app shows how many minutes each change gives.
- `sensor.time_to_leave` has a new attribute `change_minutes` with the minutes for each change.

## 1.2.1

- Renamed the entities to `sensor.time_to_leave` ("Leave home") and `binary_sensor.time_to_leave_now` ("Leave home now"). The old `sensor.dags_att_ga` and `binary_sensor.dags_att_ga_nu` stop updating and disappear at the next Home Assistant restart; update dashboards and automations that use them.
- The sensors update as soon as the settings are saved in the app, instead of at the next scheduled update (up to 15 minutes later).
- New attributes on `sensor.dags_att_ga` for cards that should show a clock time: `leave_time`, `leave_day`, `departure_time`, `arrival_time` and `summary`. Card examples in the documentation.

## 1.2.0

- Publishes `sensor.dags_att_ga` (when to leave home for the next school start, with real-time estimates from SL) and `binary_sensor.dags_att_ga_nu` (on a few minutes before it is time to leave).
- New options: `publish_sensors` (on by default) and `lead_minutes` (default 5).

## 1.1.0

- First version as a Home Assistant add-on: opens in the sidebar through ingress and keeps the shared settings in `/data`.
