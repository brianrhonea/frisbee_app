# Hylite load tests (k6)

Short, mostly-read load tests for the **dev** API. Dev only: the scripts
refuse a `BASE_URL` containing `api.stall10.app`, `stall10.app` or the prod
project, and need `I_CONFIRM_THIS_IS_DEV=yes`. Beta testers share dev, so
keep runs short and stop on failure (the ramp and spike abort by themselves).

## Install k6

`winget install k6 --source winget` (Windows), then `k6 version`. No npm
dependency is added to the repo.

## Run

```
cd tools/load
export BASE_URL=https://<dev api>.run.app          # dev API only
export I_CONFIRM_THIS_IS_DEV=yes
k6 run smoke.js       # 1-5 VUs, 1 min: does every scenario work?
k6 run ramp.js        # 10 -> 25 -> 50 -> 100 -> 200 VUs, ~2 min per step (~10 min)
k6 run spike.js       # 0 -> 150 VUs in 30 s, held 1 min (only if ramp was healthy at 100)
```

Save output with `k6 run ramp.js 2>&1 | tee results/ramp.txt` or
`--summary-export results/ramp.json`.

Without auth only the public scenarios run. For member scenarios and the
write scenario, set the **dev** Firebase project's public web API key
(`FIREBASE_API_KEY`, the same value as the website's
`NEXT_PUBLIC_FIREBASE_API_KEY` for dev) and either:

- `LOADTEST_EMAIL` and `LOADTEST_PASSWORD`: an existing dev test account, or
- `SIGNUP=1` (and optional `LOAD_USERS`, default 5): creates
  `loadtest+<run>-N@example.com` accounts through Firebase's public sign-up.
  Delete them afterwards in the dev Auth console.

`WRITES=0` turns the write scenario off.

## Targets (where the numbers come from)

- Cloud Run (`apps/api/deploy/service.yaml`): concurrency 80 per instance,
  min 1, max `API_MAX_INSTANCES_DEV` (default 3; prod 10).
- Rate limits (`apps/api/src/limits/`): public reads 120 per minute per IP
  (shared in Firestore `limits/`, then a 10-minute mute); member reads
  30-120 per minute per user per bucket; writes 120 per minute per user,
  tighter per route. The test never bypasses them. From one IP, **429s start
  after about 120 public requests a minute**; that is a finding, not a bug.
  Member traffic is limited per uid, so use more accounts (`LOAD_USERS`) to
  spread it.

## Scenarios

health; public feed, events, rankings; team list and page; tournament list
and page (carries live scores); member home, search, calendars, calendar
events and member feed (need tokens). One writer (VU 1) toggles an RSVP on
an event in a synthetic community the run creates for itself; nothing
touches real users' data.

## Thresholds

- smoke: failures under 5%, p95 under 2 s, no failed checks.
- ramp and spike: failures (excluding 429) under 10% and p95 of non-429
  responses under 3 s, evaluated after 60 s, with `abortOnFail`.

## Reading results

429 responses are expected and counted separately (`limited_429`,
`limited_429_count`) and left out of `http_req_failed` and `ok_duration`.
Judge the API by `ok_duration` percentiles and `http_req_failed`; judge the
limiter by when `limited_429` climbs. Per-scenario breakdown is in the
`name` tag (use `--out json=...`). Degradation point: the first step whose
p95 doubles, or where failures appear. Cloud Run logs and Firestore usage
show the server side.
