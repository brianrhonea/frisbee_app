# Production checklist: public release January 18, 2027

Written 2026-12-27. The production Google Cloud facts below come from read-only `gcloud` and
`firebase` listings of `frisbee-app-brianrhonea` (prod), compared with
`frisbee-app-brianrhonea-dev` (dev), on the same day. No production data was read.

Key: **[Owner]** only the owner can do it (accounts, secret files, approvals, deploys).
**[Eng]** engineering can do it in the repo, then it waits for owner approval to push or deploy.

## What prod already has

- The Firebase project, Firestore (nam5), Auth, Storage.
- Old function groups from November: account (1 of 4 functions), discord, follows (5 of 11),
  meetings, notifications (12 of 30).
- Secrets: LiveKit (3) and `WEB_API_KEY`.
- APIs enabled: Run, Artifact Registry, Cloud Build, Scheduler, Secret Manager.
- Firebase apps: the old `frisbee_app` iOS, Android and web apps only.

## 0. Urgent (this week)

- [ ] **[Owner]** Google Play closed test: new personal accounts need 12 testers opted in for
  14 days before production access. For Jan 18 it must start by about Dec 28 to Jan 2.
  Needs the Play app record for `app.hylite` and a signed prod build.
- [ ] **[Owner]** Book the lawyer review of privacy, terms, guidelines and delete-account.

## 1. Owner decisions

- [ ] `ACCOUNT_GATE_MODE=enforce` (today `report`: accounts that skip age, terms or email are only logged).
- [ ] 13–17 refused sign-ups: delete after a period, or keep until the user deletes the account (bracketed in `privacy.html`).
- [ ] Paid-registration UI: hide it at launch? Payments are off in prod (`API_PAYMENTS_PROD` off).
- [ ] Store name: Hylite or Stall 10 (domain is still `stall10.app`).
- [ ] Launch version: `1.0.0`?

## 2. Code still needed before prod [Eng]

- [ ] Under-13 purge fix (security M1): `purgeUnderThirteen` skips accounts whose sign-in is still enabled. It must disable and then delete them. Functions `account` group.
- [ ] Set `ACCOUNT_GATE_MODE` in `apps/api/deploy/service.yaml` once decided.
- [ ] Hide paid UI on app and website, if decided.
- [ ] Version bump to the launch version (app, web, API changelogs).
- [ ] Optional lows: website save corner cases (L1, L2), `API_BASE_URL` build check (L4).
- [ ] Scan dev and prod plays for strokes with no colour (would be dropped by the new repair).

## 3. Production Google Cloud / Firebase [Owner runs, Eng can script]

Follow `apps/api/DEPLOY.md` "One-time setup", now for prod.

