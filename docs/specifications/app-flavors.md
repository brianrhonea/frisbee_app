# App flavors: dev and prod (FLV1 + AND1, new IDs)

Release audit Q14 (approved): the dev and prod apps are separate apps, so the
dev TestFlight build and the store build install side by side. On 2026-12-05
the owner moved **both** apps to new identifiers under the Hylite name.

| | prod | dev |
|---|---|---|
| Display name | Hylite | Hylite Dev |
| iOS bundle ID | `app.hylite` | `app.hylite.dev` |
| iOS test bundle ID | `app.hylite.RunnerTests` | `app.hylite.dev.RunnerTests` |
| Android applicationId | `app.hylite` | `app.hylite.dev` |
| Firebase project | `frisbee-app-brianrhonea` | `frisbee-app-brianrhonea-dev` |
| Secrets file | `secrets.prod.local.json` (`FIREBASE_ENV=prod`) | `secrets.local.json` (`FIREBASE_ENV=dev`) |
| Codemagic group | `frisbee_secrets` | `frisbee_secrets_dev` |
| Branch | `main` | `development` |
| Icon | the app icon | same icon with a "DEV" band |
| Settings > version line | `Hylite v0.0.106` | `Hylite v0.0.106 · DEV` |

The old identifiers (`com.brianrhonea.frisbeeApp` on iOS, App Store record
6830314904; `com.brianrhonea.frisbee_app` on Android) belong to the old
"Stall 10" app. Phones that have it keep it; it no longer receives builds. The
Android Kotlin `namespace` stays `com.brianrhonea.frisbee_app`: it is internal
and never shown to users.

## Run locally

```
cd apps/mobile
flutter run --flavor dev  --dart-define-from-file=secrets.local.json
flutter run --flavor prod --dart-define-from-file=secrets.prod.local.json
flutter build ipa --release --flavor dev --dart-define-from-file=secrets.local.json
flutter build appbundle --release --flavor prod --dart-define-from-file=secrets.prod.local.json
```

**The flavor and the secrets file must agree.** At startup
(`lib/config/app_flavor.dart`) the app compares the native flavor
(`appFlavor`) with `FIREBASE_ENV`: a disagreement throws in debug builds and is
logged at severe level in release builds. A run with no `--flavor` (and
`flutter test`) skips the check; on iOS such a run uses the unflavored
configurations, which are the prod app (`app.hylite`). Always pass `--flavor`.

> **CLAUDE.md wording for the owner (not edited by this task):** section 16's
> "every `flutter run` and `flutter build` takes
> `--dart-define-from-file=secrets.local.json`" should now also say "and
> `--flavor dev|prod`, with `secrets.prod.local.json` for prod".

## What is in the repo

- **iOS** (`ios/Runner.xcodeproj`): configurations `Debug/Release/Profile-dev`
  and `-prod` plus the original unflavored ones; shared schemes `dev` and
  `prod`. Bundle IDs as in the table. `ios/Flutter/*-{dev,prod}.xcconfig` (and
  the unflavored `Debug.xcconfig`/`Release.xcconfig`) set `APP_DISPLAY_NAME`.
  `ios/Podfile` maps the new configurations. `AppIcon-Dev` is the dev icon set
  (regenerate with `python scripts/ios/make_dev_icon.py
  apps/mobile/ios/Runner/Assets.xcassets` after the icon changes).
  Entitlements (push, Sign in with Apple) are shared.
- **Android** (`android/app/build.gradle.kts`): flavors `dev` (suffix `.dev`)
  and `prod`; labels through the `appLabel` manifest placeholder. Release
  builds refuse to run without the upload key (`key.properties`); see
  `docs/specifications/android-release-runbook.md`. Each flavor's
  `google-services.json` goes in `android/app/src/dev/` and
  `android/app/src/prod/` (git-ignored; never committed).
- **Dart**: `lib/firebase_options.dart` has the new bundle IDs per environment.
  Its four `appId` values are still the **old** Firebase apps' (marked
  `TODO(owner F2/F3)`) until the owner registers the new apps. Play Store link
  (`lib/config/store_links.dart`) and the map tile identifier use `app.hylite`.
- **Universal links**: `apps/web/public/.well-known/` and
  `firebase/hosting/.well-known/` list `UR7V8Z48NR.app.hylite`,
  `UR7V8Z48NR.app.hylite.dev` and the old iOS ID in
  `apple-app-site-association`, and `app.hylite`, `app.hylite.dev` and the old
  package in `assetlinks.json`. Every Android statement still carries the one
  SHA-256 fingerprint that was there before; replace it per package with the
  real signing keys (step F3). Remove the old IDs when the old app is retired.
- **Codemagic** (`codemagic.yaml`): no automatic builds since 2026-12-05 (the
  Mac mini builds instead); a manual run of `ios-testflight` builds `--flavor dev` for
  `app.hylite.dev`, `ios-app-store` builds `--flavor prod` for `app.hylite`. The dev
  workflow uploads to Hylite Dev (Apple ID 6843377921). The prod
  `APP_STORE_APPLE_ID` is still `0000000000`, so **the prod workflow stops at
  "Build IPA" until the Hylite record exists (step A3).** The home-screen name comes from
  `APP_DISPLAY_NAME` through Info.plist (step I1, done 2026-12-05).
- **Mac mini** (`scripts/ios/release-ios.sh`): builds with
  `--flavor dev|prod` and the matching secrets file; the profile names and App
  Store IDs of the new records must be set in `release.env`.

## Owner checklist (nothing here can be done from the repo)

Agents may not open `*.plist`, `google-services.json` or other secret files, so
these steps are yours. Do them before pushing `development` with this change,
or the dev TestFlight build fails at "Build IPA".

