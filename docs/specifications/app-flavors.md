# App flavors: dev and prod (FLV1)

Release audit Q14 (approved): the dev and prod apps are separate apps so the
TestFlight-dev build and the App Store build install side by side. The existing
identity stays **prod**; **dev** is new.

| | prod | dev |
|---|---|---|
| Display name | unchanged | Stall 10 Dev |
| iOS bundle ID | `com.brianrhonea.frisbeeApp` | `com.brianrhonea.frisbeeApp.dev` |
| Android application ID | `com.brianrhonea.frisbee_app` | `com.brianrhonea.frisbee_app.dev` (AND1 owns `android/**`) |
| Firebase project | `frisbee-app-brianrhonea` | `frisbee-app-brianrhonea-dev` |
| Secrets file | `secrets.prod.local.json` (`FIREBASE_ENV=prod`) | `secrets.local.json` (`FIREBASE_ENV=dev`) |
| Codemagic group | `frisbee_secrets` | `frisbee_secrets_dev` |
| Branch | `main` | `development` |
| Icon | unchanged | same icon with a blue "DEV" band |
| Settings > version line | `Stall 10 v0.0.86` | `Stall 10 v0.0.86 · DEV` |

## Run locally

```
cd apps/mobile
flutter run --flavor dev  --dart-define-from-file=secrets.local.json
flutter run --flavor prod --dart-define-from-file=secrets.prod.local.json
flutter build ipa --release --flavor dev  --dart-define-from-file=secrets.local.json
```

Every `flutter run` and `flutter build` still takes the secrets file (CLAUDE.md
section 16). **The flavor and the secrets file must agree.** At startup
(`lib/config/app_flavor.dart`) the app compares the native flavor
(`appFlavor`) with `FIREBASE_ENV`: a disagreement throws in debug builds and is
logged at severe level in release builds (it does not stop a shipped app).
A run with no `--flavor` (and `flutter test`) skips the comparison; on iOS such
a run uses the old unflavored Debug/Release configurations, which keep the prod
bundle ID. Prefer always passing `--flavor`.

> **CLAUDE.md note for the owner (not edited by this task):** section 10/16's
> "every `flutter run` and `flutter build` takes
> `--dart-define-from-file=secrets.local.json`" should also say "and
> `--flavor dev|prod`, with `secrets.prod.local.json` for prod".
> Android needs AND1 to have merged first (its `dev`/`prod` productFlavors).

## What changed in the repo (iOS)

- `ios/Runner.xcodeproj`: new build configurations `Debug-dev`, `Release-dev`,
  `Profile-dev`, `Debug-prod`, `Release-prod`, `Profile-prod` (project, Runner
  and RunnerTests), and shared schemes `dev` and `prod`. The original
  `Debug`/`Release`/`Profile` and the `Runner` scheme are untouched. The dev
  Runner configurations set the bundle ID with the `.dev` suffix and the
  `AppIcon-Dev` icon set. Entitlements (`Runner.entitlements`: push, Sign in
  with Apple) are shared by both flavors.
- `ios/Flutter/{Debug,Release,Profile}-{dev,prod}.xcconfig`: one per configuration
  (each includes its own CocoaPods config, `Generated.xcconfig` and the
  gitignored `Secrets.xcconfig`).
- `ios/Podfile`: maps the six new configurations to debug/release.
- `ios/Runner/Assets.xcassets/AppIcon-Dev.appiconset`: regenerate with
  `python scripts/ios/make_dev_icon.py apps/mobile/ios/Runner/Assets.xcassets`
  (needs Pillow) after the prod icon changes.
- `GoogleService-Info.plist` is still written by Codemagic from
  `GOOGLE_SERVICE_INFO_PLIST` into `ios/Runner/` (never committed), now one
  per Firebase iOS app (see F1/F4).
- The display name "Stall 10 Dev" is set in CI only (a PlistBuddy step in
  `codemagic.yaml`), because the task rules keep agents out of `*.plist`
  files. A local dev build therefore shows the prod name but has the dev icon,
  bundle ID and "DEV" version line. To make it permanent, change
  `CFBundleDisplayName` in `ios/Runner/Info.plist` to `$(APP_DISPLAY_NAME)`
  (already defined as "Stall 10 Dev" in the `*-dev.xcconfig` files) and give
  the prod xcconfigs `APP_DISPLAY_NAME = <current name>`.
- `lib/firebase_options.dart`: `devIos.iosBundleId` is now the `.dev` ID. Its
  `appId` is still the old shared iOS app until step F2.

## Owner checklist (nothing here can be done from the repo)

Until A1-A4 and F1-F4 are done, **development-branch builds fail by design**
(the dev workflow stops at "Build IPA" while `APP_STORE_APPLE_ID` is
`0000000000`). The prod workflow (main) is unaffected except that it now passes
`--flavor prod`.

Apple Developer / App Store Connect:

- **A1.** Register the App ID `com.brianrhonea.frisbeeApp.dev` with the same
  capabilities as the prod one: Push Notifications, Sign in with Apple (and
  anything else enabled on the prod ID; the entitlements file lists only those
  two).
