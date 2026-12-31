# Store submission kit (App Store + Google Play)

Draft 2026-12-16 for the January 2027 release. Everything here is a draft for the
owner to approve; nothing has been entered in App Store Connect or Play Console.
Screenshots: `docs/store/screenshots/` (how to regenerate: `docs/store/README.md`).

Facts below were checked in code on `feature/jan-4-release` (d4a6d0ee). Items
marked **Owner** need the owner's accounts, files or decisions.

## 1. Listing text

Character limits are Apple's / Google's; counts are of the text as written.

| Field | Text | Limit |
|---|---|---|
| App name (Apple) / Title (Play) | Hylite: Ultimate Frisbee Teams | 30 |
| Subtitle (Apple) | Schedule, chat, stats & events | 30 |
| Short description (Play) | Your ultimate frisbee team in one app: schedule, chat, stats and tournaments. | 80 |
| Keywords (Apple, comma-separated, no spaces) | ultimate,frisbee,disc,team,pickup,tournament,league,hat,schedule,roster,rsvp,stats,chat,captain | 100 |
| Category | Sports (secondary: Social Networking) | |
| Support URL | https://stall10.app/help | |
| Marketing URL (optional) | https://stall10.app/about | |
| Privacy policy URL | https://stall10.app/privacy | |
| Account deletion URL (Play) | https://stall10.app/delete-account | |
| Copyright | 2027 Brian Rhonea (or the company name, **Owner**) | |

**Promotional text (Apple, 170, can change without review):**
Run your ultimate team in one place. Plan practices, collect RSVPs, chat by
room, track stats and follow live pools and brackets on game day.

**Description (both stores, 4000):**

Hylite keeps your ultimate frisbee team in one place, from the first
practice to the final.

TEAMS
• Team page with a feed, schedule, chat, roster and more
• Invite players with a link or a code
• Roles for owners, coaches, captains and players

SCHEDULE AND RSVPS
• Practices, games and events on one calendar
• RSVP Going, Maybe or Can't go in one tap
• Add your schedule to your phone's calendar

CHAT
• Team chat rooms, like General, Captains or Carpool
• Choose who can read and post in each room
• Direct messages, photos, files, reactions and polls

TOURNAMENTS AND PICKUP
• Host a tournament with pools, crossovers and brackets
• Live schedule and scores for players and fans
• Pickup communities, hat tournaments and leagues
• Find events and teams near you in Explore

STATS AND YOUR SEASON
• Game stats for your team
• Your profile with your teams and season
• Log workouts, runs and rides

SAFE BY DESIGN
• Report and block tools, community guidelines and photo checks
• You choose what's public and what's for your team only
• Download your data or delete your account at any time

Hylite is for players 18 and over.

> Check before submitting: every line above must match a feature that is
> live in the build under review (Apple rejects listings that promise
> missing features — guideline 2.3). Remove "leagues" or "workouts" if
> they're hidden at launch. No payments are mentioned on purpose: payments
> are not in the beta.

**What's New (first release):** First release of Hylite.

## 2. Screenshots and graphics

| Store slot | File(s) | Size |
|---|---|---|
| App Store, iPhone 6.9" (required) | `screenshots/iphone-69/*-framed.png` | 1320×2868 |
| App Store, iPad 13" (required: the app supports iPad) | `screenshots/ipad-13/*-framed.png` | 2064×2752 |
| Play, phone screenshots (2–8) | same as iPhone 6.9" | 1320×2868 (ratio 2.17, under Play's 2.3) |
| Play, feature graphic (required) | `screenshots/play/feature-graphic.png` | 1024×500 |
| Play, app icon | `screenshots/play/icon-512.png` | 512×512 |
| App Store icon | comes from the build (AppIcon 1024×1024, no transparency) | |

All PNGs must have no alpha channel. No "#1", award or price claims.

## 3. Apple App Privacy answers