**Info.plist**
- **I1 (done 2026-12-05).** In `apps/mobile/ios/Runner/Info.plist`, set `CFBundleDisplayName`
  (and `CFBundleName` if present) to `$(APP_DISPLAY_NAME)`. If it has a
  `CFBundleURLTypes` entry containing the old bundle ID as a URL scheme, change
  it to `$(PRODUCT_BUNDLE_IDENTIFIER)`. The CI rename step has been removed.
  The `stall10://` link scheme stays (invites, join page, payment return);
  renaming it is a separate task.

**Apple Developer / App Store Connect**
- **A1.** Register App IDs `app.hylite` and `app.hylite.dev` with the same
  capabilities as the old ID: Push Notifications, Sign in with Apple (and
  anything else enabled on `com.brianrhonea.frisbeeApp`).
- **A2.** Create App Store distribution provisioning profiles for both IDs and
  upload them to Codemagic (Team settings > Code signing identities) and to the
  Mac mini (Xcode). The existing distribution certificate serves both.
- **A3.** Create two App Store Connect app records: "Hylite" (`app.hylite`, the
  public app) and "Hylite Dev" (`app.hylite.dev`, TestFlight only, never
  submitted). Put their numeric Apple IDs in `codemagic.yaml`
  (`APP_STORE_APPLE_ID` in the `ios-testflight` and production workflows) and
  in the Mac mini's `release.env`; hand the yaml change to an agent to commit.
- **A4.** Re-invite TestFlight testers to "Hylite Dev" (they install a new app;
  the old Stall 10 build stays on their phones until they delete it).
- **A5.** Sign in with Apple: if a Services ID or the API's Apple sign-in
  audience lists the old bundle ID, add the new ones (Firebase Auth uses the
  bundle ID as the audience for native sign-in).

**Firebase dev project (`frisbee-app-brianrhonea-dev`)**
- **F1.** Add an iOS app `app.hylite.dev`; upload the APNs auth key (.p8, one
  per team) to it; register it for App Check with the same provider as the
  current iOS app (and a debug token for simulators).
- **F2.** Copy the new iOS app's `appId` (`1:971051401974:ios:...`, not a
  secret) into `devIos.appId` in `lib/firebase_options.dart` (an agent can
  commit it).
- **F3.** Add an Android app `app.hylite.dev` with the SHA-1 and SHA-256 of the
  upload key (and later the Play App Signing key); copy its `appId` into
  `devAndroid.appId`; put the SHA-256 in `assetlinks.json` for `app.hylite.dev`.
- **F4.** Download the new `GoogleService-Info.plist` (dev iOS app), base64 it
  and replace `GOOGLE_SERVICE_INFO_PLIST` in the Codemagic group
  `frisbee_secrets_dev`; put the new `google-services.json` in
  `android/app/src/dev/` on the Mac mini. The new plist carries the new
  Google Sign-In client IDs, which the build reads from it automatically.

**Firebase prod project (`frisbee-app-brianrhonea`)**
- **P1–P4.** The same as F1–F4 for `app.hylite`: iOS app with APNs key and
  App Check, its `appId` into `ios.appId`; Android app with fingerprints, its
  `appId` into `android.appId`; new plist into `frisbee_secrets`; new
  `google-services.json` into `android/app/src/prod/`.

**Google Cloud / sign-in**
- **G1.** If the iOS or Android API keys are restricted by app (Google Cloud >
  Credentials), add `app.hylite` / `app.hylite.dev` (Android needs the package
  plus SHA-1).
- **G2.** Google Sign-In: the OAuth client IDs are per app; the new Firebase
  apps create them. Check Authentication > Sign-in method (Apple, Google) is
  enabled in both projects.

**Stripe**
- **S1.** Apple Pay (only when payments return): add the new bundle IDs to the
  merchant ID's setup in the Apple developer portal and Stripe.

**Codemagic**
- **C1.** `SECRETS_LOCAL_JSON` in each group has `FIREBASE_ENV` equal to its
  flavor (dev group `dev`, prod group `prod`); the workflow fails at its first
  step otherwise.

**Retiring the old app (later)**
- **R1.** Once testers are on Hylite Dev, remove the old IDs from the two
  universal-link files and stop using App Store record 6830314904.

## Release flow

1. Build on a branch; merge to `development` (owner approves the push).
2. Codemagic (or the Mac mini) builds `--flavor dev` and uploads **Hylite Dev**
   to TestFlight. Test it next to the store app.
3. Release by merging `development` into `main`: `--flavor prod`, uploaded to
   the Hylite record's TestFlight. `submit_to_app_store` stays `false`
   (INF-1): submit for review by hand.
4. Android: build on the Mac mini with `flutter build appbundle --release
   --flavor dev|prod` per the AND1 runbook.

## Verified

- 2026-12-05, owner's Mac mini (builder account, Flutter 3.41.2): `flutter build ios --release
  --no-codesign --flavor dev` and `--flavor prod` both built `Runner.app` from
  `feature/jan-4-release` (9149f7d9). Signing identity and both Hylite App Store profiles are
  installed; `mac-doctor.sh` passes.

## Verification still needed

- `flutter build ipa --release --flavor dev` and `--flavor prod` succeed on the
  Mac mini or Codemagic; `pod install` generates
  `Pods-Runner.{debug,release,profile}-{dev,prod}.xcconfig`; Xcode opens the
  project without "configuration not found".
- The installed dev IPA is `app.hylite.dev`, named "Hylite Dev", with the DEV
  icon, and installs next to the prod app.
- On a physical iPhone: Sign in with Apple, Google sign-in, push (FCM on the
  new apps), App Check and the DEV marker.
- Android: `flutter build apk --flavor dev` with the dev
  `google-services.json` present, and universal links verified with Google's
  Digital Asset Links API after the website deploy.