- [ ] Enable APIs: Cloud KMS, Cloud Vision, Firebase App Check, Cloud Monitoring.
- [ ] Artifact Registry repository for the API image.
- [ ] KMS: key ring `stall10` in `us`, key `personal-details` (the API refuses birth dates without it).
- [ ] Service accounts: `api-runtime` (with its roles) and `api-deployer` with the GitHub WIF provider limited to the `prod` environment. `payments-scheduler` only when payments go live.
- [ ] Secret `web-server-key` (a new prod value; the same value goes in Vercel Production `WEB_SERVER_KEY`).
- [ ] Cloud Run service `api` (minScale 1, maxScale 10, `CORS_ORIGINS=https://stall10.app`, App Check enforced).
- [ ] Storage CORS: `gcloud storage buckets update gs://frisbee-app-brianrhonea.firebasestorage.app --cors-file=apps/api/deploy/storage-cors.prod.json`.
- [ ] Firestore and Storage rules: prod runs the Nov 4 rules. Deploy the current reviewed rules.
- [ ] Firestore indexes: prod has 5 of the 40 in `firebase/firestore.indexes.json`. Deploy them and wait for them to build.
- [ ] Function groups (by name, one at a time): `api`, `account`, `browse`, `communities`, `deviceOwnership`, `follows`, `meetings`, `notifications`, `rankings`, `scorePosts`, `tournaments`, `discord`. `api-photoCheck` runs in us-east1 and may need a retry on first deploy.
- [ ] Clean up the old prod data (owner's plan) before launch, including old `.heic` post photos.
- [ ] Backups: turn on point-in-time recovery and delete protection, and add a daily backup schedule (none on either project today).
- [ ] Alerts: run `firebase/scripts/monitoring/setup-alerts.sh` against prod, and set a billing budget alert.
- [ ] Auth: providers (email, Google, Apple) set up for prod, `stall10.app` in authorized domains, email templates and sender, APNs key uploaded for push.
- [ ] App Check: App Attest / DeviceCheck for iOS, Play Integrity for Android, reCAPTCHA for the website.
- [ ] LiveKit: confirm the prod secrets point at a prod LiveKit project, not dev.
- [ ] Staff: mark your staff account in prod with `firebase/scripts/set-staff.mjs`.

## 4. Website (Vercel Production) [Owner]

- [ ] Production branch is `main`; domain `stall10.app` attached with HTTPS.
- [ ] Production env vars: prod Firebase web config, `NEXT_PUBLIC_API_BASE_URL` (the prod API https URL), `NEXT_PUBLIC_SITE_URL=https://stall10.app`, `WEB_SERVER_KEY`. Never set `ALLOW_LOCAL_API`.
- [ ] Preview env vars: both `NEXT_PUBLIC_*` addresses must also be https (since web 0.99.8 the build fails otherwise). Check before the next push.
- [ ] `/.well-known` files list `app.hylite` (Universal Links and App Links), with the prod Team ID and the Play signing SHA-256.
- [ ] Old `firebase/hosting` legal pages (13+ text): take that Hosting site down or redeploy it, if it is still live.

## 5. iOS app [Owner]

- [ ] Register the iOS app `app.hylite` in the prod Firebase project; place its `GoogleService-Info.plist` for the prod flavor.
- [ ] `secrets.prod.local.json` on the Mac mini with the prod API URL and prod settings.
- [ ] App Store Connect app record for `app.hylite`.
- [ ] Info.plist: `ITSAppUsesNonExemptEncryption = NO`; clear camera, photo, microphone and location texts.
- [ ] Prod build with `scripts/ios/release-ios.sh prod` from `main` (the script refuses until `HYLITE_PROD_READY=1` is set); check the Xcode privacy report in the archive.
- [ ] TestFlight install of the prod build on your iPhone, with a pass of the core flows.
- [ ] Listing: text, screenshots, App Privacy answers, age rating, review notes, a demo account on prod (`docs/store/submission.md`).

## 6. Android app [Owner]

- [ ] Register the Android app `app.hylite` in prod Firebase; place `google-services.json` for the prod flavor.
- [ ] Upload key and Play App Signing (`docs/specifications/android-release-runbook.md`).
- [ ] Play app record, closed test (see section 0), Data safety, content rating, target audience 18+.

## 7. Legal [Owner]

- [ ] Fill the placeholders (mailing address, the 13–17 retention line).
- [ ] Lawyer review, then remove the draft banner.
- [ ] Confirm `support@stall10.app` receives mail.

## 8. Release day

1. [Owner] Approve the pull request from `development` to `main`.
2. Deploy prod in order: rules and indexes, then function groups, then the API, then the website.
3. Smoke test: website sign-up, sign-in, team page, a post with a photo, delete account; API `/health`.
4. Submit the iOS and Android builds (or release them if already approved).
5. Watch alerts and Crashlytics for 48 hours.

Rollback paths: API by Cloud Run revision (`rollback-api.yml`), website by Vercel promote,
functions and rules per `firebase/docs/rollback.md`, apps by a higher build from the last good tag.

## 9. Device checks before submitting

Push notifications, camera and photos, microphone and LiveKit voice, background behaviour,
deep links (Universal Links / App Links), large text, VoiceOver and TalkBack, and the playbook
pen row on a phone and a ~600 dp tablet.