No tracking: there are no ad SDKs, no advertising ID and no Firebase
Analytics (dependencies in `apps/mobile/pubspec.yaml`). Answer **"No, we do
not track"**, so no App Tracking Transparency prompt is needed.

Data collected, all **linked to the user**, **not used for tracking**,
purpose **App Functionality** unless noted:

| Apple category | What | Notes |
|---|---|---|
| Contact Info: Name | first/last name, legal name | profile, rosters |
| Contact Info: Email | sign-in email | |
| Contact Info: Phone | phone number (personal details) | required at sign-up for new accounts, visible only to the user, encrypted by the API |
| Contact Info: Physical address | mailing address (personal details) | required at sign-up, private, encrypted |
| Sensitive Info | — | gender is in personal details: Apple doesn't list gender as sensitive; declare under "Other" if unsure |
| Other: Date of birth | birthday | age gate (18+), private |
| User Content: Photos or Videos | profile/team photos, chat photos, team videos | |
| User Content: Audio | — | voice chat and meetings are live only, **not recorded** (recording deferred) — don't declare unless recording ships |
| User Content: Emails or Text Messages | chat and direct messages | |
| User Content: Other | posts, comments, reactions, polls | |
| Location: Precise | GPS route of recorded runs/rides; a community's meeting place | only when the user records a workout (foreground, with the location indicator); stored with the workout |
| Health & Fitness: Fitness | workouts (distance, pace, time) | optional |
| Identifiers: User ID | account ID, username | |
| Identifiers: Device ID | push token, Firebase installation ID | App Functionality |
| Diagnostics: Crash data | Firebase Crashlytics | App Functionality |
| Usage data / Search history / Contacts / Health / Financial | not collected | Stripe code is present but payments are off for launch; declare **Payment info** only when payments go live |

## 4. Google Play Data safety answers

