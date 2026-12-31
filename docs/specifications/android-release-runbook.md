# Android release runbook

Sprint 5, AND1. Android ships at the public release (Jan 18, 2027). Signing keys live only on the owner's Mac mini build server, which signs and publishes. Keys never go in the repo, Codemagic or chat. The permanent applicationId is `app.hylite` (prod) and `app.hylite.dev` (dev), approved by the owner on 2026-12-05; it is not to be changed again without an approved task. The Kotlin `namespace` stays `com.brianrhonea.frisbee_app` (internal; users never see it).

## Flavors

Two flavors in the `env` dimension (`apps/mobile/android/app/build.gradle.kts`):

| Flavor | applicationId | Launcher label |
| --- | --- | --- |
| `prod` | `app.hylite` | Hylite |
| `dev` | `app.hylite.dev` | Hylite Dev |

Every build names one: `--flavor dev` or `--flavor prod`. The Dart side detects it with `appFlavor` (separate task).

### Firebase files the owner must place (git-ignored, never committed)

- `apps/mobile/android/app/src/dev/google-services.json`: the dev Firebase project's Android app, package `app.hylite.dev`.
- `apps/mobile/android/app/src/prod/google-services.json`: the prod Firebase project's Android app, package `app.hylite`.

Register each Android app in its Firebase project with that package and the SHA-1 and SHA-256 fingerprints of the Play App Signing key and the upload key (needed for Google sign-in, phone auth and App Check). Until a flavor's file is present its build stops at `processDevDebugGoogleServices` or `processProdReleaseGoogleServices` with "File google-services.json is missing"; that is expected, not a code defect.

## One-time signing setup (Mac mini)

1. Generate the upload key, outside any repo, and back it up in the owner's password manager:
   `keytool -genkeypair -v -keystore ~/keys/hylite-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
2. Create `key.properties` next to the build (default `apps/mobile/android/key.properties`, git-ignored), or anywhere and point `ANDROID_KEY_PROPERTIES` at it:
   ```
   storeFile=/Users/<you>/keys/hylite-upload.jks
   storePassword=...
   keyAlias=upload
   keyPassword=...
   ```
   A relative `storeFile` is resolved against the directory holding `key.properties`. Any field may instead come from `ANDROID_KEYSTORE_FILE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
3. Release builds (`assemble/bundle/package` of `DevRelease` or `ProdRelease`) fail with "Release signing is not configured" when no key is found. They never fall back to the debug key. Debug builds and `flutter run` need no key. Both flavors use the same upload key.
4. In Play Console, enrol in Play App Signing when creating the app. Google keeps the app signing key; the Mac mini holds only the upload key. If the upload key is lost, Play can reset it through support.

## Build and upload

From `apps/mobile`:

```
flutter build appbundle --release --flavor prod --dart-define-from-file=secrets.prod.local.json
```

(Never open the secrets files. A prod build must use `secrets.prod.local.json`, whose `FIREBASE_ENV` is `prod`; with `secrets.local.json` a prod-flavor release build would silently talk to the dev project.) Output: `build/app/outputs/bundle/prodRelease/app-prod-release.aab`. Bump `version:` in `pubspec.yaml` first; Play rejects a repeated versionCode.

Upload the `.aab` in Play Console, Testing, Internal testing, create release, then add testers by email list. Roll out to internal testing first; promote the same build to closed, then production.

## Play Console checklist

- **Closed testing rule.** A new personal developer account may need a closed test with at least 12 testers opted in for 14 continuous days before it can apply for production access. Verify current Google policy before planning dates; if it applies, start by Dec 28 to make Jan 18.
- **Data safety form.** Declare accounts and profile data, photos and videos, messages, precise location (runs and rides), audio (voice and meetings), device IDs and crash logs (Firebase Crashlytics). Leave payment info out while payments are off at launch. State that data is encrypted in transit and that users can request deletion (delete-account page and in-app deletion).
- **Content rating.** Complete the IARC questionnaire: user-generated content and user interaction, with report and block tools present.
- **Account deletion URL.** Use the hosted delete-account page.
- **Target audience.** 18+ (accounts are adults only; see `packages/shared/src/personal.ts` `adultAge`).
- **Foreground service declaration.** Play asks for a video and justification for the `microphone` and `mediaProjection` foreground service types (voice and meetings, screen share) and `location` (run and ride recording).
- **Privacy policy URL.** The hosted privacy page.

## App Links (`/.well-known/assetlinks.json`)

The manifest verifies `https` links for `stall10.app`, `dev.stall10.app` and `frisbee-app-brianrhonea.web.app` under `/join/`, `/g/` and `/p/`. Each host must serve `/.well-known/assetlinks.json` (source: `apps/web/public/.well-known/assetlinks.json`) listing the package and the SHA-256 of the key that signs the installed app. The file now has statements for `app.hylite`, `app.hylite.dev` and the old `com.brianrhonea.frisbee_app`, all with the one fingerprint that was there before (2026-12-05); replace it per package with the real keys below. Once Play App Signing is on, installs from Play are signed by Google's key, so add the SHA-256 from Play Console, App integrity, App signing key certificate. Keep the existing entry only if it is still wanted (it is probably a debug or local key). The dev flavor's statement (`app.hylite.dev`) is already in the file. The owner decides and edits that file; verify with Google's Digital Asset Links API after deploy.

## Google Pay

The manifest has the `com.google.android.gms.wallet.api.enabled` flag, and the payment sheet sets `testEnv: !production`. Before production: complete the Google Pay and Wallet Console business profile, submit the integration screenshots for production access, and use the Stripe live keys. Test cards in the test environment need a Google account with a saved test card. Payments stay behind the existing launch approval.

## Crashlytics

`firebase_crashlytics` reports Dart and Flutter errors on Android with no extra setup beyond the per-flavor `google-services.json`. The Crashlytics Gradle plugin (native symbol and mapping upload) is not applied; add it when native crash de-obfuscation matters (needs the owner's go-ahead for Gradle plugin versions).

## Checks before each upload

- `flutter analyze` and `flutter test` pass.
- Install the internal-testing build on a physical Android phone: voice call with the app in the background on Android 14+ (mic stays live, "In a voice call" notification, tap returns), predictive back on a chat page, notification permission prompt on Android 13+, invite link opens the app, Google Pay sheet in the test environment.