- **A2.** Create an App Store distribution provisioning profile for the dev ID
  and upload/refresh it in Codemagic > Team settings > codemagic.yaml settings >
  Code signing identities (the existing Apple Distribution certificate serves both).
- **A3.** Create a new App Store Connect app record for the dev ID (name
  "Stall 10 Dev", for TestFlight only; it is never submitted for review). Copy
  its numeric Apple ID into `APP_STORE_APPLE_ID` in the `ios-testflight`
  workflow of `codemagic.yaml` (replace `0000000000`) and commit that change.
  Add the internal testers to its TestFlight group.
- **A4.** Push notifications: the APNs auth key (.p8) is per team and already
  covers the new ID. Make sure it is uploaded to Firebase **dev** (Project
  settings > Cloud Messaging > the new iOS app) in F1.

Firebase **dev** project (`frisbee-app-brianrhonea-dev`):

- **F1.** Add an iOS app with bundle ID `com.brianrhonea.frisbeeApp.dev`;
  upload the APNs key to it; register it for App Check (the provider the prod
  iOS app uses) and add its debug token if you test on a simulator.
- **F2.** Copy that app's new `appId` (`1:971051401974:ios:...`, not a secret)
  into `devIos.appId` in `lib/firebase_options.dart` (hand to Flutter to commit).
  Until then dev builds register for push under the old iOS app's ID.
- **F3.** Add an Android app with `com.brianrhonea.frisbee_app.dev` (for AND1);
  add its SHA-1/SHA-256 of the upload key; copy its `appId` into
  `devAndroid.appId`.
- **F4.** Download the new `GoogleService-Info.plist` for the dev iOS app, base64
  it, and replace `GOOGLE_SERVICE_INFO_PLIST` in the Codemagic group
  `frisbee_secrets_dev` (the group name and variable name do not change). Do
  not paste it anywhere else. `frisbee_secrets` (prod) is unchanged. The new
  plist carries the new `CLIENT_ID`/`REVERSED_CLIENT_ID`; the build's
  "Google Sign-In config" step reads them from it, so sign-in works with no code
  change. Android `google-services.json` for the dev app goes wherever AND1's
  runbook says.
- **F5.** If the dev iOS API key is restricted by bundle ID (Google Cloud >
  Credentials), add `com.brianrhonea.frisbeeApp.dev` to the allowed list. Check
  Authentication > Sign-in method > Apple and Google are enabled in dev (they
  are project-wide, not per app).
- **F6.** Check the Codemagic variable `SECRETS_LOCAL_JSON` in each group has
  `FIREBASE_ENV` equal to its flavor (dev group: `dev`, prod group: `prod`).
  The workflow fails at its first step otherwise.

Stripe:

- **S1.** Apple Pay is configured in code with a merchant ID
  (`STRIPE_MERCHANT_ID` in the secrets file; the entitlements file has no
  merchant entry today). If you test Apple Pay on the dev app, add the dev
  bundle ID to the merchant's Apple Pay setup in the Apple developer portal and
  Stripe (test mode), or reuse the test merchant. Not needed otherwise.

Website: links shared from the dev app already use `dev.stall10.app`
(`InviteLinks`); there is no associated-domains entitlement on iOS, so no
change is needed for the new bundle ID.

## Release flow

1. Build a feature on a branch; merge it to `development` (owner approves the push).
2. Codemagic builds `development` with `--flavor dev` and the dev secrets, and
   uploads **Stall 10 Dev** to TestFlight. Test it there on a phone, next to the
   store app.
3. After testing, release by merging `development` into `main`. Codemagic builds
   `--flavor prod` with the prod secrets and uploads to the Stall 10 app's
   TestFlight. **`submit_to_app_store` is `false` and stays so (INF-1)**: the
   owner submits for review by hand in App Store Connect, or turns it on
   deliberately later. This is the setting as found; nothing was changed.
4. Android: the owner builds on the Mac mini with
   `flutter build appbundle --release --flavor dev|prod ...` per the AND1
   runbook. The commented Android workflows at the end of `codemagic.yaml` are
   stubs only.

## Verification still needed (cannot run on Windows)

- A Codemagic or Mac run that `flutter build ipa --release --flavor dev` and
  `--flavor prod` both succeed, `pod install` generates
  `Pods-Runner.{debug,release}-{dev,prod}.xcconfig` for the new configurations,
  and the Xcode project opens without a "configuration not found" error.
  (The project edits were made by script and checked for balanced structure and
  unique, resolved object IDs, not opened in Xcode.)
- The installed dev IPA has bundle ID `com.brianrhonea.frisbeeApp.dev`, the DEV
  icon, the name "Stall 10 Dev", and installs next to the prod app.
- Sign in with Apple, Google sign-in, push (FCM on the new app), App Check and
  the DEV marker on a physical iPhone.
- `xcode-project use-profiles` picks up the dev profile (A2).
