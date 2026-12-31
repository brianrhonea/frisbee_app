# Release status, 2026-12-28

Branch `feature/jan-4-release`, pushed (see `git log` for the head). Nothing is deployed. Payments stay off.

## Merged since 2026-12-27

| Change | Branch |
|---|---|
| Docs cleanup (11 finished plans and reports removed) | — |
| Legal pages 18+, Crashlytics named; prod Android build uses `secrets.prod.local.json` | — |
| Account gate per environment: prod enforces 18+, verified email and Terms; API refuses to start on prod in report mode; prod deploy needs App Check on | `fix/p0-account-gate-enforce` |
| Prod deploy checks the rendered `service.yaml`, so rollbacks and old refs can't turn the gate or App Check off | `fix/sec-review-followups` |
| Team and calendar invites refuse blocked pairs, muted or suspended senders and non-adults (API and rules); invite rewrites don't re-push; notifications skip blocked pairs | `fix/p2-invite-blocks`, `fix/sec-review-followups` |
| Image uploads: 26 MP / 10,000 px cap, one decode at a time with a bounded queue, owned upload claim (`uploads/{id}.decodeClaim`, approved), timeouts, retryable server errors, HEIC gated by a valid header; greyscale/16-bit/CMYK accepted | `fix/p1-image-decode-limits`, `fix/image-review-p1` |
| iCal per-IP limit; limiter contention answers 429; report queue limited to readable rooms; revoked staff tokens refused on staff and money routes; group DMs respect blocks; meeting delete doesn't reveal existence; `messagePolicy` values restricted | `fix/sec-p2-hardening` |
| App: 48 dp targets, no text under 12 sp, 200% text checks (3 overflows fixed), 18 goldens updated | `fix/ui-p1-app-targets-text` |
| Web: signed-in Playwright harness fixed; axe on 12 more screens; no text under 12 px; `window.alert` replaced by an in-page notice | `fix/web-e2e-harness-axe-text` |
| QA API tests: 401 sweep, stranger sweep, 429 for every write limit, payments off at launch | — |

Not merged: `test/load-k6` (k6 scripts; needs the dev API address to run).

## Test results on the release branch (this Windows machine, emulators and fakes only)

| Suite | Result |
|---|---|
| API typecheck + unit | 2,314 tests; 1 flaky pre-existing test (`team_reactions.test.ts` cursor "not contain u1", random ciphertext), passed 3 of 3 on rerun |
| Firebase rules | 739 passed |
| Functions | 494 passed, typecheck clean |
| Shared | 1,480 passed |
| Web typecheck + vitest | 1,876 passed |
| Web Playwright | 458 non-world passed; world-1440 237, world-375 241 passed (on the web branch) |
| Flutter | analyze: 2 pre-existing infos (`chat.dart:949,953`); test 4,098 passed, 92 skipped (opt-in capture) |

Not run: API emulator suite after the last merges, Flutter integration test on a device, physical devices, load test.

## Owner decisions still open

1. Staff two-factor sign-in and a staff audit log (the log needs a new collection): for the release or after?
2. Browse callable in Cloud Functions keys visitors by the first `X-Forwarded-For` hop (spoofable): approve changing how it keys visitors?
3. 48 MP photo modes are refused: resize on the app and the website before upload (parity task)?
4. The API image has no ffmpeg, so HEVC HEIC that the client didn't convert is refused (as before): check a gallery HEIC and an iPhone Safari upload on dev.
5. Review the 18 updated app goldens under `apps/mobile/test/ui/goldens/` (event, profile header, profile, schedule week).

## Owner actions

- Legal pages: "[7] years" retention, 3 terms placeholders, remove the Draft banners; the legacy copies in `firebase/hosting/` still say 13+.
- `CLAUDE.md` §16: prod builds use `secrets.prod.local.json`.
- Prod: Firebase apps for `app.hylite` (send the app IDs for `firebase_options.dart`), App Check registration then `API_ENFORCE_APP_CHECK_PROD=true`, `PERSONAL_DETAILS_KMS_KEY`, GCP setup in `apps/api/DEPLOY.md`, prod DB clean-up.
- Deploy to dev when ready: Firestore rules (invites, `messagePolicy`), functions (notifications group), API. Then the claims backfill and `API_ACCOUNT_GATE_MODE_DEV=enforce`.
- An Android phone for Play Console verification and device checks.
- The dev API address for the load test.