Same data as above. Also:
- Data is **encrypted in transit**: yes (HTTPS/TLS only).
- Users can **request deletion**: yes, in the app (Settings → Delete account & data) and at https://stall10.app/delete-account.
- **Shared** with third parties: no (Firebase/Google Cloud, Crashlytics and LiveKit are service providers, which Play doesn't count as sharing).
- Location: **Precise location**, collected, optional (workout recording), App functionality.
- Audio: processed live for voice chat, not stored → "ephemeral processing"; don't declare as collected.
- Permissions to justify in Play: camera, microphone (voice/meetings), precise location + foreground service location (workout recording), media projection foreground service (screen share in meetings).

## 5. Age rating

- The app has user-generated content, chat and direct messages with report and block tools, and no mature content of its own.
- Accounts are **18+** (`packages/shared/src/personal.ts`, `adultAge = 18`). **Owner:** confirm `ACCOUNT_GATE_MODE` is set to enforce for production (open decision).
- Apple: answer the questionnaire honestly (user-generated content: yes; unrestricted web access: no; messaging: yes). Expect 13+ or 16+ from content; you can also choose a higher minimum to match the 18+ rule.
- Play: IARC questionnaire with "users can interact / share content" = yes. Target audience: 18+.

## 6. App Review notes (paste into App Store Connect "Notes")

> Hylite is a team app for ultimate frisbee players. Sign in with the demo
> account below. It is a member of the demo team "Riverside Flyers", which
> has events, chat rooms and a hosted tournament so you can see every area.
> Reporting and blocking: the menu on any post, comment, chat message or
> profile has Report; blocked accounts are listed in Settings → Blocked accounts. Accounts are for adults (18+).
> Tournament entry fees (when enabled) pay for real-world events, not
> digital content, so they don't use in-app purchase (guideline 3.1.3(e)).
> Payments are not active in this version.
> Account deletion: Settings → Delete account & data.

**Owner:** create the demo account (email + password, not Google/Apple) on
the **production** project with synthetic team data, and put its sign-in in
the App Review "Sign-in required" fields. Don't reuse a real person's account.

## 7. Mismatches found (fix before submitting)

These came out of the code check and will cause rejections or wrong answers:

1. **Privacy policy is still a draft** (`apps/web/content/privacy.html`): banner plus placeholders such as "[your domain]" and "[7] years"; terms has 4 placeholders too. Both must be final and live on https://stall10.app before submission. **Owner + lawyer.**
2. **Done (2026-12-26, pending lawyer review):** privacy and terms now say 18+, guardian details removed; Android runbook says 18+. (Was: **Age: policy vs code.** The policy's Children section describes 13+ with guardian details for 13–17; the code allows **18+ only**; the Android runbook says target audience 13+. Pick one (code says 18+) and align the policy and both store forms.)
3. **Done (2026-12-26, pending lawyer review):** the policy names Crashlytics under "Information collected automatically" and "Services we use", plus Google Cloud (API, Cloud Vision photo checks) and Vercel (website), and drops the macOS/Windows apps. (Was: **Crashlytics isn't named** in the policy's list of services, and the policy says "we don't use analytics trackers". Add Crashlytics (crash reports) to the policy.)
4. **Done in 0.0.118:** `ios/Runner/PrivacyInfo.xcprivacy` added, matching §3; check Xcode's privacy report on the first archive. (Was: **No iOS privacy manifest** (`ios/Runner/PrivacyInfo.xcprivacy`). Apple requires required-reason API declarations (e.g. UserDefaults via shared_preferences, file timestamps). Plugins ship their own, but the app target should have one. **Engineering task (small).**)
5. **Android microphone foreground service**: the runbook mentions it, but the manifest has none (it was removed by decision in AND1). Don't declare it on Play's foreground-service form; declare location (workout recording) and media projection (screen share).
6. **iOS background modes and permission texts** live in Info.plist, which only the owner can open: check the location, audio/VoIP and camera/photos/microphone texts are specific ("Hylite uses your location to record the route of your run or ride").
7. **Payments**: Stripe code ships in the build. Make sure every pay screen is hidden or off for launch (open decision), otherwise App Privacy needs Purchase history and Payment info.

## 8. Owner checklist before submitting

**Accounts and files (only the owner can do these)**
- [ ] Decide the store name (Hylite vs Stall 10) — it shows everywhere in the listing; the website domain is still `stall10.app`.
- [ ] App Store Connect: create the app record for the prod bundle ID (`app.hylite`), primary language English (U.S.).
- [ ] Play Console: app record for `app.hylite`; check the 12-testers / 14-days closed-testing rule for new personal accounts (start by Dec 28 for Jan 18).
- [ ] Prod Firebase config files in place for the prod flavor (secret files: owner only).
- [ ] Demo review account on production.
- [ ] Legal pages reviewed by your lawyer: privacy, terms, guidelines, delete-account.
- [ ] Export compliance: the app uses only standard HTTPS encryption → "uses exempt encryption" (set `ITSAppUsesNonExemptEncryption` = NO in Info.plist; owner edits the plist).
- [ ] iOS permission texts (camera, photos, microphone, location) in Info.plist read clearly — Apple rejects vague ones. Owner checks; I can't open plist files.
- [ ] Production rules, functions and API deployed and the prod database cleaned (see the dev/prod plan).

**Content**
- [ ] Approve the listing text in §1 and the screenshot captions.
- [ ] Remove any listing line whose feature is hidden at launch.
- [ ] App Privacy (§3) and Data safety (§4) entered.
- [ ] Age rating questionnaires (§5).

**Build**
- [ ] Version `1.0.0` (or chosen) in `pubspec.yaml`, prod flavor, built with `--dart-define-from-file=secrets.prod.local.json` (never `secrets.local.json`, which is dev).
- [ ] TestFlight / internal-testing pass on a real phone.
- [ ] Planned soon: tournament links open the app (board task LNK1).
