# Hylite version log

Each feature branch bumps the version by one. The version lives in
`pubspec.yaml` (`version: X.Y.Z+N`, where `N` is the build number) and in
`appVersion` in `lib/ui/core/ui/brand.dart`; `test/version_test.dart`
fails if they drift apart or this log has no entry for the version.

Versions stay at `0.0.x` until the first App Store release. Codemagic
picks iOS build numbers on its own (see `docs/ios-release.md`).

Plain-language notes for testers are in
[release-notes.md](release-notes.md); add to both when you bump.

| Version | Date       | Branch                                  | Commits             |
|---------|------------|-----------------------------------------|---------------------|
| 0.0.127 | 2027-01-01 | `routes-app` (workout routes stored apart from posts, read side; Exercises list and Near you fixes) |                     |
| 0.0.126 | 2027-01-01 | `feature/near-you` (Near you on Discover, workout map, workout form, route privacy) |                     |
| 0.0.125 | 2026-12-31 | `fix/jump-in-ci` (Teams tab cards, Discover's Jump in buttons) |                     |
| 0.0.124 | 2026-12-31 | `fix/signout-gaps` (signing out offline finishes stopping notifications later; a post still sending is asked about) |                     |
| 0.0.123 | 2026-12-31 | `feature/signout-unsent-app` (sign-out asks before deleting unsent items; account deletion clears them) |                     |
| 0.0.122 | 2026-12-31 | `feature/follow-lists-app` (followers and following lists, Followed by; needs API 0.69.0) |                     |
| 0.0.121 | 2026-12-31 | `fix/own-profile-blank`                     |                     |
| 0.0.120 | 2026-12-31 | chat instant send and receipts            |                     |
| 0.0.119 | 2026-12-27 | `fix/playbook-app-hardening` (security L2/L3a/L4) |                     |
| 0.0.118 | 2026-12-25 | `feature/jan-4-release` (privacy manifest)  |                     |
| 0.0.117 | 2026-12-25 | `feature/playbook-unified`               |                     |
| 0.0.116 | 2026-12-16 | `fix/chat-switch-in-place`                  |                     |
| 0.0.115 | 2026-12-16 | `fix/fmt1-republish-warning-app`            |                     |
| 0.0.114 | 2026-12-16 | `feature/fmt1-formats`                      |                     |
| 0.0.113 | 2026-12-15 | `fix/hf1-app-design`                        |                     |
| 0.0.112 | 2026-12-15 | `fix/pay3-app-wording`                      |                     |
| 0.0.111 | 2026-12-14 | `fix/fx3-home-header-text-scale`            |                     |
| 0.0.110 | 2026-12-12 | `feature/reactions-drag-comments-app`       |                     |
| 0.0.109 | 2026-12-12 | `feature/ui-pages-repost`                   |                     |
| 0.0.108 | 2026-12-11 | `feature/home-feed-reactions`               |                     |
| 0.0.107 | 2026-12-11 | `feature/home-feed-reactions`               |                     |
| 0.0.106 | 2026-12-05 | `feature/flavors-hylite`                    |                     |
| 0.0.105 | 2026-12-05 | `fix/cover-route-app`                       |                     |
| 0.0.104 | 2026-12-04 | `feature/cover-picker-app`                  |                     |
| 0.0.103 | 2026-12-04 | `fix/speed-app`                             |                     |
| 0.0.102 | 2026-12-03 | `feature/rename-hylite-app`                 |                     |
| 0.0.101 | 2026-12-03 | `feature/schedule-swipe-app`                |                     |
| 0.0.100 | 2026-12-03 | `feature/theme-two-choices-app`             |                     |
| 0.0.99  | 2026-12-03 | `feature/profile-header-app`                |                     |
| 0.0.98  | 2026-12-03 | `fix/td-app-parity`                         |                     |
| 0.0.97  | 2026-12-03 | `feature/td-app-wave4`                      |                     |
| 0.0.96  | 2026-12-03 | `feature/td-app-wave3`                      |                     |
| 0.0.95  | 2026-12-03 | `feature/td-app-wave2`                      |                     |
| 0.0.94  | 2026-12-02 | `feature/division-fit-app`                  |                     |
| 0.0.93  | 2026-12-02 | `feature/division-fit-app`                  |                     |
| 0.0.92  | 2026-12-02 | `feature/division-fit-app`                  |                     |
| 0.0.91  | 2026-11-30 | `feature/minimal-auth-app`                  |                     |
| 0.0.90  | 2026-11-30 | `feature/minimal-auth-app`                  |                     |
| 0.0.89  | 2026-11-29 | `fix/idempotent-creates-app`              |                     |
| 0.0.88  | 2026-11-29 | `feature/hylite-brand-app`                  |                     |
| 0.0.87  | 2026-11-28 | `sprint5` (feature/jan-4-release)           |                     |
| 0.0.86  | 2026-11-27 | `sprint4/fix-b`                             |                     |
| 0.0.85  | 2026-11-27 | `sprint4/lane-b`, `sprint4/lane-b2`         |                     |
| 0.0.84  | 2026-11-27 | `sprint3/17b`                           |                     |
| 0.0.83  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.82  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.81  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.80  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.79  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.78  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.77  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.76  | 2026-11-27 | `sprint3/17b`                           |                     |
| 0.0.75  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.74  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.73  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.72  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.71  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.70  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.69  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.68  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.67  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.66  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.65  | 2026-11-27 | `sprint3/lane-b`                        |                     |
| 0.0.64  | 2026-11-26 | `sprint3/lane-b`                        |                     |
| 0.0.63  | 2026-11-26 | `sprint3/lane-b`                        |                     |
| 0.0.62  | 2026-11-26 | `sprint3/lane-b`                        |                     |
| 0.0.61  | 2026-11-26 | `sprint3/lane-b`                        |                     |
| 0.0.60  | 2026-11-26 | `sprint3/lane-b`                        |                     |
| 0.0.59  | 2026-11-26 | `sprint2/c2-layout-fixes`               |                     |
| 0.0.58  | 2026-11-26 | `sprint2/3a-callables`                |                     |
| 0.0.57  | 2026-11-26 | `sprint2/lane-b-app`                    |                     |
| 0.0.56  | 2026-11-26 | `sprint2/lane-b-app`                    |                     |
| 0.0.55  | 2026-11-24 | `feature/platform-payments`             |                     |
| 0.0.54  | 2026-11-24 | `feature/platform-payments`             |                     |
| 0.0.53  | 2026-11-24 | `development`                           |                     |
| 0.0.52  | 2026-11-24 | `development`                           |                     |
| 0.0.51  | 2026-11-23 | `feature/platform-payments`             |                     |
| 0.0.50  | 2026-11-23 | `feature/tournament-flow`               |                     |
| 0.0.49  | 2026-11-22 | `feature/tournament-invites-pay`        |                     |
| 0.0.48  | 2026-11-22 | `feature/security-hardening`           |                     |
| 0.0.47  | 2026-11-22 | `feature/profile-staff`                 |                     |
| 0.0.46  | 2026-11-22 | `feature/launch-fixes`                  |                     |
| 0.0.45  | 2026-11-22 | `feature/tournament-fixes`              |                     |
| 0.0.44  | 2026-11-21 | `feature/payments`                      |                     |
| 0.0.43  | 2026-11-21 | `feature/report-block`                  |                     |
| 0.0.42  | 2026-11-20 | `feature/report-block`                  |                     |
| 0.0.41  | 2026-11-20 | `feature/report-block`                  |                     |
| 0.0.40  | 2026-11-20 | `feature/redesign`                      |                     |
| 0.0.39  | 2026-11-20 | `feature/redesign`                      |                     |
| 0.0.38  | 2026-11-20 | `feature/redesign`                      |                     |
| 0.0.37  | 2026-11-20 | `feature/redesign`                      |                     |
| 0.0.36  | 2026-11-20 | `feature/redesign`                      |                     |
| 0.0.35  | 2026-11-19 | `feature/redesign`                      |                     |
| 0.0.34  | 2026-11-19 | `feature/team-first`                    |                     |
| 0.0.33  | 2026-11-19 | `feature/team-first`                    |                     |
| 0.0.32  | 2026-11-19 | `feature/team-first`                    |                     |
| 0.0.31  | 2026-11-19 | `feature/profile-team-stats`            |                     |
| 0.0.30  | 2026-11-19 | `fix/ui-wording`                        |                     |
| 0.0.29  | 2026-11-17 | `fix/private-posts`                     |                     |
| 0.0.28  | 2026-11-16 | `feature/offline-queue`                 |                     |
| 0.0.26  | 2026-11-16 | `feature/web-parity`                    |                     |
| 0.0.25  | 2026-11-16 | `feature/web-parity`                    |                     |
| 0.0.24  | 2026-11-16 | `feature/web-parity`                    |                     |
| 0.0.23  | 2026-11-14 | `feature/web-parity`                    |                     |
| 0.0.22  | 2026-11-14 | `feature/web-redesign`                  |                     |
| 0.0.21  | 2026-11-14 | `feature/web-redesign`                  | `848021e`           |
| 0.0.20  | 2026-11-13 | `feature/core-parity`                   |                     |
| 0.0.19  | 2026-11-13 | `feature/personal-details`              |                     |
| 0.0.18  | 2026-11-13 | `development`                           |                     |
| 0.0.17  | 2026-11-12 | `development`                           |                     |
| 0.0.16  | 2026-11-12 | `development`                           | `9ba6ea0` and later |
| 0.0.15  | 2026-11-12 | `feature/leagues`, `monorepo`           | `e3bac8b` and later |
| 0.0.14  | 2026-11-06 | `development`                           |                     |
| 0.0.13  | 2026-11-05 | `hardening/scale-and-abuse`             | `09d17af` and later |
| 0.0.12  | 2026-11-05 | `development`                           |                     |
| 0.0.11  | 2026-11-04 | `development`                           | `6d50dc5`–`ea081ac` |
| 0.0.10  | 2026-11-03 | `development`                           | `bfcf7f4`–`b80e854` |
| 0.0.9   | 2026-11-02 | `feature/gps-workouts`                  | `41a03bc`           |
| 0.0.8   | 2026-10-31 | `feature/follows-feed`                  | `1f81f45` and later |
| 0.0.7   | 2026-10-31 | `feature/community-groups`              | `9f19c55` and later |
| 0.0.6   | 2026-10-30 | `feature/team-videos`                   | `d623748` and later |
| 0.0.5   | 2026-10-30 | `feature/team-meetings`                 | `1b2e424` and later |
| 0.0.4   | 2026-10-29 | `feature/ultiup-schedule`               | `06830cc` and later |
| 0.0.3   | 2026-10-29 | `feature/roster-import`                 | `5620a1d`           |
| 0.0.2   | 2026-10-29 | `feature/stats-mockup`                  | `7556460`           |
| 0.0.1   | 2026-10-28 | `feature/team-calendar-animated-plays`  | `fd59d92`           |
| 0.0.0   | 2026-10-28 | `development` (MVP baseline)            | `090e7b4`–`04d4109` |

## 0.0.127 — Workout routes read apart from posts

- The app reads a route from either place (`docs/specifications/contracts/workout-routes.md`, sections 5 and 6 step 1).
  A route inside the post is used as before. A post with `workout.hasRoute` and none inside reads
  `posts/{id}/private/route` from the server, once per post and member, when its card is first built
  (`UserPostRepository.fetchRoute`, `PostRoutesViewModel`). Kept in memory only; cleared when the account changes.
  Refused, offline or missing: the post without map, splits or climb. `hasRoute` is never sent or queued.
- Nothing changes until the API and rules of the contract's later steps are out. No data, rules or API change here.
- Exercises page: on short phones with the keyboard up the list and the add box now scroll together instead of the list
  shrinking to a sliver, and a line just added is scrolled into view.
- Near you: Retry while results show and the server can't be reached no longer leaves them loading for ever.
- Website counterpart: 0.99.16 (reads routes from both places). Tests: `test/ui/post_route_test.dart`.

## 0.0.126 — Near you, workout map and workout form

- Privacy: "Hide your start and finish" now saves only the longest unbroken stretch of the route that stays outside a
  circle around each true end (`domain/models/route_privacy.dart`): 200 m plus a secret offset of up to 75 m from a
  50 m grid cell, so the cut doesn't give the spot away. Under 100 m left, the post has no route (a short one was
  posted whole before). Time, distance, pace, splits and climb on the workout are computed as before; a post without a
  route shows no splits. Posts already shared don't change. The website records no routes.
- Privacy: a recording stayed on the phone through sign-out and showed to the next account. It is now discarded, and the
  GPS stopped, whenever the signed-in account changes or signs out. Sign out asks first ("Sign out and delete your
  recording?"), once for the recording and anything unsent.
- Discover has "Near you" under the search chips: communities to join, teams to follow and athletes to follow around
  the device's city, a chosen city or ZIP code, or the profile's Location (`docs/specifications/contracts/near-you.md`).
- The app asks for location permission once, on Home, after the notification offer. It never asks by itself again.
- Settings > Privacy has "Suggest me to players nearby", off at first (`users/{uid}.suggestNearby`, written by the API).
- The chosen city, distance and mode are kept on the device per account and cleared at sign-out. The position is
  rounded to two decimals, sent once to `POST /v1/places/nearest` and not kept.
- `LocationService` gained a no-prompt permission check and a one-shot coarse reading.
- Needs the API with the "Near you" endpoints; with an older API the section is hidden.
- Near you's own reads never move an unfinished account; only "Finish setting up" does.
- Workout map: full-screen map while recording, a status pill and a floating stats card; route line with casing and
  glow, mile or km markers (live recording only), start dot and finish flag; sharp tiles on dense screens and a
  light or dark colour filter (`ui/groups/widgets/osm_tiles.dart`, `ui/workouts/widgets/route_map_layers.dart`).
  Route maps in posts and the meeting-place map use the same tiles. Website: route maps in workout posts (0.99.15).
- Workout form (`docs/specifications/contracts/workout-form.md`): the type is a drop-down, and "Add exercises" opens an
  Exercises page with one add box above the keyboard, suggestions and a line per exercise, in both composers. Website: 0.99.15.
- Editing a workout post no longer offers workout fields (the edit never sent them and the API refuses the change):
  the workout shows read-only, as on the post. Words, photos, links and the tag stay editable.

## 0.0.125 — Teams tab cards

- `TeamCard` (`ui/teams/widgets/team_card.dart`) replaces the Teams tab's thin cover rows: a 104 px cover
  (`CoverStrip.height`), the initials over its edge, the role, then the whole name, kind, city and member count.
  Two across from 600 px wide.
- A community's linked teams sit inside its card, folded behind an "N teams" row (folded at first, whatever
  the number; before, three or fewer showed loose under the card).
- Discover's Jump in options are outlined buttons, as the website's.
- Home's + menu has "Record a workout" (phones only, so no website counterpart); during a recording it shows its clock.
- The Flutter tests run on Linux: the test font helper looped forever there, which hung GitHub's `analyze-and-test` on
  every run. That check now also stops after 30 minutes.
- No data, rules or API change. Website: 0.99.14. Tests: `test/ui/cover_cards_screens_test.dart`, `test/ui/teams_h4_test.dart`.

## 0.0.124 — Two sign-out gaps

- Signing out without a connection: the phone notes that it still has to unregister from push and does it when the connection returns or at the next start with nobody signed in (`UnregisterRetry`, `finishUnregister`). Someone signing in first takes the phone over. A registration waits for an unregister in progress, and one that finishes after a sign-out is undone.
- A post or comment on its first way out counts as unsent: signing out asks, and once confirmed it isn't saved to go out later.
- Profile photo and name: at launch the app copied what the phone remembered onto the profile, undoing a change made on the website or another phone (the old photo's file is deleted, so the profile showed initials). It now reads the current ones first, and writes nothing if it can't. Test: `test/data/profile_photo_fresh_test.dart`.
- Tests: `test/data/unregister_retry_test.dart`, `test/data/sign_out_unsent_test.dart`. No API, rules or function changes.

## 0.0.123 — Sign out with unsent items

- Signing out with anything still waiting or not sent asks first; agreeing
  deletes that account's queue and attachment files, including one being
  sent. Deleting the account clears them too. A lost session keeps them.
- The shared confirm dialog scrolls, so it fits at large text.
- A follow list search that returns the most it can (50) says so.
- No data, rules, function or API changes. A new file in the app's outbox
  folder, `discarded.json`, notes what couldn't be removed until next start.

Signing out stops this phone's notifications again: `NotificationRepository` sat below `AuthRepository` in `firebaseProviders`, so the look-up before sign-out failed and was only logged. Test: `test/config/provider_order_test.dart`. It also unregisters a registration made by an earlier launch (`test/data/unregister_earlier_launch_test.dart`). Reactions aren't offered in a blocked chat or on a request not accepted or declined; follow list questions use the website's words.

## 0.0.122 — Followers and following lists

- Followers and Following open a two-tab list from any profile you may see,
  with the people you follow first, search, paging and Follow buttons.
- "Followed by" under a player's name; the private profile notice names the
  lists and says when a request is waiting.
- Your own followers can be removed. Teams in your Following list now open
  over it, so back returns there.
- `/players/:uid/followers` and `/following` (the website's addresses) open
  the same lists.
- Needs API 0.69.0. No data, rules or function changes. On an older server
  "Followed by" stays hidden and the lists show "This list isn't available."

## 0.0.121 — Own profile over another page

Opening your own profile over a full-screen page (your name on a post, a comment, a chat) redirected `/people/:me` to the Profile tab, which pushed a second copy of the tab shell under the same page keys: one copy went blank on the way back. `/people/:me` now shows your profile over the page, with a back arrow at every width. The same double shell is gone from a member opened from a team page over another page, a tournament organizer's Message button (both use `openPage`) and team links in messages (`pushTeamRoute`). Tests: `test/routing/own_profile_over_test.dart`. No data, rules or function changes.

## 0.0.120 — Chat: instant send and receipts

**Instant send** (direct messages, groups, team rooms; meeting chat unchanged): Send clears the composer and shows the message at once; the offline queue saves it on the device and sends it in order per conversation. The keyboard stays open. A refused message stays in the thread with a red "!" to retry, and can be deleted.

**Queue:** each conversation and team room sends on its own, in order, at most four at once; posts and comments still go one at a time. A network failure starts nothing new until the connection is found again. An accepted message that never appears in its thread (word filter, or deleted since) is let go once its loaded thread has had 30 seconds online to show it.

**Receipts** (one-to-one): the time and, on your own, a clock, one tick (sent), two (delivered), two blue (read) are always the bottom line of the bubble; under a photo or file with no text they sit just below it. New "Send read receipts" switch per one-to-one chat. The app marks every read through the API and reports delivery for one-to-one chats with `POST /v1/conversations/:id/received`. Needs the matching API (`received`, `read-receipts`, `deliveredAt`); against an older one, ticks stay at one grey unless read. New tokens `receiptRead` and `receiptReadOnAccent`.

**Groups** (and tournament chats): no ticks and no delivery reports; groups always show reads. The time stays beside the name, and a clock sits under your message while it goes. "Seen by N" / "Seen by everyone" under your newest message opens a card listing who has seen it, live; people blocked either way are neither listed nor counted.

**Size:** the time and ticks are two thirds of the message text (10 beside 15) and follow the text size, in one-to-one footers and beside the name in groups and team rooms; meeting chat is as before. A long day heading wraps at large text instead of overflowing.

Chat screenshots on synthetic data: `apps/mobile/test/screenshots/chats_test.dart` (opt-in).

## 0.0.119 — Playbook hardening (security review L2/L3a/L4)

Branch `fix/playbook-app-hardening`. **L2:** `Play.maxArrows` (100, the rule limit) stops `addArrow` with a note ("That's the most arrows a play holds…"); cuts above `Play.maxArrowPoints` (200, the API limit) are thinned with `Play.decimate`, ends kept; the details dialog caps name at `Play.maxName` (100) and notes at `Play.maxNotes` (5000), matching `playLimits` and the rules. **L3a:** `PlayEditorViewModel` counts edits and a finished save clears `dirty` only if nothing changed while it was in flight. **L4:** `Play.fromMap` skips malformed elements, arrows, steps and drawings; wrong-typed name, notes or updatedBy fall back to defaults; `Play.tryFromMap` drops an unreadable doc so `watchPlays` keeps the rest. **L7 (parity with the website's `cleanPlay`):** stored plays are repaired on read, not coerced: points clamped to the field and thinned (200 for arrows and strokes, 48 for step paths), a bad point drops only itself, unknown kinds or colours and bad or duplicate ids drop the entry, labels cut to 20, step notes to 200, name and notes to 100 and 5000, lists capped (100 elements, arrows and strokes; 30 steps); the per-entry `fromMap` factories became `tryParse`. **Pen colours:** below 600 dp they get their own row under the tools (setup and step toolbars); from 600 dp they sit right after the Pen (QA D1: at 600 dp they ran off the edge). Tests: `test/ui/play_hardening_test.dart` (16), `test/domain/play_repair_test.dart` (16), `test/ui/play_hardening_qa_test.dart` (QA, 53). Update-gate goldens regenerated for the version. No data, rules or function changes.

## 0.0.118 — iOS privacy manifest

`ios/Runner/PrivacyInfo.xcprivacy` added to the Runner target's resources (store kit §7 item 4). No tracking, no tracking domains; collected data types match the App Privacy answers in `docs/store/submission.md` §3 (name, email, phone, physical address, other (birth date, gender), photos or videos, messages, other user content, precise location, fitness, user ID, device ID, crash data), all linked to the user, App Functionality only. Accessed API: UserDefaults (CA92.1, the app's own settings through `shared_preferences`); plugins and the Flutter engine declare their own. Add Payment info when payments go live. Not yet built: verify on the Mac mini with Xcode's privacy report (Product > Archive > Generate Privacy Report). Update-gate goldens regenerated for the version.

## 0.0.117 — Playbook: one editor for plays and the whiteboard

The playbook's Plays | Whiteboard switch is gone (owner, 2026-12-24). The play editor has a Pen (white, ink, turf, amber) beside the pieces, arrows and erase; it works on the setup and on any step, and strokes stay on the field (whole-play `drawings`) while pieces animate. Undo, redo and Clear cover strokes. "Blank field" (`Routes.blankField`, `/teams/:id/plays/new?board=1`) opens an empty field with the Pen, for every member; admins also get "New play". Members who can't edit plays draw, add steps and play back locally but never save (`PlayEditorViewModel.canSave`). Old `kind: whiteboard` docs open as plays and save back without `kind`, so they can take steps. `/whiteboards/new` and `/whiteboards/:id` redirect to the editor, with the ids re-encoded so an id holding "/" or "?" stays one play id. Update-gate goldens regenerated for the version. Whiteboard view model, screen and canvas removed; their tests ported to `play_editor_pen_test.dart`, `play_editor_unified_test.dart`, `whiteboard_redirect_test.dart`. No data, rules or function changes.

## 0.0.116 — Team chat rooms switch in place

Branch `fix/chat-switch-in-place`. Owner's phone recording (2026-12-16): picking another room from the room panel slid
the panel away over the old room while the new room slid in from the right on top of it (both rooms on screen for about
0.2 s). Rooms now switch in place, Discord/Slack style: the new `TeamChatFrame` (keyed by team, in
`chat_room_screen.dart`) owns the room list, the phone panel and the wide split view; the room under it is keyed by
room. A pick uses go_router `replace` (same page, no page transition) instead of `pushReplacement`, then closes the
panel over the new room. Back still goes to the team's chat list, then Chats. On wide windows a pick no longer slides
the whole page either. `ChatListButton` takes an optional `onPressed`; `ChatRoomView` lost its `drawer` parameter.
App only (the website has no room panel). Tests: `test/routing/chat_switch_in_place_test.dart` (fails on the old code
with both rooms mid-switch). `update_gate_test` goldens regenerated for the version text.

## 0.0.115 — FMT1 re-publish warning

Branch `fix/fmt1-republish-warning-app`. The host's "Regenerate the schedule?" confirm (hosted tournament, Schedule tab)
now adds "This division will switch to the new format for N teams: ..." when a fresh generation would differ in shape
from the published games (6, 10 and 16 team pool play). The group tournament editor's "Publish a new schedule?" confirm
adds the same sentence for those formats. Wording from `lib/domain/tournament_engine/format_switch.dart`. Web counterpart
in parallel (same wording). Tests: `test/ui/tournaments/republish_warning_test.dart`. `update_gate_test` goldens
regenerated for the version text.

## 0.0.114 — FMT1 tournament formats (engine)

Branch `feature/fmt1-formats` (owner decisions 2026-12-15, `docs/specifications/tournament-formats-research.md`).
Shared tournament engine only (`generator.dart`, mirrored in `packages/shared/src/tournament_engine.ts`);
no schema, rules or UI change. Pool play with a placement bracket now has formats for three field sizes:
6 teams (one pool of 6, then semifinals, final, 3rd place and 5th v 6th), 10 teams (two pools of 5,
four crossovers, only A1 and B1 wait, 8-slot bracket, crossover losers play 7th to 10th) and 16 teams
(four pools of 4, pool winners wait, four crossovers for the other quarterfinal places, a game for every
place 1 to 16). 8 and 12 teams and every other team count are byte-identical to before (pinned in
`fixtures/tournament_engine/format_baseline.json`); generated or seeded events never change. Web counterpart: web 0.99.3 (shared engine). Tests:
`test/domain/tournament_formats_fmt1_test.dart`, `packages/shared/test/tournament_formats_fmt1.test.ts`.

## 0.0.113 — HF1 design fixes (app)

Branch `fix/hf1-app-design` (owner approved 2026-12-15). App only; no web, API, rules or data change.
Team-post hero text left-aligned (S1); post bodies 16 sp via `AppText.body` (S2); card padding and
emoji sizes from tokens (`AppSpace.postCard`, `AppEmoji`; S3); Home "Couldn't load posts." is the
shared `ErrorState` with a live region (S4); feed and reactors-sheet errors say "You're offline.
Check your connection and try again." when offline (S7); new `AppColors.borderStrong` (light
#86868E, dark #71717A, 3:1 outline) on the reaction picker and comment pill (S9; needs a
`tokens.json` entry for token parity); Needs you list grows with text size (N11); the retired
`likedBy` is no longer read anywhere (M2: counts come from `reactionCounts`, "mine" from the
reactions controller). Website counterpart: parallel web HF1 lane. Tests:
`test/ui/hf1_app_design_test.dart`, `test/ui/home_feed_error_test.dart`.

## 0.0.112 — No Hylite fee wording on official hosts' events (app)

Branch `fix/pay3-app-wording` (PAY3, owner approved 2026-12-15; API 0.66.2 already merged). App only.
When the event's host is Hylite's own official organization, the pay sheet says "Includes $1.80 card
processing fee." (feeCents 0), the refund note says only the card processing fee isn't refunded, and
the host form, payout card and team settings show only Stripe's card fee (display only, from the
host team's `official`; the server enforces). Other hosts unchanged. Website counterpart: parallel
web lane, same sentence. Tests: `test/ui/payments_test.dart`.

## 0.0.111 — Home at large text sizes (app)

Branch `fix/fx3-home-header-text-scale` (FX3, P2 accessibility). App only; no web, API, rules or data
change. "Posting to ..." in the Home composer is a Wrap, and the "Get started" steps put their action
under the label above 130% text, so nothing overflows at 320, 360 and 430 wide up to 300% text. Text
is never clamped. Tests: `test/ui/home_header_text_scale_test.dart`.

## 0.0.110 — Hold and slide to react; Home comments in a sheet (app)

Branch `feature/reactions-drag-comments-app` (owner approved 2026-12-12). Website counterparts:
the reactions bar and the comments on a post's page (parallel web lane). No backend, rules, index or
schema change.

- **Reactions, LinkedIn style:** press and hold Like (medium haptic) and the bar opens; slide along
  it without lifting. The emoji under the finger grows and is highlighted, with a selection tick each
  time it changes. Lift on an emoji to react with it (lifting on your current one takes it back);
  lift anywhere else after sliding over the bar and it closes with no change. Lifting without ever
  sliding onto the bar leaves it open to tap an emoji (outside or Back closes it), so every reaction
  has a non-drag way to be picked. Tap still gives or removes 👍. The bar is an overlay of `ReactionHold` (not a route), so the finger that opened it
  keeps driving it; it is above the button, or below it near the top of the screen. Screen readers
  keep their long-press action, which opens a bar to tap, and the per-reaction custom actions.
  The same button is on posts, team posts and comments.
- **Home comments sheet:** on Home, the Comment button and "N comments" on a card open the comments
  in a draggable sheet (opens at 75%, drags to full height, closes with back or a swipe down)
  instead of the post page; the rest of the card still opens the post. User posts get the page's
  comments, reactions, replies ("Replying to X"), edit and delete with Undo; team posts (members) get
  the team thread. New: Retry when comments fail to load, an offline strip, and the unsent comment is
  kept per post while Home is open (`CommentDrafts`, in memory only). Home team cards gain a Comment
  button for members, as on the team's page. Other feeds are unchanged.
- **Shared code:** the post page's comment handling moved to `PostCommentsHandler`,
  `PostCommentsList` and `CommentComposer` (`post_comments_panel.dart`) and `CommentTile` to
  `comment_tile.dart`; the page and the sheet use the same code. `PostDetailViewModel.retryComments`
  and `TeamPostCommentsViewModel.retry` re-listen after a failure.

Review fixes (same version): the hold keeps the item it began on (a comment inserted above can no
longer take the reaction) and ends if the button is reused for another; the hovered emoji has an
accent ring; team-post comments hide blocked people (both directions) in Home's sheet and the team
page's; both sheets use one composer (hint "Add a comment…", send off when empty, 48 dp cancel and
delete buttons); a comment just sent scrolls into view; the sheet has a 1 px border and the theme's
sheet shape; comment drafts are tested to vanish at sign-out.

## 0.0.109 — No Repost button on posts that can't be reposted (app)

Branch `feature/ui-pages-repost`. Website counterpart: `PostActions.tsx` (parallel lane).

- The Repost button is left out, not shown disabled, on your own posts, posts from private
  profiles (unless you already reposted, so you can still undo) and posts with no original to
  repost. The other footer buttons stay evenly spread. Team and score posts never had one.

## 0.0.108 — Design review and security fixes for reactions and post cards (app)

Branch `feature/home-feed-reactions` (owner approved 2026-12-11; website counterpart in the same batch).

- Team post state carries `canListReactors`; when false the reactions count shows but doesn't
  open "who reacted" (missing means true, for an older API).
- Large text (150% and over): post counts, reaction count, team post header and Teams cover
  subtitles wrap to two lines instead of cutting off.
- "Tap to retry" on a failed photo is easier to read in dark mode; the Repost button's spoken
  label now starts with the word on screen; "who reacted" spinners are labelled.
- Team headlines use Barlow Condensed 800; the comments-only fallback button is 48 dp; the
  unused `FeedItemCard` is removed; long post text is measured once, not on every rebuild.

## 0.0.107 — Single Home feed, reactions, post cards, cover cards (app, web 0.96.0, API 0.66.0)

Branch `feature/home-feed-reactions` (owner, 2026-12-09). Contracts in
`docs/specifications/contracts/reactions-and-home-feed.md`, `post-card-redesign.md` and `cover-cards.md`.

- Data: reactions are one document per person under `posts/{id}/reactions`, team posts and both
  kinds of comment; totals `reactionCounts`/`reactionCount` on the parent, written only by the
  API. Rules deny client access to reactions and to the totals and `likedBy`. `likedBy` stays
  (👍 reactors only) for older builds. Indexes: collection-group `posts(public, createdAt)`,
  `posts(private, createdAt)`, `reactions(type, createdAt)` and a `reactions.uid` override.
- Functions: `postReactionWritten`, `commentReactionWritten`, `teamPostReactionWritten`,
  `teamPostCommentReactionWritten` replace `postLiked`/`commentLiked`; `reactionPushes` (TTL on
  `expireAt`) limits repeat notices; account deletion removes a person's reactions;
  `teamPostCommentRemoved` cleans up comment reactions. `scripts/backfill-reactions.ts` turns
  likes into 👍 (run on dev 2026-12-11: 4 reactions on 3 posts).
- App: one Home list with suggested posts; reaction button, picker and "who reacted" sheet;
  post card tokens, photo grid and gallery; floating player cards and team cards; cover strips
  on Discover, search and Teams.

## 0.0.106 — Dev and prod app flavors with the new IDs app.hylite / app.hylite.dev (app)

Merges the held Sprint 5 flavor work (FLV1 iOS schemes and xcconfigs, AND1 Android flavors and
release signing) and moves both apps to new identifiers (owner, 2026-12-05).

- iOS: bundle IDs `app.hylite` (prod, and the unflavored configurations) and `app.hylite.dev`
  (dev); RunnerTests `app.hylite.RunnerTests` / `app.hylite.dev.RunnerTests`. `APP_DISPLAY_NAME`
  is "Hylite" / "Hylite Dev" in the xcconfigs; Info.plist must read it (owner step).
- Android: `applicationId` `app.hylite` with the dev flavor suffix `.dev`; labels "Hylite" /
  "Hylite Dev". The Kotlin namespace stays `com.brianrhonea.frisbee_app` (internal only).
  Release builds refuse to sign without the upload key (AND1).
- `firebase_options.dart`: bundle IDs per environment (fixes the prod/dev swap a merge
  produced); the new Firebase app IDs are TODOs for the owner.
- Play Store link (update screen) and the map tile identifier use `app.hylite`.
- Website universal links (`apple-app-site-association`, `assetlinks.json` in apps/web and
  firebase/hosting) list app.hylite, app.hylite.dev and the old ID until the old app is retired.
- Codemagic and the Mac mini release script build with `--flavor`; both new App Store records
  are placeholders until the owner creates them.
- Not taken from the held branch (owner): the call foreground service and chat predictive back.

## 0.0.105 — Cover saves use the cover-only route; user cache cleared at launch (app)

Counterpart: web-developer's website switch to the same route. Backend: API 0.65.0 `PUT /v1/teams/:teamId/cover`.

- Security P2-1: `TeamRepository.setCoverPreset` sends `PUT /v1/teams/:id/cover` with the body `{coverPreset: id | null}` and nothing else (no `toEditableMap`), so a cover change can no longer rewrite the name or other details. With `use_api_membership` off it writes only `coverPreset` to the team and its listing in one batch, as before.
- Security A-1: `UserCacheGuard` (`lib/data/services/user_cache_guard.dart`, used by `FrisbeeApp._onAuth`) clears every user's `JsonCache` data except the signed-in uid on the first resolved auth state of each launch (all of it when signed out), and again on later changes. `JsonCache.clearUsers({String? except})` added.
- Tests: `test/data/cover_qa_test.dart` (QA's, expectations moved to the new route), `test/data/cover_route_test.dart`, `test/data/user_cache_guard_test.dart`, `clearUsers(except:)` in `test/data/json_cache_test.dart`.

## 0.0.104 — Cover designs: pick a ready-made cover (app)

Counterpart: `feature/cover-picker-web` (the website's picker). Backend: API 0.60.0-0.63.0 (field `coverPreset`), packages/shared/src/covers.ts.

- Dart port of the shared cover list: `lib/domain/models/cover_presets.dart` (26 designs in picker order with group and fallback colour, the frozen `defaultCoverPool`, `defaultCoverPreset(docId)` FNV-1a, `effectiveCover`, Storage path and URL helpers). `test/shared_fixtures/cover_presets_fixtures_test.dart` reads `packages/shared/fixtures/cover_presets/cases.json` (read only) so any drift from the TypeScript side fails CI.
- Drawing: `CoverHeader` takes `cover` (a photo or a design). Profiles, teams, groups and clubs draw the photo, else the chosen design, else the default design for the uid or team id (replacing the old accent band with initials on profiles). Designs are `CoverArt`: the Storage picture (`covers/v1/<id>.webp`, `.thumb.webp` for small uses) over the design's fallback colour, which is all that shows while loading or offline. The bucket comes from the Firebase options through `Provider<CoverBucket?>` (`lib/config/dependencies.dart`). No small card draws a cover today, so only the picker uses thumbnails.
- Editing: the profile's "Change cover" menu (in edit mode) gains "Choose a design" and "Remove cover" (when a photo or design is set). Teams, groups and clubs get a "Change cover" button on the header for people with manageTeam (`TeamHomeViewModel.canEditCover`): "Choose a design" and "Remove cover". Teams have no cover photo.
- Saving: profile design through `PUT /v1/me/identity {coverPreset}` (`ProfileRepository.setCoverPreset`; direct write with `headerUrl` deleted when `use_api_profiles` is off); a header photo write (`setHeader`) now also deletes `coverPreset` (the rules refuse both). Team design through `PATCH /v1/teams/:id` with the edit fields plus `coverPreset` (`TeamRepository.setCoverPreset`), never part of `toEditableMap`. `Team` and `TeamListing` carry `coverPreset` (listing `sameAs`, `toMap` only when set).
- Optimistic: the choice shows at once and is undone with the usual error snackbar if saving fails.
- Tests: `test/domain/cover_presets_test.dart`, `test/shared_fixtures/cover_presets_fixtures_test.dart`, `test/ui/profile_cover_design_test.dart`, `test/ui/team_cover_design_test.dart`, `test/ui/core/cover_picker_test.dart` (goldens `cover_picker.*`, `cover_header_design.*`).

## 0.0.103 — Speed: API warm-up and Discover shows last data first (app)

Counterpart: the website's speed lane (same warm-up and show-last-data behaviour).

- Warm-up: `ApiWarmUp` (`lib/data/services/api_warm_up.dart`) fires one unauthenticated `GET {API_BASE_URL}/health` at the very start of `main()` (before Firebase), fire-and-forget, 5 s timeout, errors ignored, skipped without `API_BASE_URL`. It fires again when the app returns to the foreground after more than 5 minutes in the background.
- Show last data first: `JsonCache` (`lib/data/services/json_cache.dart`) keeps the last good public events and tournament spots as JSON in the app support folder (`cache/public/`). Discover shows them at once, then the fresh answer replaces them; a failed read keeps the cached list. Entries older than 7 days, from the future, of another format or damaged are deleted and ignored. Events already over are dropped from the cached list.
- User-specific entries (none yet) would go under `cache/users/<uid>/` and are all removed when the user signs out, deletes their account or another account signs in (`FrisbeeApp._onAuth`).
- Home and Schedule read Firestore, which already keeps its own on-device copy and answers from it first, so they are unchanged.
- Tests: `test/data/json_cache_test.dart`, `test/data/api_warm_up_test.dart`, `test/data/discover_cache_test.dart`, cached-first cases in `test/ui/discover_public_test.dart`.

## 0.0.102 — Host an event Option A, hidden host display, Hylite rename (app)

Counterparts: web 0.91.0 `HostEvent` (host an event), API 0.62.0 (hidden official organization), the website and shared-package rename tasks.

- Host an event (Option A, as the website): "What are you hosting?" is three full-width horizontal cards of equal height (min 84; icon tile 44, name, one-line description, radio); at 720 px and wider they sit side by side. "Host as" is one row (mark, name, subtitle, Change); the default host is the first official one, else the first team by name, else the first, and the last pick is remembered under `stall10.hostAs` when still valid. Change opens a modal bottom sheet (Host as, close button) with radio rows: official hosts first in an accent box headed HYLITE STAFF with the verified check, then Teams, Schools and clubs, Communities; empty groups are hidden and picking closes it. Continue is pinned at the bottom and opens the same form route with the host and type. Who can host (Manage events) and the loading, error and empty states are unchanged. The old "Who can host" card and "Or start a new host" are gone, as on the website.
- Hidden host: `HostedTournament.hostHidden` (from `tournaments/{id}.hostHidden`, read only). The event page shows the host's name and the verified badge as plain text with no link to the team page, and the news tab's byline no longer opens it. The host-team read already fails quietly for non-members.
- M2 (security): `Team.hidden` (from `teams/{id}.hidden`). The hidden organization is left out of the published profile summary, the search tags and the profile screen's public teams list; the Teams tab still lists it for its members.
- Rename: every user-visible "Stall 10" is now "Hylite" (guides, payment copy, the payment sheet's merchant name default, the calendar subscription name, the 18+ message, the online-payment earnings label). Kept: package name, identifiers, prefs keys (`stall10.hostAs`), bundle ids, URLs, domains, emails, the `stall10://` scheme, the iCalendar PRODID and historical entries. The payment notes follow packages/shared: `paidOnlineNote` is "Paid online through Hylite", `isPaidOnlineNote` and `isRefundedNote` accept it and the old "... through Stall 10" wording (the app writes no notes itself), and `EntryPayment.paidOnline` uses them. Direct (non-API) event saves now send `hostName` and `hostKind` from the host team doc (`copyWith(hostKind:)`), as the rules require. Inventory: `docs/specifications/rename-hylite-inventory-app.md`.
- Tests: `test/ui/host_event_screen_test.dart` (mirrors the website's HostEvent tests, with goldens `host_event.*` and `host_event_sheet.*`), `test/ui/hidden_host_test.dart`, hidden-team cases in `test/ui/player_profile_test.dart`.

## 0.0.101 — Schedule swipe and Sunday weeks, Home Coming up, intro hold (app)

Counterparts: the website's schedule and Home lanes (apps/web, packages/shared `monthGrid`/`weekOf`).

- Schedule: a horizontal swipe changes the period (left next, right previous): on the week's day tiles and content it moves a week, on the month grid and the list it moves a month. It calls the same view-model methods as the arrows, which stay. Only clearly horizontal gestures count (more than 1.5x the vertical travel, and 60 px or 700 px/s); a Listener tracks both axes and a GestureDetector joins the arena, so vertical scrolling, taps and a card's own swipe-to-delete are unaffected. The new period slides in over 200 ms; none with `MediaQuery.disableAnimations`.
- Weeks start on Sunday. `weekOf` and `monthGrid` are Sunday-first and the month header reads S M T W T F S. The week view is the Sunday-to-Saturday week containing the picked day (`weekStart` is derived; no rolling from today); `isCurrentWeek` is the week containing today. Next/previous move 7 days: the picked day becomes today if today is in the new week, otherwise the same weekday. Calendar-date arithmetic, so DST weeks stay 7 dates. Home's weekly view is unchanged.
- Week tiles now use the same 16 px side padding (`AppSpace.pageEdge`) as the Week / Month / List chips, so their edges line up. Tiles are 46.9 px wide at 360 and 41 px at 320 (the 44 px target is met in height at 320); at large text their labels scale down instead of overflowing. The Week accessibility test uses the 44 px guideline (`expectAccessible(minTap44:)`); the other screens keep 48.
- Home Coming up: `HomeViewModel.comingUp` is the 3 soonest events that have not ended across team, personal and shared calendars, strictly by start time with the event id as tie-break; no team pinning. Phone and wide use it (wide: the up-next card is the first, the list holds the rest). A tournament-day card takes the first spot, so fewer events follow (3 cards in all) and that tournament's own events are left out. The badge is `comingUpCount`. `nextTeamEvent`, `upcomingEvents` and `upcomingLimit` are removed (no other users).
- Intro (`HyliteIntroGate`): the finished frame is held 1200 ms (`settleHold`) before it counts as played, the fade is 350 ms, the reduced-motion hold is 1500 ms (no fade). A tap during the animation jumps to the end and holds 400 ms (`skipHold`); a tap during a hold leaves at once. Still waits for `isReady`; `maxWait` stays 6 s (1.4 + 1.2 + 0.35 s fits well inside).
- Tests: `test/ui/schedule_swipe_test.dart`, `test/ui/home_coming_up_test.dart`, updated `schedule_month_test`, `home_test`, `hylite_intro_test`; goldens `schedule_h2_*`, `home_h1`, `update_required` regenerated.

## 0.0.100 — Theme: Light and Dark only (app)

Counterpart: the website's two-choice theme task (apps/web).

- The "System" theme choice is gone. Settings > General shows only Light and Dark. `MaterialApp.themeMode` is never `ThemeMode.system`.
- `ThemeRepositoryPrefs.load` (key `themeMode` unchanged): with no saved value, a legacy `system` or an invalid value, it resolves once from `PlatformDispatcher.instance.platformBrightness` (injectable as `platformBrightness`) and saves `light` or `dark`. After that only the saved choice counts, so a later device change does not change the app. `setThemeMode(ThemeMode.system)` is ignored.
- Tests: `test/data/theme_repository_test.dart` (rewritten), `test/ui/theme_choice_test.dart`; `FakeThemeRepository` starts at light; goldens `settings_h9` and `update_required` regenerated (the latter shows the version).

## 0.0.99 — Profile header redesign, in-place editing, cover crop, photo viewer (app)

Counterpart: the website's profile header task (apps/web), built to the same spec.

- Header: the profile photo is 120 px and overlaps the cover's lower edge by half (60 px), with a 4 px page-colour ring and a 6 px gap before the name row. The three `SummaryTiles` (Posts / Followers / Following) are replaced by one `CompactStats` card (value 17 bold, label 11 muted, hairline dividers, border, radius 14, 44 px cells) right-aligned on the name row; it drops below the name at 200% text or when the name would get under 96 px. Followers and Following still open Routes.following on your own profile. The tabs stay `SegmentedTabs`.
- `CoverHeader` (all covers: profile, team, group, community): the cover is 3:1 of its width, at most 220 px tall (`BoxFit.cover`, centred, so a wider cover trims top and bottom); new `avatarOverlap`, `avatarGap`, `trailing`, `coverAction`, `avatarBadge` and `body` slots. The avatar is part of the stack's hit area now, so the whole photo can be tapped.
- Editing in place: Edit profile no longer opens `EditProfileDialog` (removed). `PlayerProfileViewModel` owns the draft (`startEditing`, `edit`, `discardEditing`, `saveEdit`, `fieldErrors`, `saveError`; draft and checks in `ProfileEditForm`). Name saves through `AuthRepository.updateDisplayName` (as Settings did); bio, location (hometown), pronouns, school, playing since and throwing hand save through `ProfileRepository.saveDetails` with the visibility settings kept. The username is shown read-only (claimed once). Playing-since outside 1960..this year is now an inline error (it was silently dropped). Cancel and Back ask before discarding unsaved edits. Photo changes still save immediately.
- Cover crop: every cover pick opens a full-screen 3:1 crop (`CoverCropScreen`, `CoverCropViewModel`, `lib/utils/cover_crop.dart`): drag, pinch or slider zoom (min fills the frame, max 4x), a shaded band and guide lines for the 5.5:1 centred strip the desktop shows, a blurry-photo warning when the crop is under 1500 px wide. The output is exactly 1500x500 JPEG q85, cropped off the UI isolate (`compute`), photos shrunk to 3000 px first, EXIF orientation applied. It uploads through the existing `ProfileRepository.uploadImage` as `cover.jpg` (storage path and fields unchanged). The picker no longer pre-shrinks a header to 1920 px (`pickPostImages(compress: false)`). Only the profile header has a cover upload in the app today; team, group and community covers can't be uploaded from the app, and will use the same screen when they can.
- Photo viewer: tapping a profile photo (anyone's, when they have one) opens `PhotoViewer` (dark `media` backdrop, pinch up to 4x, double-tap, swipe down or X to close, Hero from the avatar, "Profile photo of {name}"). While editing, tapping the photo offers Change photo instead. Profile photos are already saved up to 1920 px (the post-photo compressor); nothing to change.
- Tests: `test/utils/cover_crop_test.dart`, `test/ui/core/{cover_crop,compact_stats,photo_viewer,cover_header}_test.dart`, `test/ui/profile_edit_test.dart`, `test/ui/profile_header_test.dart` (goldens `profile_header.*`, `profile_edit.*`, `cover_crop.*`), updated `q_app`, `q5_app`, `q6_app`, `social_test`, `profile_images_test`; goldens regenerated.

## 0.0.98 — Tournament dashboard: QA fixes and parity decisions (app)

- Respond once: an invite the header answers shows as a team strip ("Invited", "{Division} · Reply by …", or "Invite expired") with no second Respond; another open invite keeps a Respond link. Invites no longer render the old entry card on the viewer dashboards.
- Team strip: eyebrow "Your team" with the name below; links Captains chat (only in the Captains' channel), Message organizers (the team's private thread, captains of an entered team only), Roster and Withdraw. The live strip shows Report score or Confirm score to captains only (disabled with the reasons), never to others.
- Registration dashboard: no tags row; About says who can play (and a league's season); tiles First game ("Start time to come" when unset), Format (with "Games to N" / "Games N min, timed"), Registration closes (or Closed) and, for events that take teams, Roster ("At least N players"); divisions show "N on the waitlist" (events for players: "Up to N teams · rosters of M+"); the checklist is "{Team}'s checklist" with Roster named and Captains and one action (Name your roster / Edit roster); key dates highlight the next one; Latest from the host has loading and error states; Where, Fields & info and Director hide when empty.
- Live dashboard: Up next shows "Time to come" for untimed games and bolds only the viewer's team; the standings card is titled with the pool; Scores & posts rows open the game; Fields & info hides when empty.
- Host Manage: status pill "Registration open · closes Mon, Jan 4"; activity texts ("applied to {Division}", "named their roster (n players)", "accepted your invite") and an empty text; "Rosters ready" is left out for mixed events. Live: Edit on a live game row, "Full schedule", "No games yet.", the next-step card always says "Available when pools are final.", and a Scores & posts card ("Final scores post automatically.", "Your last update: …" or "No updates yet.").
- Score posts: the host team page hides every `kind: "score"` post, even with a malformed score map; a score missing a team name reads as its plain body text; score links carry `?host=` when the tournament key matches.
- Clock: Discover and the event page look at the live gate every minute (only while on screen), so LIVE appears at the first game's time without a rebuild. Home's day card already did.
- View model: `newsLoaded` / `newsError`; `TeamPost.kind`, `isScoreKind`, `scoreRow`.
- Notification taps: a tapped calendar invite (`/settings/calendar`) used to be built by `go` as Settings > Calendars, two full-screen pages with no tab bar beneath, so back ended on Settings with nowhere to go. `openFromOutside` now pushes it over Schedule, and any link whose `go` stack has no tab beneath it (`/settings/follow-requests`, `/guidelines`) over Home; a film (`/team-videos/:team/:id`) over the team's videos. Tests in `test/routing/notification_navigation_test.dart`.

## 0.0.97 — Tournament dashboard wave 4: live dashboard, host Manage tab (app)

- D2, viewer live dashboard: once an event is live (status live and the first game's time has come) a viewer's first tab is "Live" (it was Overview): the user's team strip (Next game, Report score, Captains chat, Our games), Live now (cards in a row are as tall as the tallest, long names stop at two lines; "No games live right now"), Scores & posts (score posts and the host's posts, newest first, All news), Up next, Standings (the user's pool, else the first) and Fields & info (Directions, director). It reads the selected division (the division chips switch it). Before the first game the viewer still sees the registration dashboard. Report score keeps the existing rule (captains, from the game's start; "This game hasn't started yet."). The page now opens a viewer on this tab instead of Schedule when live. Fees, invites and the player's own signup still show above the cards as before.
- H1, host Manage (registration): organizers get a first "Manage" tab (not once the event is final; they open on it): You're hosting, the stage bar, Close registration (asks first) / Publish and open registration / Reopen registration, Invite teams, Post an update, Format & divisions, counts (Accepted, To review, Waitlist, Rosters ready), Needs you with Accept / Waitlist / Decline on each application (no Accept in a full division, buttons off while a decision is pending), Divisions, Recent activity, Run your event, the captains chat card and Share registration (Copy link). It uses the existing actions only; the old Overview is still the next tab. No fees.
- H2, host Manage (live): from the first game the Manage tab shows round progress, Post an update / Message all captains / Edit schedule, Needs you (scores that differ: Set final score; games with no score 20 minutes after their end: Enter score; each with Message captains), Games this round (Settle / Enter / Edit), Next: seed the bracket and today's counts. Score actions open the existing game sheet, so the live gate, the host check and the locked-score check all still apply.
- View model: keeps every division's games (`gamesIn`, `allGamesLoaded`) and takes a division id for `actionForIn`, `canSetScoreIn`, `liveOfIn` and `slotLabel(among:)`; game ids repeat across divisions. The post-an-update dialog is shared (`postUpdate`) and no longer disposes its text fields while it animates out; the guide's buttons are a shared function (`guideAction`). `TeamStrip.live` gains optional Our games.

## 0.0.96 — Tournament dashboard wave 3: scores under the live gate, score posts, registration dashboard (app)

- G2, scores before a game starts: Report, Confirm and (host) Set final score are disabled with "This game hasn't started yet." until the game's start (its own time, else the event's first game), on the "your game" card and the game sheet. A refusal from the rules (permission-denied) at or just after the start reads the same instead of "You don't have permission". The first final score only moves a scheduled event to live from the first game's time. The app never writes `firstGameAt` (it is server-only); `HostedTournament.copyWith` can carry it but `toMap` still leaves it out. Direct Firestore writes are unchanged.
- G3, score posts: a `kind: "score"` team post shows as a Final tile (`ScorePostTile`) in a tournament's News and on the Home feed; tapping opens the tournament on that game (`/tournaments/:id?division=&game=`). A malformed score is an ordinary text post. The host team's own page leaves score posts out.
- D1, registration dashboard: the Overview tab for viewers (not organizers) before the event is live is a new `HostedTournamentOverview` (own file): "Your team" strip for a team admin with an entered team (status, Captains chat, Roster, Withdraw with confirm; no fee), key details (first game, format, registration closes, roster minimum), Divisions with fill bars, the team's checklist, key dates, the latest three host posts (no score posts) with All news, Where with Directions (maps link), and the director. Cards with no data are left out. Invites to answer, expired invites, fees still owed and a player's own signup stay on the page as before; the guide card and the organizer chats card are not on this view. The organizer's Overview and the live event's Overview are unchanged.
- Fixes in the dashboard components: buttons in a row are as tall as the tallest (Captains chat / Roster); a section's link and the Directions link go under the text at large text sizes instead of overflowing.

## 0.0.95 — Tournament dashboard wave 2: one action on every tab, nothing live before the first game (app)

- Dart ports of the shared contracts, tested on the same JSON vectors as the TypeScript side: the live gate (`effectiveFirstGameAt`, `isTournamentLive`, `gameStartAt`, `canScoreGame`, `firstGameAtOf`, `GroupGame.inLiveWindow` with `fallbackStart` and no early window), score posts (`isScorePost`, `ScorePostScore`, `TeamPost.score`), and the dashboard selectors (`primaryAction`, `hostStage`, `keyDates`, `divisionFill`, `teamChecklist`, `hostCounts`, `needsYouRegistration`, `needsYouLive`, `roundProgress`, `todayCounts`, `recentActivity`, `nextGameForTeam`, `standingsPick`). `HostedTournament` reads the optional server-kept `firstGameAt`.
- Live gate on screen: Home day cards, Discover (Live now, Coming up, badges, status filter), tournament lists, the event page header and guide, and running-score rows show Live only when the status is live and the first game's time has come (`firstGameAt`, else the start date). Before that the event shows as Scheduled with its date.
- Event page: the F1 `PrimaryActionBar` sits under the event info on every tab, driven by `primaryAction`: Apply with a team, Not able to register (greyed, with the reasons), Reserve a spot, Sign up to play or Respond to invite, with the other open options as secondary buttons. No fee text. The guide card's Apply / Sign up / Respond buttons, the overview's "Your teams" Apply / Reserve / Not-able buttons and the Players tab's Sign up card are removed.

## 0.0.94 — Entry fit: readable and announced (app)

- "Not able to register for this event" is the bold first line, with each reason on its own line below, on the team choice, the blocked page, the event page's greyed button and the invite results. Text on greyed tiles uses the ink tokens at 14 px or more so it stays readable in light and dark; the disabled radio ring is darker. Several teams: each reason starts with the team's name. The greyed button and its reasons are one screen-reader group.
- Under the division chips, when some are disabled: "Division and level must match your team's."
- Team edit shows the division and level as read-only fields (with the contact-support lines) instead of faded dropdowns; the create forms say once, under the fields, "Division and level can't be changed later."
- "Your team wasn't entered" stays 10 seconds with a close button. A league players sign up for shows its League or Youth limit as helper text under Level.

## 0.0.93 — Events save through the API; player-signup league levels (app)

- Creating and editing an event now sends the website's requests (POST /v1/tournaments, PATCH /v1/tournaments/:id) when the API flag is on, so the server opens the divisions, enters the host team and refuses a level change once teams have entered ("Teams have entered <Division>; its level can't change."), which shows in the form. The direct document writes stay as the flag-off fallback. The create answer's `hostEntered: false` shows "Your team wasn't entered: no division fits it."
- A league that players sign up for is at the League or Youth level (`eventLevels`, `eventLevelProblem`): the Level choices are limited, and switching an event to it moves the level to League.
- Per-division saves from the event page (seeds, captains, placements, settings) keep their division and level, so the direct writes still pass the rules.

## 0.0.92 — Division and level fit (app)

- A team can enter an event division only when its division and level both match (in a league, a League-level division takes any level). The rule is `entryFitProblem`, `fittingDivision` and `eventFitProblem` in `hosted_tournament.dart`, mirrored by the shared TypeScript with the vectors in `fixtures/entry_fit`.
- Enter a team: a team that fits no division is greyed with "Not able to register for this event" and why; a fitting team's division chips are locked to divisions it fits; with no fitting team the screen says so. The event page shows a greyed "Not able to register for this event" button instead of Apply.
- Invite a team: a team that doesn't fit the chosen division is greyed with the reason. Invites now call `POST .../entries/:teamId/invite` (hosts no longer get a 403 from the team-admin entry write).
- The host team is entered only in a division it fits; otherwise "Your team wasn't entered: no division fits it." Existing mismatched entries are left as they are.
- A team's level is locked once it exists (as its division was): the edit form's Level is disabled ("To change the level, contact support.") and the create confirmation says neither can be changed.

## 0.0.91 — Sign in showcase (app)

- Sign in step 1 shows four big rotating lines about what you can do in Hylite (community, team, events, pickup) between the lockup and the form, with four story bars under them. Each line stays 3.2 s and loops; tap a bar to jump to that line, tap the text for the next. It pauses while the field has focus, the keyboard is open or the app is in the background; with reduce-motion there is no rotation or animation. Screen readers hear one label with all four lines. Not on step 2, Sign up or the other auth screens.
- With the keyboard open on a phone the showcase is hidden to leave room for the form.
- The sign-in form stays anchored low on phones. No logic, route, API or rules change. The strings are in `auth_showcase.dart`; tests switch the rotation off in `test/flutter_test_config.dart`.

## 0.0.90 — Minimal Sign in and Sign up (app)

- Sign in and Sign up (and the other auth screens: verify email, choose a username, agree to the terms, account check, adults only) drop the big dark panel for a small centred lockup: the solid H, the HYLITE wordmark and one line, "Your ultimate teams, schedule and community in one place.", on the normal light or dark theme. The Slash intro and `HyliteLockup` are unchanged; `HyliteHero` is removed.
- Sign in is two steps: "Sign in" asks for the email or username ("Continue"), then "Welcome back" asks for the password. No account check happens between the steps; errors show only after "Sign in", with the same wording. "Change" and the system Back go back to step 1 with the identifier kept. Google and Apple are two small round icon buttons under "or continue with" on step 1 (same platform rules as before). "New to Hylite? Create an account", Terms and Privacy Policy links at the foot.
- Password managers: one autofill group holds both fields on both steps (the one not shown stays offstage with its value), and a successful sign-in calls `TextInput.finishAutofillContext()`. A password the platform fills in on step 1 lets Continue sign straight in.
- Sign up: same fields, order, validation, 18+ rule and flow; First and Last name now stack, which fixes the overflow at 320 px wide with 200% text.
- No logic, route, API or rules change. New: `auth_header.dart`, `legal_links_row.dart` (`openLegalUrl` is shared with the terms screen).

## 0.0.89 — No duplicate creates (app)

- Id-based duplicate prevention for everything a user creates. Each create now carries one client id for the whole user action (kept across retries, double taps, a lost response and a second tap after success), held in the view model: hosted tournaments (and their divisions and host-team entry), meetings and meeting messages, plays and whiteboards, stats games and tournaments, videos (uploads reuse the id and path), video folders and comments, chat rooms, folders, polls and event shares, team-post comments, calendars, events, teams and community-linked teams, Discord import rooms.
- API creates send the optional `id` (API 0.56.0); a 409 `already_exists` on a replay counts as sent, except team create and linked-team create, where a 409 stays an error.
- Direct Firestore creates write `doc(id)` through `createOnce`: if the rules refuse the replay as an update and the stored document is the caller's own, it counts as done.
- After a create succeeds, a later Save in the same form updates it instead of creating again.
- No rules, schema or API change.

## 0.0.88 — Hylite rebrand (app)

- The app is now called Hylite: new H logo and launcher icons (indigo), the HYLITE wordmark in the top bars, and "Hylite" wherever the app named itself. Package and bundle IDs, domains, Firebase config, the payment sheet's merchant name, the legal pages and the strings shared with the website and API (guides, payment notes, the 18+ message) are unchanged.
- A short intro (the H splits and locks, the wordmark and "Made to stand out" appear, about 1.4 s) plays on every cold start before the first screen. Tap to skip; with reduced motion it shows the finished frame for half a second. It plays over the app, which starts as before.
- Sign in and Sign up show the static Hylite hero instead of the disc-throw animation; the forms are unchanged.
- Launch screens (iOS storyboard, Android launch drawables and the Android 12+ splash) are dark to match the intro's first frame.

## 0.0.87 — Sprint 5

- Team chats opened from Chats stay over the Chats tab: room, then the team's chat list, then Chats, with a slide and parallax; iOS swipe-back follows the finger.
- Offline banner only after a confirmed failure, with a grace period on start and resume; "Can't reach Stall 10 right now" when the phone has a network but the server isn't answering. Reads retry once on a fresh connection.
- Home pull-to-refresh keeps the posts on screen, waits for new ones and uses the native iOS pull.
- Profile restyle with a designed default cover, Posts tile, "…" menu (Report, Block, Share) and a Media tab; Team history on the Teams tab.
- Discover: "Athletes", new "Events" chip, "Joined" pill.
- Payments: one Pay now with Apple Pay and Google Pay; bank payments off.
- Deep links and shared links tested end to end; `/guidelines` opens Settings.

## 0.0.86 — Sprint 4 fix round

- Team page Message lists the owner, coaches and captains by tier (labelled by team kind); people without a shared account can't be messaged.
- Schedule Month highlights the next day with events.
- Add member shows for admins who can manage the roster.
- Link to a member picker keeps a typed name.
- Recorded-run route decoding is bounded (4000 points, malformed input ignored, off-globe points dropped).

## 0.0.85 — Sprint 4 owner feedback

- Schedule Month lists the whole month by day again; tapping a grid day scrolls the list to it and highlights it.
- Roster: People | Roles switch, Add member sheet (Invite people, Add player to roster), Link to a member picker; a linked player is created in one API call (412 shown when that person already has a spot). Member rows restyled.
- Teams search: Join / Ask to join on results where a join path already exists.
- Profile no longer offers to claim a roster spot (admins link players); your linked spots show with Unlink.
- Event editors warn before saving an event that overlaps one already on the loaded schedule.
- Team page Message opens a sheet: Team chat (members) and the owner, coaches and captains to message; signed-in outsiders get the staff list from GET roster.
- Calendar event creates send a client id (409 counts as sent); recorded runs post through POST /v1/posts with the route and photos via /v1/uploads (no direct Firestore or Storage write).

## 0.0.84 — 17-B review fixes (M1, L1)

- M1: a recorded run (GPS route) posted with photos keeps its photos again (they upload to Storage on the direct path, for the immediate save and the outbox replay; a replay of a post that already landed uploads nothing).
- L1: creating an event, a roster spot or a group chat again after a lost response reuses the same id for the same request, and a 409 counts as done, so no duplicate. Personal calendar events have no id in the API schema and are unchanged.

## 0.0.83 — H9 fix: settings rows on the page, no outer card

- Settings groups: rows sit on the page under their headings with hairlines between, no outer card. Rows stay list tiles, so behaviour and tests are unchanged. H6 member rows left as they are (tests depend on their list-tile and menu structure).

## 0.0.82 — Screenshots: logo mark on every wide picture

- The small red mark by the wordmark is the app logo; some pictures were taken before its image finished loading. The picture generators now wait for it, so every wide picture shows it. No app change.

## 0.0.81 — Home: room under the list for the + button

- Home: bottom padding of the + button's height plus 16, so it never covers the last row (`PageScroll.bottomInset`). Schedule has no floating button; its + is in the top bar.

## 0.0.80 — H4 fix: team subtitle on one line

- Teams list: the subtitle is one line with an ellipsis; the role pill keeps its width (the chevron shows only on rows without a pill). `ListRow` gained `subtitleMaxLines`.

## 0.0.79 — Fix broken first breadcrumb in the top bar

- Top bar breadcrumbs use the app font and type scale (the first link crumb showed as a solid block). H7/H8 chips confirmed 48 px tall by tests.

## 0.0.78 — H7 fix: chip row scroll cue and chosen chip in view

- Chats filters: a fade on the side with more chips shows the row scrolls, and the chosen chip scrolls into view. Chips keep 48 px tap targets (tested).

## 0.0.77 — H3 fix: no empty cover band on events

- Event page: the empty pale cover band is gone; the date badge and title sit on the page (events have no cover picture).

## 0.0.76 — Phase-1 writes through the API (17-B, app half)

- Posts, comments, likes, reposts, follows and follow requests, team chat and direct messages (send, react, delete, groups, members, requests), team events (create with series, edit and delete with scope, RSVP and note, reactions, votes), personal calendar events, roster spots (create with id, save, link, delete) and team posts (create with id and photos, edit, delete) now call the API. The direct Firestore write code for these is gone; there is no fallback (D10).
- New `UploadClient` (`/v1/uploads`: create, PUT bytes, complete). Queued jobs keep their finished uploads, so a retry after "uploaded, send failed" does not upload again.
- Outbox: every kind sends its job id as `id`; a 409 counts as sent; old queued payloads are mapped (comment `parentId` to `replyTo`, chat/DM `replyTo` object to its id, a user post's editable map to the request body, a team post's to its body); an unmappable job is marked failed, not dropped; new jobs carry a payload version (2).
- H1: people search (direct messages, profiles) only lists adult accounts.
- Removed the app's legacy roster-status migration (D7).
- Still direct: read markers, typing, archive, clear (D6), and recorded runs (a post with a GPS route or duration), which the shared post schema cannot carry yet.

## 0.0.75 — H10 Sign in and sign up

- Sign in and sign up: Sign in, Create account and Continue with Google use the shared `AppButton` (with its loading spinner); titles and links on the shared type scale. Google, Apple, email and username sign-in, forgot password, validation messages and the sign-up form are unchanged. The fields stay themed `TextFormField`s (same look as `AppTextField`) because the forms validate through `Form`.

## 0.0.74 — H9 Settings

- Settings: the profile row, grouped rows with chevrons and the appearance choice (Light, Dark, System) keep their layout; titles, headings, values and notes move to the shared type scale and radius tokens. Delete account, change password, privacy and every other action are unchanged.

## 0.0.73 — H8 Notifications

- Notifications: All and Unread filter chips (view-only, in the screen; the view model is unchanged), Today and Earlier groups without a card round them, 56 px rows on the shared type scale, unread dot kept. Tapping an entry still marks it read and opens its target. At large text, Mark all read becomes an icon so the title fits.

## 0.0.72 — H4 My teams

- Teams tab: your teams and communities are `ListRow`s with a role pill (`StatusPill`) and no box; headings on the shared type scale. Explore's team, community and player results are `ListRow`s too (a team's Join stays on its page). Routes, join with code, find and start are unchanged.

## 0.0.71 — H6 Roster and permissions

- Members, Roles and Roster screens: names, role pills (owner, captain), counts and notes on the shared type scale; join-request card on the card radius token. Add member (Invite), the member menu, permissions and role editing are unchanged (the existing tests find the rows as list tiles, so the rows keep that structure).

## 0.0.70 — H5 Team overview and feed

- Team page: a cover band with the team logo (`CoverHeader`) on wide screens; sections (About, Coming up, Meet the sideline) lose their boxes; upcoming events are `EventCard`s; members show a face stack (`AvatarStack`) beside the existing tiles; type moved to the shared scale. The phone header's rows grow with large text. Tabs, Invite, Message, follow, share box, posts and permissions are unchanged.

## 0.0.69 — H3 Event details and RSVP

- Event page: a cover band with the date badge on its edge (`CoverHeader` gained `roundAvatar`), calm detail lines, an attendee count under "Are you in?" ("2 people going"), Going / Maybe / Can't go, Responses and Notes without boxes. RSVP, note, reactions, poll, edit and delete are unchanged.

## 0.0.68 — H7 Chats redesign

- Chats: filters All, Teams, Direct, Unread, Requests and Archived (Teams and Direct are the approved addition UI-Q12: `InboxFilter.teams` and `.direct`), each with its unread count; chips are 48 px targets. Team chats and conversations are `ListRow`s (unread dot, muted bell, selected tint, time) with no card around the list. Swipe actions, long-press menu, search, requests, folding sections and the chat screens (send, pending, failed) are unchanged.
- `ListRow` takes `onLongPress`, `onSecondaryTap` and a `subtitleStyle`.

## 0.0.67 — H2 Schedule redesign (Month, Week, List)

- Schedule: Week, Month and the new List view (approved addition UI-Q12; `ScheduleView.list`, remembered like the others). Events are `EventCard`s under a calm day heading with a Today pill; Month shows the picked day's events (it used to list the picked day's week); List shows every day of the month that has events. The week strip runs edge to edge so every day is a 48 px target. Swipe to delete, invites, filters, calendars and pull to refresh are unchanged.

## 0.0.66 — H1 Home redesign

- Home: a greeting with today's date, summary tiles (coming up, your teams, needs you; each opens its page), Coming up as event cards with the RSVP state, and a flat + button for a new post, an event or a team. The three feed tabs, composer, drafts and pull to refresh are unchanged. Only the screen changed: no view-model, route or permission change.
- Top-bar wordmark has a 48 px tap target; the team strip grows with the text scale; floating action buttons are flat (no shadow).

## 0.0.65 — UI review fixes (N13 and components)

- Input fields use the 3:1 outline (`border2`), a 2 px focus ring and error borders.
- Page pushes and pops take the base 200 ms (K7: sheets stay 300 in, 200 out; dialogs 120 ms). Reduced motion is respected by scroll-to-top, chat jumps, swipe rows, the learn and explore scrolls, and every plain route (new `AppPageTransitionsBuilder`, native Cupertino kept on iOS and macOS). The side-panel scrim and page shadow are tokens (`AppMotion.scrim`, `pageShadow`).
- Rail: scrolls and hides the logo under 420 px height (landscape phones); 48 px items and avatar. Top bar: safe area outside the 60 px bar; search field 48 px.
- Type: ListRow, EventCard, SummaryTiles, CoverHeader, AppTextField, nav labels and Eyebrow use the `AppText` scale (nothing under 12 px). DateBadge follows the text scale up to 1.5x and its month is at least 11 px.
- ListRow announces `selected`. ConfirmDialog: Cancel is the secondary button and has the focus first when destructive; `confirmDialog()` passes `cancelLabel`. Four more destructive dialogs (close poll, undo repost, stop fee split, stop live score) use it. ErrorState takes a title and retry label. CoverHeader actions wrap at large text and the initials avatar has a border ring.
- K7 note: dialogs use fast 120 ms and sheets close in 200 ms (design-tokens.md is not in lane B's files, so noted here).

## 0.0.64 — Navigation motion on AppMotion (N13)

- Slide-over and chat pages: 300 ms in, 200 ms out on the (0.2, 0, 0, 1) easing (were 280/220 and 280/240 on easeOutCubic/easeInCubic); no slide when animations are off. Reaction popover: fast (120 ms) on the easing, was 160 ms easeOutBack.
- Every bottom sheet (41) and dialog (63 call sites) takes its timing from `AppMotion.sheetStyle` / `dialogStyle`, and opens instantly with reduce motion.
- Inline outliers moved onto AppMotion tokens (message thread, voice, team page, in-app notice, skeleton image fade, schedule scroll). Tab switches were already instant (indexed stack); iOS back-swipe and Android predictive back untouched.

## 0.0.63 — Shared components C5-C10 (app half)

- New in `lib/ui/core/ui/`: `CoverHeader` (C5), `SummaryTiles` (C6), `ListRow` (C7), `EventCard` and `DateBadge` with a cancelled state (C8, DateBadge moved to `date_badge.dart`, still exported from `layout.dart`), `EmptyState`/`ErrorState`/`LoadingState` (C9, renamed from EmptyView/ErrorView/LoadingView; Retry is now an AppButton), `AppTextField` and `ConfirmDialog` (C10).
- `confirmDialog(destructive: true)` now uses the destructive AppButton (filled error) instead of solid ink.
- D9: tournament-status and team-kind tags were already neutral (registration green, live red, all else grey); a test pins it.

## 0.0.62 — Shell at the guide's widths (S2)

- Breakpoints are now 600 (rail), 900 (sidebar) and 1200 (room for a context panel; AppShell.contextPanel, none yet). Shell content is capped at 1600 px. Phones under 600 are unchanged.

## 0.0.61 — Crash reporting (R2, #7)

- Added `firebase_crashlytics` (approved, Q15). `CrashReporting.init` runs after Firebase starts in `main`, hooks `FlutterError.onError` and `PlatformDispatcher.onError`, keeps collection off in debug builds and never blocks launch if it fails.
- Hidden "Send test crash" (long-press the version at the foot of Settings), for Stall 10 staff and debug builds only.
- iOS: an "Upload Crashlytics Symbols" build phase in the Runner target (owner steps in the hand-off notes).

## 0.0.60 — Tab bar order and profile at the top right (S1)

- Tabs are now Home, Discover, Teams, Schedule, Chats (Teams and Schedule swapped); routes and deep links unchanged.
- The profile picture moved from the top left to the top right of each tab's app bar. Ctrl/Cmd+1..5 follow the new order.

## 0.0.59 — Layout fixes after the 48 px buttons (C2)

- Schedule: Today is a 48 px icon button (tooltip "Today"), and "New event"
  is an icon-only 48 px button (same tooltip) below 480 px wide, so the
  "Schedule" title is readable at 360 px again.
- Join-request rows (members) and organization team rows: Decline/Approve/
  Add use tighter horizontal padding and keep the 48 px height, so names
  stay on one line.
- Organization teams: the "You're on it" / "Joining…" pill moved from the
  trailing slot to under the team's details. Shared `Tag`/`StatusPill`
  unchanged.
- Widget tests at 360 px (`test/ui/layout_360_test.dart`); the Today test
  in `schedule_month_test.dart` finds the button by tooltip.
- Regenerated the `update_required` goldens (version text).

## 0.0.58 — Account gate on callables (3a-C)

- Gated callables (`joinToken`, `voiceToken`, league draft functions) now
  follow the account gate contract on `account_incomplete`: status check,
  token refresh, one retry, then route to the first missing step
  (`AccountGateRetry`, shared with `ApiClient`).
- Removed the `tooYoungMessage` alias (use `adultOnlyMessage`).
- Widget test: update screen wins over the account-gate redirect.
- Regenerated the `update_required` goldens (version text).
## 0.0.57 — UI review fixes

- Team header buttons are 48 px tall and no longer clipped.
- A loading `AppButton` keeps its enabled colours and a visible spinner.
- A selected filter chip shows the check, not the dot; counts read "All, 12".
- `Tone` uses `AppColors` tokens, not hex values.

## 0.0.56 — Sprint 2 app UI components, update gate

- Shared components: `StatusPill`, `AppButton`, `SegmentedTabs`,
  `AppFilterChips`, `Avatar`, `TeamLogo`, `AvatarStack`; old names wrap them.
- Selected segments and chips are filled indigo (`chipOn`).
- Update required screen from `meta/flags.minBuild` (#6).
- Video upload hidden unless `meta/flags.videoUploads` is true (#13).
- Home feed says when posts failed to load (#24).

## 0.0.55 — Notification bubble, red logo

- In-app bubble: the icon follows what happened (`noticeIcon`: like,
  repost, comment, follower, mention, message, meeting, event, …, from
  the entry's `itemKind` or collapse id), else the category's.
- Tapping it opens like tapping a push (`openFromOutside`: over its
  parent page, Back works).
- No bubble for the chat on screen: the current location is the top
  page's own (`currentLocationOf`; pushed pages included), and a room
  also covers its @mention notices (`otherNoticeKeys`).
- Logo and app icons: a red disc with a turf-green trail
  (`tool/brand/stall10_logo.py`); the sign-in hero's disc is red.

## 0.0.54 — Fixes from payment testing

- Respond: "Go to the event" pops back to the event, or replaces Respond
  with it (`leaveFor` in `open_link.dart`), instead of `go`, which left
  the event page with no tabs under it. The Done screen's Pay is
  `PayOnlineButton` (opens payment straight away).
- Hosting: the form starts with the host team's division and level
  (until changed), and "Enter <team> in this event" (`enterHost`, on by
  default) writes the host team's accepted entry and seed
  (`enterHostTeam`). The host team has no fee (`feeFor`, "Host · no fee").
- Spots per division: `TournamentSpots.divisions` and `lines`;
  `SpotsLeft` draws a line per division. Fixtures `discover/spots.json`.
- Teams tab: the viewer's own waiting team shows as a card with its
  status, roster and fee, instead of "1 team waiting on the host".
- Captains' channel button only for organizers and roster captains
  (`inCaptainsChannel`).
- Paying needs the roster minimum and confirms the spot (API 0.48.0;
  the Pay button shows the reason).

## 0.0.53 — Say why a fee can't be paid online

- PayOnlineButton: with no online payment, the API's reason
  (`PayOptions.reason`: the host isn't set up, you run the event, …)
  shows above "We'll pay another way". Tests: the reason and the
  self-payment case.

## 0.0.52 — Confirm it's you before setting up payouts

- Set up payments / Bank account and payouts: when the API wants a recent
  sign-in (`payoutsReauthMessage`, 412), the screen asks for the
  password, Google or Apple, gets a fresh ID token, and opens Stripe's
  form. Same on the website (`ConfirmSignIn`). Test: the app's message
  matches packages/shared.
- "Set up payouts" (was "Set up payments"), with `payoutsSetupNote` above
  Stripe's form: Stall 10 pays hosts through Stripe and never sees their
  details.

## 0.0.51 — Stall 10 collects fees and pays hosts out

With web 0.59.0 and API 0.47.0. Firestore rules changed (payments,
events' `finishedAt` and deletes); no functions changes.

- Payment sheet: PaymentIntents are on Stall 10's account, so
  `PaymentSheetRequest.account` is null and `Stripe.stripeAccountId` is
  cleared; the merchant shown is Stall 10.
- `PaymentRepository.refund` and `.earnings` (`Earnings`, `EarningsItem`,
  `EarningsStatus`); `EntryPayment.paidOnline` (note `paidOnlineNote`).
- `RefundButton` (asks first, `refundPolicyNote`) replaces the paid switch
  for fees paid online, on the event's Teams tab
  (`HostedTournamentViewModel.refund`) and hat signups
  (`PlayerSignupsViewModel.refund`).
- Payouts card: new wording, held/sent/refunded/owed totals, and **Bank
  account and payouts** (`PayoutsSetupScreen(manage: true)`, the
  website's `/embed/payouts?view=manage`).
- Payouts card: **Each fee** (`Earnings.items`). Payouts are sent a few
  days after the event (`payoutTimingNote`).
- `PayoutsSetupScreen` only loads the website's `/embed/payouts` at the
  top (a `NavigationDelegate`), and hands Stripe's session over only to
  that page.
- Firestore rules: clients can't set `finishedAt` on an event, and only
  drafts are deleted directly (others through the API). Registration
  opens at most 60 days before the start (rules and API).
- Event form: Publish waits until registration can open, 60 days before
  the start (`registrationWindowProblem`, `publishProblem`); Save draft
  still works.
- Payouts card: says Stall 10 checks a host's first payout, and an
  event's payouts once they pass $2,000 (`payoutReviewNote`).

## 0.0.50 — Tournament flow: respond, deadline, seeds, director

With web 0.58.0 and API 0.46.0. Firestore rules and functions changed.

- **Respond flow** (`/tournaments/:id/respond?team=&step=`,
  `RespondViewModel` + `RespondScreen`): Respond (Accept/Decline or
  Apply, with team, division and captains) → Roster (or set later) →
  Payment (`PayOnlineButton`, or pay later) → **Request confirmed!** /
  **Request sent!** with the checklist. Replaces `EnterTeamScreen` and
  `showApplyDialog`. Accepting an invite puts the team straight in.
- Team page: one **Respond** button per invite, and **Entries to
  finish** (`TeamTournamentBusiness.toFinish`) with **Finish entry**.
  The event page's card has **Respond**, **Roster & fee** and
  **Captains**.
- Organizers: the guide's host steps confirm each division's seeds
  (`confirmSeeds`) and publish every schedule at once (`publishAll`,
  `PUT /schedule`); the Teams tab has **Confirm seeds** and **Roster
  missing** flags, and the registration step counts teams missing a
  roster or fee. Overdue uses the entry deadline (`effectiveDeadline`).
- Event form: **Fees & deadline** (`entryDeadline`, which the fee's due
  date follows, with the host's payments card) and a **Director** step
  (`TournamentDirector`: a member found by name, or anyone by name,
  email and phone). The event page shows a director card.
- Payments: `PayoutsCard` shows **Payments: On / Finish setup / Not set
  up**, tells non-owners who sets it up, and runs Stripe's onboarding in
  the app (`PayoutsSetupScreen`, a WebView of the website's
  `/embed/payouts`; `webview_flutter` 4.14.1). Team settings show it to
  anyone who manages events.
- A new paid hat signup goes on to Payment, then **You're signed up!**
  (`signUpWithNextSteps`).
- Writes the API also takes go through it while `use_api_tournaments`
  (meta/flags, default on) is on: status, entries, seeds, publishing,
  delete. Event saves, scores, signups and drafts still write Firestore.
- Rules: `entryDeadline`, `director` (`validDirector`),
  `seedsConfirmedAt`, entries' `roster`, `rosterSetAt` and `reason`.
- Functions: `tournamentInvite` (push to a team's admins when invited),
  `tournamentScheduled`, `tournamentFinal`, `entryDeadlineReminders`
  (hourly: 3 days before and when it passes) and `tournamentDeleted`
  (deletes the event's chats).
- `firebase/scripts/set-staff.mjs --host <orgId>` lets staff host as the
  official Stall 10 organization (badge **Stall 10 verified**).
- Shared fixtures: `entry_checklist` (deadline, deadline check,
  checklist).

## 0.0.49 — Tournament invites: reply-by time, team page answers

With web 0.57.0 and API 0.45.0. Firestore rules changed.

- Hosts pick when invited teams must answer by (**Invited teams answer
  by**: 3 days, 1, 2, 3 weeks or 30 days before it starts, or no
  deadline; new events default to 2 weeks). `tournaments/{id}` gains
  `inviteReplyDays` (null or one of 3/7/14/21/30, checked in
  `validHosted`).
- An invite's entry stores `replyBy` (the start less those days, at least
  2 days after the invite, never after the start) and `teamId`. Past
  `replyBy` the invite has expired: the rules (`inviteOpen()` in
  `teamApplies`) and the API (`putEntry`) refuse accepting it, both sides
  see **Expired**, and the host's **Invite again** sets a fresh time.
  Shared logic: `inviteReplyBy` / `inviteExpired` in
  `packages/shared/src/tournaments.ts`, the Dart copy on
  `HostedTournament`, cross-checked by `fixtures/invite_reply`.
- Team page: a team's admins see its open tournament invites with
  **Accept** (opens the event to pick captains) and **Decline** (the team
  withdraws), from `GET /v1/teams/:id/tournament-invites` (the team's
  `tournamentEntries` records, no new index).
- The event page shows the invite's reply-by time on your team's card.
- **Pay online** opens Stripe's payment sheet in the app (flutter_stripe
  14.2.0) instead of Checkout in the browser: a PaymentIntent on the
  host's account from `POST /v1/tournaments/:id/pay/intent`. Needs
  `STRIPE_PUBLISHABLE_KEY` in the secrets file; without it the browser
  checkout stays. Android's `MainActivity` is a `FlutterFragmentActivity`
  with AppCompat themes and Stripe's R8 rules (`proguard-rules.pro`);
  Stripe's return link `stall10://open/safepay` is kept from the router
  (`onEnter`). `data/services/payment_sheet_service.dart`.
- Fees: Stall 10's fee is 3% of the fee (was 1% + $1), and payers always
  pay it and Stripe's card fee on top, so hosts get the whole fee
  (`onlineCharge`; the Dart `PaymentFees.chargeCoveringFees` /
  `platformOn`). The host form's "Teams cover the processing fee" switch
  is gone; `payerCoversFees` is ignored.

## 0.0.48 — Security fixes

With web 0.56.1 and API 0.44.0. Firestore and Storage rules changed.

- Chats: the reactions bubble opens under a message near the top of the
  screen, so the title bar never covers it.
- Pinned messages are their own page, from a room's ⋯ (as in Discord):
  a card for each pin with its author, date, text and files. Tap one to
  jump to it in the chat, loading older messages as needed; it's tinted
  for a moment. The pinned strip at the top of the room is gone.
- Learn to play and the rules of ultimate are one page: the lessons (now
  in one card, divided), then the rules, each opening in place, with the
  official rule books. Settings and Help have one "Learn to play";
  `/rules` opens the rules part.
- Your email is never shown as your name: someone without a name
  appears as "Player" on teams, chats, posts and follows (pentest P6).
- Rules: private profiles' posts can't be listed by people who don't
  follow them, at most 50 a query (P1); uploads must be a photo, video
  or document type, never SVG, HTML or untyped (P3); `users/{uid}`
  takes only the fields the app writes (P10).

## 0.0.47 — Communities without a level, league entry, fee shares, mentions

With web 0.56.0 and API 0.43.0. Functions `notifications` changed.

- Pickup communities and schools/clubs have no division or level
  (`Team.hasDivision`; maps leave them out, `sameAs` ignores them; rules'
  `validTeamFields` let groups omit them). A team made inside a school or
  club picks its own level (`community-team-level`, college by default).
  `firebase/scripts/backfill-group-divisions.mjs` cleared them on dev.
- Hosted events: **Who can enter** is `EntryChoice` (teams, players, both;
  `entryChoices` in shared, fixtures `entry_choices/choices.json`).
  Leagues offer all three; tournaments two plus "Teams can also reserve a
  spot". Players in "Teams and players" are drafted onto new teams.
- Split a team fee (`TeamShareCard`, `TeamShareRepositoryApi`,
  `/v1/teams/:id/share`): whoever manages the team sets each member's
  share and how to pay the collector, then marks people paid. Stored in
  `teams/{id}/private/share` (server only). No money goes through Stall 10.
- Team chat rooms: press and hold (or ⋯) for **Mute notifications**;
  muted rooms show a bell-off icon and no unread dot. Rooms drag only with
  a mouse now, since press and hold opens the menu.
- Chats: **Team chats** and **Direct messages** fold away
  (`InboxViewModel.toggleSection`), kept until the app restarts.
- @mentions (`domain/models/mentions.dart`, `mentions.ts`, fixtures
  `mentions/cases.json`): the composer suggests @everyone and roles (the
  owner, coaches, captains, chat managers) and members; messages draw
  mentions, the reader's brighter. The `chatMessage` trigger reads them
  from the text: mentioned readers get "#room · Team / Cam mentioned you:
  …" instead of the room's notice, through a room mute for a personal
  or role mention (@everyone respects it). Its feed entry
  (`mention_{team}_{room}`, `mention: true`) is `ChatRepository
  .watchMentions`; `TeamChatSummary` shows it as the row's subtitle and
  counts the room unread until it's read (fixture cases in
  `team_chats/summary.json`).
- Settings → **Help** (`Routes.settingsHelp`, `HelpScreen`) and **Rules of
  ultimate** (`Routes.rules`, `RulesScreen`), from
  `domain/models/guides.dart` (`helpTopics`, `rulesGuide`,
  `officialRules`), the same words as `guides.ts` (fixtures
  `guides/guides.json`). The rules guide is our own summary; it links the
  official USA Ultimate and WFDF rules and copies none of their text.

## 0.0.46 — Agree to the guidelines, Chats, composer header

With web 0.55.0 and API 0.42.0.

- **Before you start** (`AgreementRepository`, `AgreeTermsScreen`,
  `Routes.agreeTerms`): the router sends every member who hasn't agreed
  to the current `termsVersion` (`domain/models/agreement.dart`, fixtures
  in `packages/shared/fixtures/agreements`) there after the username
  step and before personal details. Unknown (no API, offline) holds
  nobody up.
- Settings → Legal and your data: Community Guidelines instead of the
  Cookie Policy (`LegalLinks.guidelines`); the app sets no cookies.
- Composer: header (avatar → `Routes.profile`, name, "Posting to" and the
  audience chip), body, footer with **Send**. The hint goes round
  `postPrompts` (`domain/models/post_prompts.dart`, fixtures in
  `packages/shared/fixtures/post_prompts`).
- The Inbox tab is **Chats**.
- Messages are no longer listed in Notifications or counted on the bell
  (`NotificationCategory.isMessages`); they're in Chats. Their feed
  entries are still written (functions unchanged), because the in-app
  bubble for a new message reads them.
- Mute hides the bubble: the Chats badge (`ShellViewModel`), the list's
  unread count and dots leave out muted conversations, and
  `TeamChatActivity.muted` / `TeamChatSummary.fromReadable(muted:)` muted
  rooms (fixture case in `team_chats/summary.json`).
- Notifications open with `openFromNotifications`: back goes to the page
  it belongs under (a team chat to its team, a conversation to Chats);
  people and follow requests still come back to the list.
- Profile → Posts: New post, Log a workout and Record are small action
  chips (`RecordWorkoutButton(chip:)`), with space before the posts and
  between them.

## 0.0.45 — Captains' channel, tournament tags

With web 0.54.0 and API 0.41.0.

- Tournament chats with the organizers (`TournamentChatRepository`,
  `OrganizerChatsCard`, `HostedTournamentViewModel.openChat`,
  `myChatEntries`, `offersChats`): the Captains' channel and each team's
  private thread, opened through the API and shown in Messages.
  Organizers message a team from its row on the Teams tab.
  `Conversation.tournamentId` / `isTournamentChat` (kind `tournament`):
  a group with no Add people, Rename or Leave, and an Open tournament
  item.
- Functions: `tournaments-chatMembers` keeps the chats' people in step
  when an entry's status or captains change (`chat_members.ts`, the port
  of the API's rule); `notifications` title a tournament chat's message
  with the chat's name, like a group's.
- Rules: no change in behaviour; kind `tournament` conversations aren't
  `groupDoc()`, so clients can't add, remove, rename or create them.
  Tests in firestore.rules.test.ts.
- "At a tournament" (`UserPostRepository.tagTournaments`, both composer
  view models): followed tournaments from a week before they start to
  their last day (`tournamentTagOpen` in follow.dart, fixtures in
  `packages/shared/fixtures/tournament_tags`); a build without the API
  offers every follow.
- The "At …" line on a post opens the tournament
  (`FollowTarget.parseTournamentKey`, `Routes.tournament(id, host:)`).

## 0.0.44 — Pay tournament fees online

- Online payments for tournament and league fees through the API
  (api 0.40.0; Stripe Connect). `PaymentRepository` /
  `PaymentRepositoryApi` (no API client: off), `PayoutsViewModel`,
  `PayOnlineViewModel`, `ui/payments/widgets/payment_widgets.dart`.
- The event page shows the host's owner a "Take payments online" card
  (`PayoutsCard`, hidden for everyone else and while payments are off),
  and each of your teams that still owes its bid or spot fee gets a card
  with the host's instructions and "Pay $400 online"
  (`PayOnlineButton`). A signed-up player's card gets the same button
  for their entry fee.
- Stripe's pages open in the browser (`LaunchMode.externalApplication`);
  coming back to the app reloads the card and button. The payment record
  the host marks by hand is the one Stripe marks, so the paid state
  updates live as before.
- Hosts see what reaches them of a fee paid online: under the price in
  the event form (`FeeBreakdownNote`, from `GET /v1/payments/fees`) and on
  the payout card for the event's own fee (Stall 10's fee plus Stripe's
  estimated 2.9% + 30¢). The fee section no longer says teams always pay
  the host directly. Built as 0.0.27 on `feature/payments`, renumbered on
  merging `development`.
- "Teams cover the processing fee" switch in the fee step
  (`BidFee.payerCoversFees`, allowed by `validBidFee` in the rules); the
  note shows what payers pay. `PayOptions` gains `chargeCents`,
  `processingCents` and `processing`; the Pay button shows the total and
  the processing fee.
- `PayOnlineViewModel.checking`: back from Stripe, the button gives way to
  "Checking your payment…" until the reload (which asks Stripe) answers.
  A clearing bank payment shows "Your bank payment is processing…".
- "We'll pay another way" (`PayOnlineViewModel.payOffline`, through
  `PUT /v1/tournaments/:id/pay/offline`), with Undo; `EntryPayment.offlineAt`
  and `paymentStatusLabel` ("Paying another way") on the host's lists.
- Payment notes: a note button beside each paid switch
  (`setPaymentNote` on `HostedTournamentViewModel` and
  `PlayerSignupsViewModel`, `editPaymentNote`). With the API there, marks
  and notes go through `PUT /v1/tournaments/:id/payments/:payerId` (so
  they're in the payment history), shown at once and undone on failure;
  without it, straight to Firestore as before.
- With online payments on, the form's "How to pay" reads "Other ways to
  pay" (`PaymentsOnBuilder`).

## 0.0.43 — Repeating events, month week, Directions apps

With web 0.52.0 and API 0.39.0 (product-spec §8.1 items 30, 60–61).

- Repeating events (`domain/models/recurrence.dart`, the port of
  packages/shared's `recurrence.ts`, tested against
  `packages/shared/fixtures/recurrence/`): a new event has **Repeat**
  (daily, weekly on its day, every 2 weeks, monthly on its date) until an
  end date, at most 100 events and a year, with a live "Creates N events".
  Each occurrence is its own event (ids `${seriesId}_${index}`, `series`
  on each), so RSVPs, reminders and calendar feeds work as before. Team
  and My calendar series are written in one Firestore batch; shared
  calendars through the API with the device's time zone
  (`flutter_timezone`, `data/services/time_zone.dart`).
- Editing or deleting an event in a series (editor, event pages, the
  schedule's swipe) asks **this event** or **this and following events**
  (`askSeriesScope`); "following" moves later ones by the same change of
  date and time and keeps their RSVPs. Rows show a repeat mark; details
  say "Repeats weekly until …".
- Rules: `series` on team and personal events, `seriesWrite` on team
  event edits (`validSeries`, `validSeriesWrite`). `teamEvent`
  notifications: one per new series ("repeats weekly until …") and one
  per "this and following" edit or delete (`isQuietSeriesWrite`).
- Schedule, Month: the picked day's whole week is listed below the grid,
  scrolled to that day, with its row tinted (`weekOf`).
- Schedule's Calendars card: compact, one **Manage** button.
- **Directions** (event pages, a group's map) asks which app: Apple Maps
  on iPhone, Google Maps or Waze (`domain/models/directions.dart`, tested
  against `packages/shared/fixtures/directions/`). Each link opens the app
  when installed, the browser otherwise.

## 0.0.42 — Word filter and photo checks

With web 0.51.0 and API 0.38.0 (product-spec §8.1 items 57–58).

- Word filter in the app (`domain/models/word_filter.dart`, the same
  lists and rules as `packages/shared` `word_filter.ts`, both tested
  against `packages/shared/fixtures/word_filter/`). Repositories that
  write to Firestore directly run text through it first: posts and
  reposts, comments, direct messages and group names, team chat, rooms
  and folders, team posts, events, meetings and their chat, RSVP notes,
  profile details, names and teams. A blocked word fails with
  `BlockedWordsException` (its message is the guidelines one); swearing
  is saved masked.
- Photos uploaded through the API are checked by SafeSearch there.
- Functions (`api` group): `*TextFilter` triggers mask or delete text from
  older builds that skip the filter, `photoCheck` deletes unsafe photos
  they put in Storage directly, and notification previews are masked
  (nothing is sent for blocked text).
- Community guidelines (`firebase/hosting/guidelines.html`): "Words and
  photos we filter".
- Calendars: one **Subscribe** button instead of three. Its sheet lists
  the calendar apps for this device (`subscribeOptions` in
  `domain/models/calendar.dart`, the same as packages/shared's): Apple
  Calendar on iPhone, Google first on Android, Outlook (personal, and
  work or school, which now open Outlook's own subscribe page), another
  webcal app when Android has one, and Copy link. On Android, an
  installed Outlook goes first (`<queries>` for `ms-outlook` and
  `webcal`). The footer says how often each app checks the link.
- Reminders for shared calendars (`notifications` functions,
  `eventReminders`): the day before, everyone on the calendar gets
  "Tomorrow: …" with the calendar's name; it opens Schedule. Invites not
  yet accepted don't.

## 0.0.41 — Report and block

With web 0.50.0 and API 0.37.0 (product-spec §8.1 items 51–56). Reports
and blocks go through the API only (`ModerationRepositoryApi`); a build
without `API_BASE_URL` says they aren't available in this version.

- Report sheet (`ui/moderation/widgets/report_sheet.dart`,
  `ReportViewModel`): reasons from `reportReasons` in packages/shared,
  details, "Also block". On posts (⋯), comments, team posts (⋯) and their
  comments, team chat and direct messages (long-press), and profiles (⋯)
  and direct conversations (header menu).
- Block and unblock from profiles and direct conversations; the block
  list is live from `users/{uid}/blocks` (`ModerationRepository.current`).
  Posts and reposts, comments, message requests and group messages from
  people blocked either way are hidden; a blocked profile shows only the
  name; a blocked conversation shows "You blocked …" with Unblock in
  place of the composer. Team chat and team posts stay (shared teams).
- Settings › Blocked accounts; Team settings › Safety › Reports for the
  owner, admins and members who may moderate (`TeamReportsScreen`).
- "Stall 10 staff" badge on staff members' profiles, from `staff/{uid}`
  (read-only in `firestore.rules`; written by
  `firebase/scripts/set-staff.mjs` with the `staff` claim).
- The "need a connection to Stall 10" messages (calendars, pins, live
  scores, video notes, personal details) now say the feature isn't
  available in this version of the app (a build without the API address).

## 0.0.40 — Schedule: typed times, sharing, calendars on the tab

With web 0.49.0 (product-spec §8.1 items 47–50). No API change.

- Time pickers open in input mode with the hour focused
  (`core/ui/time_picker.dart`, `showTypedTimePicker`; Flutter only
  autofocuses after a mode switch); the clock icon switches to the dial.
  Every picker in the app uses it.
- Event editor: "New shared calendar" in Add to (new events) makes a
  calendar on the spot (name, color, Can view / Can edit, people to
  invite) and puts the event on it (`EventEditorViewModel.createCalendar`,
  `new_shared_calendar_sheet.dart`).
- Share beside Add to calendar on every event: the share sheet with the
  .ics and "Title · when · where" (`shareCalendarEvent`).
- Schedule tab: Calendars button in the header and a Calendars card under
  the days (each calendar, Manage, Share a calendar, Outlook/Apple/Google),
  as the website's.
- Creating a club team without the API (a build with no `API_BASE_URL`)
  now says club teams need the server (it checks ages) instead of "You
  don't have permission": firestore.rules refuses club teams from
  clients. There is no one-team-per-level limit.

## 0.0.39 — Double-tap reactions; RSVP buttons fixed

With web 0.48.0 and API 0.36.0 (product-spec §8.1 item 45).

- Chat: double-tap a message (pointer events in `_Pressable`, not a
  double-tap recognizer, so taps inside messages aren't delayed) for a
  bubble of quick reactions above it (`reaction_bubble.dart`) with a +
  that opens every emoji by group; the long-press sheet has the + too.
  `quickReactions`, `reactionGroups` and `isChatReaction` in
  `domain/models/chat.dart`; shared vectors in
  `packages/shared/fixtures/chat_reactions/choices.json`. The website's
  quick reactions are now the app's (it offered a different set, and the
  API refused three of the app's).
- RSVP: Going / Maybe / Can't go switched off while a save ran and
  nothing redrew them after, so a second answer needed the event
  reopened. The event, meeting and community cards now rebuild on the
  command. The choices are separate outlined buttons (filled when
  chosen) instead of a segmented track.

## 0.0.38 — Redesign features, second batch (redesign 4)

With web 0.47.0 and API 0.35.0. Details and tests per feature in
`docs/product-spec.md` §8.1 items 35–44; open questions in
`docs/redesign-plan.md` ("Waiting for you" 12–37). Needs the dev deploy
of Firestore rules + indexes (done), the API, and functions groups
`notifications`, `follows`, `communities`, `account`, `browse`.

- Tournament extras (F30): standalone bracket page
  (`/tournaments/:id/bracket/:divisionId`), −/+ score steppers, league
  week stepper (`league_weeks.dart`, shared `league_weeks.ts`),
  full-screen Enter a team, host form in steps with Save draft /
  Publish, Share on tournament pages.
- Team videos (F4–F6): notes pinned to a moment and clips, a comment
  thread (push to the video's author), tag a video to a team event
  (`teams/{t}/videos/{v}/comments`, `eventId`; API-only writes).
- Teams tab always opens the list, even with one team (F34; reverses
  the 0.0.36 shortcut, `TeamsTabTap` removed).
- Add to calendar opens the phone's own new-event screen
  (`add_2_calendar` 3.0.1, `DeviceCalendarService`); .ics share only as a
  fallback. Info.plist: `NSCalendarsUsageDescription`,
  `NSContactsUsageDescription`; Android `<queries>` for INSERT (F35).
- Team page: "N going" / "N new in chat" tiles (F18); roster roles,
  O-line / D-line groups and Edit lines (roster spot `line`, API-only),
  Invites pending with Withdraw (F23); More rows with subtitles, Manage
  team and Leave (F28).
- Chat polls in team rooms (F33): question, 2–6 options, multiple
  answers, closing time; vote, see votes, close (`poll` on the message,
  API-only).
- Team feed (F24): pin up to 3 posts, comments on team posts with
  counts (`teams/{t}/posts/{p}/comments`, `commentCount` kept by the
  `follows` group), "Post to the team…" box replaces New post. F8
  audience picker verified (Everyone or a team you manage).
- Roles (F25): presets (Member, Stat keeper, Captain, Coach, Admin;
  groups Moderator, Organizer) and per-person permission switches
  (`memberGrants`, owner only, API-only; `memberPerms` includes them).
- Team join requests (F26): "Allow join requests" (off by default),
  Request to join, approve/decline in Members, club age rule checked at
  request and approval, push "You're in".
- Discord import: pick which text channels to bring (F15).
- Community page (F27): Next pickup card with RSVP, Chat rooms with
  unread dots, Organizers with Message.

## 0.0.37 — Redesign features, first batch (redesign 4)

With web 0.46.0 and API 0.34.0. Details and tests per feature in
`docs/product-spec.md` §8.1 items 26–34. Needs the dev deploy of
Firestore + Storage rules, the API, and functions groups
`notifications`, `browse`, `tournaments`, `account`.

- Live running scores (F1): captains and event managers keep a game's
  running score ("Live score" sheet: Start game, +1, undo, Report/Set
  final, Stop live score). LIVE pill and score on games, the navy
  header, the tournament-day card and Discover's "Live now". Data
  `games/{id}.live`, API-only.
- New teams start simple (F21): Playbook, Videos, Stats and Meetings
  start off (`sections` on the team; missing reads as on); Settings ›
  Sections; a hint for a new team's owner.
- Playbook whiteboard (F31): Plays | Whiteboard switch; sketch with pen,
  players, disc and cones; save as a play or a whiteboard
  (`kind: "whiteboard"`, `drawings`). Plays keep pen strokes.
- Note on an RSVP (F7): up to 140 characters on event and meeting
  answers (`rsvpNotes`), shown in Responses / Invited; rules
  `validRsvpNote`; account deletion removes them.
- Schedule month view (F16): Week / Month switch with day dots.
- Meetings list (F17): Upcoming / Past, Live now, Needs RSVP;
  `/team-meetings/:teamId` now opens it.
- Team rooms (F2, F3): pinned messages (up to 10 a room, "Pinned"
  strip) and event cards shared into chat with RSVP buttons. API-only.
- Public team page switch (F12): Settings › Visibility; off, outsiders
  see only the team's card. Team Settings now open to admins (Sections
  stay the owner's).
- Download your data (F14): Settings › Account › Your data
  (`GET /v1/me/export`, once per 10 minutes), via the share sheet.
- Learn progress (F9): "N of 12 read", kept on the device.
- Spots left (F10): "N spots left" / "Full · waitlist" on tournament
  and league cards while registration is open.
- Discover lists public team events and pickup games (F29), as the
  website does.

## 0.0.36 — Navigation and every screen restyled (redesign 2–3)

Web navigation changes land in the web 0.45.0 commit that follows. No
API, rules or data changes.

- Navigation (redesign 2): tabs Home, Discover, Schedule, Teams, Inbox.
  Discover merges Explore and Find events (`/discover`,
  `/schedule?view=find` redirect to `/explore`; chips All, Tournaments,
  Leagues, Pickup, Teams, Communities, Players). The Teams tab opens
  your team straight away when you have exactly one and no invite. Feed
  tabs Your teams / Following / Everyone. `events_tabs.dart` removed.
- Every area restyled in the Turf & Disc look (redesign 3a–3i):
  tournaments and leagues (navy live header, live days open on
  Schedule, amber "your game needs a score", "Next steps"), teams and
  communities (compact team header, initials badges, Teams list rows,
  invitations in amber), schedule, events and meetings (RSVP segmented
  control with counts, "Needs RSVP", summary cards), Inbox and chat
  (Team chats above Direct messages, turf own bubbles, room access
  segmented control), Home, Discover, profiles, posts and notifications,
  sign-in and settings (grouped settings cards, Light/Dark/System
  control), playbook and videos (category grids, tool tiles, step
  timeline, video rows), hat tournaments, drafts and stats.
- Colour rules applied: no red Delete/Leave (destructive confirms are
  solid ink), red only for live games, amber only for what's yours to
  do. Event-type colours are turf (field time) or neutral. Play
  diagrams: defence navy instead of red.
- Shared: `TeamBadge(name:)` draws initials; `TeamInitials`; switch
  theme; new area parts (`tournament_parts.dart`, `hat_parts.dart`,
  `rsvp_widgets.dart`, `settings_widgets.dart` additions).
- Fixes: the sign-up details intro no longer mentions USA Ultimate;
  leaving Record workout no longer notifies the recorder mid-teardown;
  text styles with no font in the profile dropdowns and "Follow back".
- Temporary screenshot tests in `test/screenshots/` (skipped unless
  `--dart-define=SCREENSHOTS=<dir>`).

## 0.0.35 — "Turf & Disc" redesign foundation (redesign 1)

App only; no API, rules or data changes. Plan: `docs/redesign-plan.md`.

- New palette in `AppColors` (light and dark): turf green actions,
  scoreboard navy for live/today, disc amber only for what is yours to
  do, red only for live games. Existing token names kept; new tokens
  `border2`, `ink2`, `accentInk`, `highlightSoft`, `highlightInk`, `live`,
  `liveSoft`, `liveInk`, `chipOn`, `onChipOn`, `badge`.
- Barlow Condensed (OFL) bundled for scores, big numbers, date badges
  and the italic "STALL 10" wordmark (`scoreFont`).
- Radii 16 (cards) / 12 (controls); outlined filter chips, navy when
  selected; turf tab underline; amber unread badges; turf "See all".
- New shared widgets in `ui/core/ui/scoreboard.dart`: `ScoreText`,
  `LiveDot`, `LivePill`, `NeedsYouPill`, `TeamDot`, `SectionHeader`,
  `ScoreLine`, `BoardLabel`.
- Sign-in artwork recoloured; screenshot harness takes
  `--dart-define=SHOT_THEME=dark`.

## 0.0.34 — Tournaments tab when one is ahead (team-first 3)

Web 0.44.0. No API or rules changes.

- A team's page shows **Tournaments** as a tab of its own, after Chat,
  while the team has a tournament ahead; More no longer lists it then.
  Otherwise it stays under More. Members only (they're the ones who read
  `teams/{id}/tournamentEntries`); communities are unchanged.
- One rule: `hasTournamentAhead` (`domain/tournament_engine/tournament_day.dart`),
  ported to `@stall10/shared`, vectors `fixtures/tournament_day/ahead.json`:
  an entry still in play (accepted, invited, applied, waitlisted) whose
  last day is no earlier than yesterday.
- `TeamTab.tournaments`; `TeamHomeViewModel.tournamentsTab` watches the
  team's entered tournaments.
- The team's Tournaments section starts with its tournament-day card when
  it has one.

## 0.0.33 — Tournament-day card (team-first 2)

Web 0.43.0. No API, rules or function changes: hosted divisions, entries
and games are already readable by signed-in users once the event isn't a
draft, and `teams/{id}/tournamentEntries` by the team's members.

- On a tournament day, Home and the team page show a card in place of
  the next event: the tournament (Live when it is), the team's next game
  (opponent, time, field; "Tomorrow" from 17:00 the evening before), its
  record and pool place, and its last result. Home shows one per team;
  the team page its own.
- Captains get **Report score** (or **Confirm score**) on the card for
  the earliest of the team's games that has started without a score, or
  that the other captain reported. It opens the tournament page on
  Schedule with that game's sheet up, so the existing score dialog and
  its checks do the rest. **Schedule & standings** opens the Schedule tab.
- One rule: `TournamentDay.of` (`domain/tournament_engine/tournament_day.dart`),
  ported as `tournamentDay` in `@stall10/shared`, vectors
  `fixtures/tournament_day/day.json`. Pool place shows once the team has
  a pool result (before that it's only the seed). Between pool play and
  the bracket the card says **Next game to be decided** while an empty
  bracket slot comes from the team (`awaiting`: its pool rank, or the
  winner/loser of a game it played), and **All games played** once it's
  out. A next game on another day shows the day ("Tomorrow 9:00 AM",
  "Sun 9:00 AM").
- `TournamentDays` (`data/repositories/hosted_tournament`) gathers the
  data: each team's (not communities') accepted entries from two days
  before the event to the day after it ends (event dates are the host's
  local midnight, which can be a day off elsewhere; the games' own times
  decide), then the tournament, entries, divisions and the team's
  division's games, re-checked each minute while something is on. Used
  by `HomeViewModel` and `TeamHomeViewModel` (optional
  `tournamentRepository`).
- `Routes.tournament(id, division:, game:, tab:)`: `?game=` opens the
  game's sheet once its division's games load; `?tab=schedule|results`
  picks the tab.
- Rules test "an entered team's players read an invite-only event's
  games": a private group's invite-only event is readable by the
  players of a team it accepted (reads only need the event published).
- Tests: `test/ui/tournament_day_test.dart`,
  `test/shared_fixtures/tournament_day_fixtures_test.dart`;
  `seedLiveTournament` in `test/testing/hosted_tournament_fakes.dart`
  (also used by the screenshot harness).

## 0.0.32 — Team chats in Messages (team-first 1)

Web 0.42.0, api 0.33.0. Rules change (deploy to dev; done).

- Messages lists every team and community chat above direct messages
  (`TeamChatActivity` in `data/repositories/chat`, used by
  `InboxViewModel` and `ShellViewModel`), unread first: which rooms have
  new messages ("New in #general"), when the newest was sent, and an
  unread dot. A tap opens the only unread room, else the newest. The
  Unread filter and search include them; the Messages badge counts teams
  with unread chat. This reverses the spec's "team chats live on team
  pages" (§8.1 item 3).
- `ChatRoom.lastAt`: when the room's last message was sent, stamped by
  the sender in the same batch as the message (`_send`; the API's
  `sendMessage` in its transaction). Only a time, never the text: chat
  managers read rooms' docs even when they can't read the messages.
  Rooms only get it from their next message.
- Read times are private, `users/{uid}/chatReads/{teamId}`
  (`rooms.{roomId}`): `watchReads` / `markRead`. A sender's own message
  counts as read; an open room is marked read as messages arrive
  (`ChatRoomViewModel`). The team's room list shows unread rooms bold
  with a dot. Account deletion already removes `users/{uid}`.
- One rule for the inbox row: `TeamChatSummary.fromReadable`, ported as
  `teamChatSummary` in `@stall10/shared`, vectors
  `fixtures/team_chats/summary.json`.
- Rules: anyone who can post in a room may set only `lastAt`, and only to
  `request.time`; `chatReads` docs are their owner's, `rooms` a map of at
  most 300.
- Fix: Home's "Complete your details" card no longer notifies after it's
  disposed (leaving Home before its preference loaded threw).
- `test/screenshots/screens_test.dart`: phone screenshots of the main
  screens on fake data, skipped unless
  `--dart-define=SCREENSHOTS=<dir>` is passed.
- Tests: `data/chat_reads_test`, `ui/messages_test` (team chats),
  `ui/chat_test` (marking read, room dots),
  `shared_fixtures/team_chats_fixtures_test`; rules "stamps its lastAt",
  "chat read times"; API `hub` (stamp, `PUT .../read`).

## 0.0.31 — Stats per team on profiles

Web 0.41.0, api 0.32.0. Rules change (deploy to dev).

- `ProfileSummary.teamSeasons` (team id → season → totals), built in
  `PlayerProfileViewModel._recompute` beside `seasons` and published as
  `teamStats` (in `_summaryFields` and `PlayerProfile.privateFields`, so
  it moves with a private profile). It says which teams someone plays
  on, so it's published only with both stats and teams shown;
  `saveVisibility` deletes it when either is hidden (deleted rather than
  `{}`, since a merge keeps an old map's entries). `sameAs` compares it,
  so existing profiles republish with it.
- `ProfileStatsChoice`: the profile's **Team** filter beside the season
  menu, offering the published teams that have stats (two or more);
  it narrows By the numbers, the season list and Season by season.
  Recent games stay unfiltered. Ported as `profileStatsChoice` in
  `@stall10/shared` and checked on `fixtures/profile_stats/choice.json`.
- Rules: `profiles/{uid}` and `private/details` accept `teamStats`, a
  map of at most 50 teams.
- `firebase/functions/src/browse/model.ts` gets the API's `profileView`
  change (the copies are checked to match); the old browse callables
  aren't redeployed for it.
- The profile's team tag for a pickup community says **Pickup** (was
  Group), as does the website's sidebar.
- Tests: `player_profile_test` (filter, publish, round trip, hiding
  teams), `profile_api_test` (writes, hide, private move),
  `shared_fixtures/profile_stats_fixtures_test`; rules "per-team stats";
  API `profiles` and `browse.model`.

## 0.0.30 — Wording, QR invites, message times (UI review release 1)

The first of the UI review's releases (web 0.40.0, api 0.31.1). No data,
rules or function changes.

- One name for communities in every user-facing string: `TeamKind.community`
  is labelled **Pickup community** (was "Community group") and its noun
  is "community" (was "group"), so a pickup community and a school or club
  both read as "community" in sentences. Group messages (group DMs) keep
  "group". Explore's filter chip is **Communities** (the `groups` filter
  and `?only=groups` keep their names). The shared `teamKindLabels`
  (name-taken message) and the website's `kindLabels` match.
- Stats wording: **Track a tournament** (was New tournament), **Track
  stats** on the Stats tab's button (was Game / tournament), the list is
  **Tournament stats**. The data is still `statsTournaments`; only labels
  changed, so "tournament" in Stats no longer reads like a hosted one.
- Invite dialog: a **QR code** button beside Copy opens
  `InviteQrDialog` (`qr_flutter`), the invite link dark on white for a
  phone camera. The website has the same button (`qrcode`).
- A message's long-press sheet shows when it was sent, so times aren't
  only behind the drag-left gesture.
- `docs/user-guide.md` rewritten for the five tabs, the team hub, the
  community names, QR invites and stats wording.
- Tests: `invites_test` (QR code), `messages_test` (time in the sheet),
  and the renamed strings in `stats_*`, `explore`, `groups`,
  `host_event` and `group_tournaments` tests.

## 0.0.29 — Private profiles' posts stay private (S1)

Security review S1: the database rules let anyone signed in read a
private profile's posts, comments and photos; only the app hid them.

- Every person's post carries `private` (`UserPost.isPrivate`), its
  author's profile's privacy when posted: the app reads the profile and
  writes it on new posts and reposts (`UserPostRepositoryFirebase`), the
  API does the same, and the `follows` functions stamp posts that come
  without it (`postPrivacy`) and update every post when a profile turns
  private or public (`profilePrivacy`). `firebase/scripts/
  backfill-post-privacy.mjs` stamps existing posts.
- Rules (`canSeePost`): a private post, its comments, and liking or
  commenting on it are for the author and their accepted followers
  (`users/{me}/follows/user_{author}`); the author can't change the flag.
  Storage: a private profile's post photos likewise. A missing post can
  still be asked about (the offline queue checks).
- Queries: the rules can't check a follow per post in a query over
  several authors, so those ask for `private == false`, and the user and
  private profiles they follow (`Follow.approved`, at most 30, the latest
  followed) are asked for one author at a time
  (`watchPostsByAuthors`/`fetchPostsBefore` `includePrivate`). Tournament,
  team-event and community-feed posts are public ones only. A profile
  page asks for every post on the user's own or an accepted private
  profile, else public ones. When a profile turns private, its existing
  followers' follows are marked `approved` by `profilePrivacy`.
- Push: a private profile's post tagged with a tournament no longer
  notifies that tournament's followers, only the author's.
- The community feed watches each post on its own (`watchPostsByIds`):
  the rules check a query by id post by post, so one that turned private
  would fail them all; a post the user may not read just drops out. A
  private author whose follow was taken away shows no posts instead of
  failing the feed. A single post the user may not read errors with
  `PostHiddenException` ("Only people they approve see this post.").
- A private profile's post can't be reposted (`PostActions.canRepost`;
  the rules and API refuse it too).
- Phase A only: the rules still let any post query through (`allow
  list: if signedIn()`), so this build and 0.0.28 both work, and a
  query for one private author's posts is still answered to anyone.
  Phase B switches it to `canListPost` (strict `private == false`, since
  `get('private', false)` let unfiltered queries through in tests) once
  this build is on testers' phones;
  `firebase/functions/test/rules/posts_phase_b.rules.test.ts` runs every
  query this build makes against that rule.

## 0.0.28 — Offline queue, one Photos + button

(0.0.27 is the payments branch's.)

- Offline queue (`OutboxRepository`, `lib/data/repositories/outbox/`):
  direct and group messages, team chat, posts, team posts and comments
  sent while Stall 10 can't be reached wait on the device
  (`FileOutboxStore`: the app support folder, `outbox/jobs.json` and
  each item's photos and files) and send by themselves, in order per
  thread, once it can, including after the app is closed and opened
  again. Each item's id is picked when the user sends it and kept, so a
  retry never posts twice: before resending, the queue checks the server
  (`existsOnServer`), and `already_exists` counts as sent. Connection or
  server errors (`unavailable`, 5xx, rate limits, timeouts) wait and try
  again with backoff (5 s up to 5 min); anything else is "Not sent",
  with Try again and Discard, and doesn't hold up the rest. Items belong
  to the account that sent them and only go out while it's signed in.
  The rules are shared with the website (`packages/shared/src/outbox.ts`,
  fixtures in `packages/shared/fixtures/outbox`). New posts only; likes,
  reactions, RSVPs and edits aren't queued.
- `ConnectivityService`: no network (connectivity_plus) is offline at
  once; a failed send also marks it offline; then the API's `/health`
  every 15 seconds until it answers. Firestore writes wait instead of
  failing offline, so a send that hangs 15 s (2 min with attachments) is
  queued. Storage uploads give up after a minute
  (`setMaxUploadRetryTime`) instead of ten. An expired sign-in token that
  can't refresh offline is a connection error (`ApiClient`).
- `OfflineBanner` at the top of the app while offline or while anything
  waits; tap for "Waiting to send" (`OutboxSheet`). Queued messages show
  in their thread (`MessageThreadViewModel.statusFor`): "Waiting to
  send", "Sending…" or "Not sent". A snackbar says when something was
  queued instead of sent.
- Post composers (Home's box, the full composer, team posts): one
  "Photos +" button (`AddPhotosButton`) asks Take photo or Upload photos
  (straight to the library without a camera), instead of separate camera
  and photo buttons. Still up to 4 photos; extra picks are left out with
  a note.
- New packages: `connectivity_plus` 7.3.1 (7.3.2 needs a newer `dbus`
  than geolocator allows), `path_provider`.

## 0.0.26 — Clearer workout boxes, scroll while showing times, push back

- Workouts (both composers): every box has its name above it, always
  shown (`WorkoutField`), with an example inside (`e.g. 45`, `min`, the
  distance unit). Each exercise is its own card (`ExerciseCard`):
  "Exercise 1" and remove, the name across the full width, then Sets,
  Reps and Weight, each named. Before, small boxes on a phone had their
  labels cut off or hidden once typed in.
- Messages: the thread keeps scrolling up and down while dragging left
  to show the times. `_RevealTimes` follows the finger with a `Listener`
  instead of taking the drag, and a bubble's swipe to reply (`_RightSwipe`)
  gives way as soon as a drag sets off left.
- A notification tapped outside the app (push) opens its page with back
  going where the page belongs, not where the app was left
  (`openFromOutside`): a conversation over Messages, a team chat over its
  team (`go`), a post over Home, a team event or meeting over the team's
  events, a tournament or your own event over Events (`pushParent`).

## 0.0.25 — Message times, notifications stay, follow requests in Notifications

- Messages: swiping right to reply only starts on the message bubble
  (`_SwipeToReply` wraps the bubble, or the message body in feed-style
  rooms), not the whole row. Dragging the thread left anywhere shows
  every message's time at the right edge, sliding back on release
  (`_TimeReveal`, `_RevealTimes`, `_TimeSlide`); your own bubbles slide
  over to make room.
- Profiles opened from a page over the tabs (Following, follow requests,
  notifications) open over it at `/people/:uid` (`openPage` and
  `openLink` rewrite `/players/:uid`), so back returns there instead of
  switching to the Explore tab with no way back.
- Notifications stay in the list once opened: `markSeen` and
  `clearRoute` (a chat or post seen, a notice tapped) mark entries read
  instead of deleting them. Unread entries are bold and larger; read ones
  lighter. Clear and Clear all still remove them.
- Follow requests moved from Settings → Privacy to the top of
  Notifications (`/notifications/follow-requests`, with how many wait);
  `/settings/follow-requests`, which older notices link to, redirects
  there.

## 0.0.24 — Keyboard, Send, no link tool, lighter workouts

- Keyboard: tapping outside a text field closes it everywhere
  (`TapOutsideUnfocus` in `main.dart`'s builder overrides
  `EditableTextTapOutsideIntent`, which Flutter only honours for a mouse
  on phones). Chat, comment and Home composer bars sit in a
  `TextFieldTapRegion`, so their Send/attach buttons keep it open.
- Send (a post's paper plane) and Repost drop focus before opening and
  after closing (`dropKeyboard`): closing a sheet no longer hands focus
  back to a field, which re-opened the keyboard. The repost note no
  longer autofocuses.
- Send's Recent list skips group chats and people who deleted their
  account (`Conversation.otherDeleted`: deletion keeps the conversation
  under "Deleted user").
- Account deletion (`account` functions) also deletes the user's Storage
  folder (`users/{uid}/`: profile and header photos, leftover post
  photos).
- Posts have no Link tool or "Add a link" field (Home composer, post
  editor, team post editor; same on the website). Web addresses in a
  post's text are tappable (`LinkifiedText`). Older posts keep their
  links, shown and removable when edited.
- Workouts look lighter: a one-row activity picker (`ActivityPicker`)
  and a one-line effort slider (`EffortRow`) in both composers, with a
  close button instead of "Remove workout"; the posted workout is an
  outlined card with values over small labels, a shorter map and a
  compact exercise list.

## 0.0.23 — Visitors see only team and community pages

- Flutter web (`web_router.dart`): signed-out visitors keep the community
  feed and team/community pages; Explore, Events, the Teams tab, player
  profiles, Schedule, Rankings, Learn, Messages, Notifications and
  Settings send them to sign in (`?from=` brings them back), as on the
  Next.js website.
- `browse` functions: `profile`, `events` and `search` need a signed-in
  caller (`unauthenticated` otherwise); `feed`, `post` and `team` stay
  open. School/club communities that approve members are private groups
  on public pages, like groups (review S6).
- The native app is unchanged: it already needs a sign-in.
- Discord import: moving rooms to linked teams never moves the
  community's General room (as on the website).
- Balanced draft: a seeded mulberry32 shuffle (`SeededRandom`,
  `shuffleWith`), the website's, so the same seed deals the same teams on
  both. Existing seeds deal differently than before; teams aren't
  redealt unless the host deals again.
- Voice channels re-check your access while connected (as on the
  website): losing access to the channel or team drops the call, losing
  the right to talk mutes you, and signing out or switching accounts
  hangs up.
- New Community tab on Home (For you / Community / Your teams), as on the
  website, from the API's members' feed.
- Deleting a team asks you to type its name and goes through the API
  (`DELETE /v1/teams/:id`, which also refuses while it hosts an unfinished
  tournament or league).
- Voice: switching channels quickly ends in the last one picked; voice no
  longer drops while a team is still loading, and its watches reconnect.
- Drafts typed right after sign-in no longer overwrite saved ones.
- Players with the same name are drafted in a fixed order (by uid).
- A youth team's page says "Rosters of youth teams are private: only
  members see them." to anyone who isn't on it (as on the website; the
  API refuses them its roster).
- The tournament form says the location and About are public.
- Removed code we no longer need: the old Flutter website, the
  Windows/macOS leftovers (Windows Google sign-in, screen-source and
  speaker pickers, the mouse-only message strip, WebView2 players) and
  unused packages. iOS and Android work as before.
- Cancelling Google or Apple sign-in (or the check before deleting the
  account) shows no error, as on the website; it used to show the raw
  Google exception or "Sign-in was cancelled.".
- Message drafts are kept per user and cleared on sign-out (as on the
  website).
- Home: the Your teams tab is your teams' posts, a team strip with
  New / Join, a Get started checklist and a Needs you card; the invite
  dialog makes its link on open and lists join requests.
- Phone top bar: "Stall 10" without the logo, and a bell for
  notifications.
- Google and Apple sign-ups are asked "Your name and username"; "About
  you" starts the legal name from it.
- Email sign-up saves the birthday (encrypted, through the API) so
  "About you" fills it in after a restart or on another device.
- Club teams are for players 16 and over: creating, joining and
  accepting an invite go through the API, which checks the date of
  birth; the rules refuse direct writes for club teams.
- Rankings: Level and Division filters (as on the website), opening on
  Club Mixed; youth is never ranked or rated.
- Home's post box is an inline composer (`InlineComposerViewModel`):
  type and tap Post; Photo, Link and Workout open inside the box, and
  "To" posts to Everyone or a team you manage (replaces the Team post
  button and the editor popup on Home). Nothing can change while it
  posts, and if the team picked leaves your list the post isn't sent
  (never to Everyone instead). Links keep a lower-case scheme.
- Explore's filter chips sit on one row that scrolls sideways.
- Get started: "Join or create a team"; the create-or-join dialog no
  longer overflows on narrow phones.
- Tests: shared test vectors (`packages/shared/fixtures`, written by
  `test/shared_fixtures`) check the tournament engine, stats, play
  animation, drafts, Discord import and calendar files against the
  website's code.

## 0.0.22 — An indigo logo

Assets only; no data, rules or API changes.

- `tool/brand/stall10_logo.py` draws the same "10" disc mark on white
  with an ink "1" and an indigo disc and trail (the website's accent), in
  place of lime on green, so the icon promises the palette users find
  inside. It now runs from `apps/mobile`
  and writes the in-app logo, the Android and iOS launcher icons and the
  website's `logo.png` / `favicon.png` (`apps/web/public`,
  `firebase/hosting`); the macOS and Windows outputs went with those
  platforms.

## 0.0.21 — The website's palette; layout fixes

UI only; no data, rules or API changes.

- `AppColors` (`ui/core/themes/theme.dart`) takes the website's tokens
  (`apps/web/app/site.css`): indigo accent on `#F3F5FB` (light) and
  "Midnight" (dark). `sidebar` is now white / Midnight card with ink text,
  `feature` is the brand indigo, and `highlight` is amber, kept for calls
  to action and marks on feature cards and strong tags.
- Selection is indigo tint, as on the website: the sidebar and rail's
  selected item (`accentSoft` with `accent`), the bottom bar's selected
  icon and label, `UnderlineTabs` and `TabBar` (accent label and
  indicator), selected chips (accent fill), badges and selected list tiles.
- The sign-in hero (`disc_throw_hero.dart`) is a Midnight sky over an
  indigo field with an amber disc. The logo and launcher icon are
  unchanged.
- Post photos (`_PostContent`) fill the post's width: one at 4:3, more in
  two columns sized from the width. A fixed 320 dp photo overflowed the
  post page by 10 dp on phones.
- `SettingsTile` puts a long value (over 22 characters, e.g. an email)
  under the title, and caps a short one at 180 dp with an ellipsis.
- Home's composer buttons wrap from the card's left edge.
- A post's Like / Repost / Comment row drops its words by the row's own
  width (under 380 dp), not the screen's: on 411 dp phones it overflowed
  the post card.
- Schedule marks (`AppColors.team` / `personal`) use the website's tile
  blue (`#2C6FB7`, dark `#7FB0EE`) and berry (`#A8407A`, dark `#E08BB8`),
  so personal events no longer look like the new indigo accent.
- The sign-in hero drops its chalk brick mark, which sat behind the
  tagline. Home's "Coming up" Add event button is compact (36 dp), so the
  card's bottom padding matches its top. The selected conversation's left
  bar is the accent.

## 0.0.20 — Pull to refresh Home; calendars

Needs API 0.8.0 (`/v1/me/calendars`, `/v1/calendars/*`), the
`calendars` rules and the `notifications-calendarInvite` function.
Without `API_BASE_URL`, calendars other than My calendar are hidden.

- Calendars, as in Outlook or Apple Calendar (`CalendarRepository`, API
  only; models in `domain/models/calendar.dart`). **Settings → Calendars**
  (`CalendarsScreen`): your calendars with their color and people, a new
  calendar, invites to accept, calendars shared with you (leave), and a
  private subscription link (Apple Calendar or Outlook via `webcal://`,
  Google Calendar, copy, reset, turn off). Each calendar's page renames,
  recolors, sets each person's role (Can view or Can edit), cancels
  invites, invites by people search with a role, and deletes it.
- Invites push (`notifications-calendarInvite`, opens Calendars) and show
  on the Schedule tab with Accept and Decline. Nothing is shared until
  you accept.
- The Schedule tab shows your other calendars' events in each calendar's
  color (`ScheduleEntry.calendar`); tapping one opens a sheet with Add to
  calendar and, if you can edit it, Edit. Editors and owners can swipe
  to delete. Personal filter includes them. `MySchedule.loadCalendars`
  covers the week shown, from a week before to nine weeks after; pull
  down to reload. My calendar's events stay live from Firestore.
- The event editor's **Add to** picks My calendar, another calendar you
  own or can edit, or a team; events on other calendars save through the
  API (`/calendars/:id/events/:eventId/edit` to edit one).
- **Add to calendar** (an .ics file through the share sheet) on personal
  and team events (`utils/ics.dart`).
- `ApiClient` accepts empty `204` answers.
- Links use the domain: invite, group and post links and the legal
  pages are on `stall10.app` in prod builds and `dev.stall10.app` in dev
  builds (`InviteLinks.host`), served by the website. Links on the old
  `frisbee-app-brianrhonea.web.app` still open the app
  (`InviteLinks.hosts`; AndroidManifest lists all three).

- Home's feed refreshes on pull-down, and when Home is tapped again (back
  to For you, top of the feed): `HomeFeed.refresh()` re-subscribes every
  source. `PageScroll` takes an `onRefresh`.

## 0.0.19 — Personal details at sign-up

Needs API 0.7.0 (`/v1/me/personal`) and its KMS key. Deploy
`firestore.rules` (`personalDetails/{uid}` closed to clients) and the
`account` functions group (account deletion removes the record).

- Sign-up asks the date of birth; under 13 can't make an account.
- New accounts (made from `personalDetailsRequiredSince`) give their
  legal name, birthday, phone, gender, mailing address and, under 18, a
  parent or guardian before anything else (`/welcome/details`, after the
  username). A birthday under 13 there (Google and Apple sign-ups aren't
  asked first) deletes the account without sending anything (or, if that
  needs a fresh sign-in, signs them out). Also on the Flutter web build
  (`web_router.dart`). Unknown status (no
  `API_BASE_URL`, offline) holds nobody up.
- Older accounts get a dismissible **Complete your details** card on Home.
- **Settings → Personal details** to see and change them.
- `PersonalDetailsRepository` (API only; no direct Firestore path, since
  the rules allow none). Model in `domain/models/personal_details.dart`
  mirrors `packages/shared/src/personal.ts`.
- Profile writes no longer use the account's email as the public name when
  there's no display name (`AppUser.publicName`).
- Account deletion also removes `personalDetails/{uid}` and the profile's
  subcollections (`private/details`, follow requests), which were left
  behind before.

## 0.0.18 — A tidier Teams tab; one team page; communities list their teams

Needs API 0.6.0 for community admins' invites (the rules allow the direct
path too). Deploy `firestore.rules`.

**Changed**
- **Teams tab** (`TeamsScreen`): Invitations, then **Your teams** (teams
  you joined yourself, "Part of X" when a community links them), then
  **Communities**, each with its teams nested and folded past three
  (`_CommunityCard`). A team one of your communities lists
  (`TeamsViewModel.viaCommunity`) sits only under the community, even if
  you own it.
- One **+** button (Join with a code, Find a team or community, Start
  one) replaces Search, Join and the New button.
- **Team page on phones** (`TeamHomeScreen._phonePage`): one page for
  every tab, More included. The header (`_TeamHeaderDelegate`, a pinned
  `SliverPersistentHeader` in a `NestedScrollView` with an overlap
  absorber) folds from the banner, badge and name into a bar (back, small
  badge, name, menu) with the tabs pinned under it: animated when a tab
  other than the feed opens, and as the feed scrolls. Follow, Message and
  Invite moved to the top of the feed (`_HeroDetails`). Before, each tab
  rebuilt the page with a different header, which read as a new page with
  a back arrow. Tablets and desktops are unchanged.

**Added**
- A community's page has a **Teams** tab (`TeamTab.teams`) for its
  linked teams (`CommunityTeamsTab`).
- **Add yourself** on Roster → Players: admins who aren't on the roster
  get a spot filled in with their name and linked to their account
  (`TeamDetailViewModel.selfDraft`, `onRoster`).
- Community admins with Manage members invite people to any of its teams
  from that tab (**Invite people** in a team's menu). The invite dialog
  runs without a link there (`InviteMembersViewModel.withLink`): the
  community's admins can't make the team's links, so the message says to
  accept from the Teams tab. `firestore.rules`: `teamInvites` lets them.

## 0.0.17 — Learn to play in the app

The rules for beginners were only on the website (`/learn`). No data
changes.

**Added**
- **Learn to play** (`/learn`, `LearnScreen`): the website's beginner's
  guide to the rules as a native page, with jump-to-section chips and
  links to Explore and Find events. The text is in
  `lib/ui/learn/learn_content.dart`; keep it in step with
  `apps/web/app/learn/page.tsx`.
- Opens from Explore's **Jump in** card and from **Settings**.

## 0.0.16 — New navigation: five tabs and a five-tab team page

Step 1 of the rework in `docs/product-spec.md` (§3, §4). No data changes.

**Changed**
- **Tabs** (`ShellSection`): Home, Explore, **Events**, Teams, Messages.
  The profile keeps its shell branch but has no tab; on phones an avatar
  (`ProfileButton`) at the top left of each tab's first page opens it,
  and no tab looks selected there.
- **Events tab** (`/schedule`): My schedule (moved from Home's branch) and
  Find events (`?view=find`, the tournaments and leagues list), under
  `EventsTabs`. `/tournaments` still opens on its own.
- **Team and community pages** (`TeamTab`): Feed, Schedule, Chat, Roster,
  More, over the unchanged `TeamSection`s and their links. Roster opens on
  members, with a Members / Players switch on teams; More
  (`?section=more`) lists Playbook, Videos, Stats, Tournaments and, for
  schools/clubs, Teams. "Team Events" is now Schedule everywhere.
- Breadcrumbs say Home, Events and Teams; the desktop sidebar drops its
  Team calendar link.

## 0.0.15 — Leagues and hat tournaments; monorepo; API paths

**Added**
- **Leagues and hat tournaments**: a `HostedTournament` with
  `kind: league`, team or player entry (`entryType`), set weeks, and a
  balanced (self-rating) or captains' live draft
  (`/tournaments/:id/live-draft/:divisionId`, callables in
  `functions/src/tournaments/draft.ts`). Mixed entry: teams reserve spots,
  free agents are drafted into the rest. **Host an event** picker
  (League / Tournament / Hat) and a Tournaments & leagues find page.
- **Official hosts**: `Team.official` (console only) and
  `HostedTournament.hostOfficial`, shown with a verified badge.
- Shared event format (`HostedTournament.format`) and points or time
  scoring.
- **API paths** for team create, membership and profiles/usernames
  (`apps/api`), behind `use_api_teams`, `use_api_membership` and
  `use_api_profiles`. Builds without `API_BASE_URL` keep writing Firestore
  directly.

**Changed**
- The repo is a monorepo: the app lives in `apps/mobile` (Codemagic builds
  from there).

**Removed**
- The `web/`, `macos/` and `windows/` targets. The app is iOS and Android
  only; the website is `apps/web` (Next.js). Local runs use an Android
  emulator or a device.

## 0.0.14 — Hosted tournaments; USA Ultimate data removed

**Removed**
- All USA Ultimate data and features (events, rankings, team pages and
  search, team linking and roster sync, the `onUsau` flag, USAU event
  follows, the Home card and the `functions/src/usau` scrapers). We don't
  have rights to the data; see CLAUDE.md.

**Added**
- **Hosted tournaments** at `tournaments/{id}` (`HostedTournament` in
  `lib/domain/models/hosted_tournament.dart`), with `divisions/{id}/games`,
  `entries/{teamId}` and `payments/{teamId}`. Any team, group or
  school/club hosts from its Tournaments section; members with Manage
  events run it. Draft → registration → seeding → scheduled → live →
  final. Public or invite-only; published tournaments are readable by
  anyone signed in, payments only by managers and the team's admins.
- Divisions (division × level, team cap, format, game rules), team
  applications and invites with captains, accept/waitlist/decline/
  withdraw, a recorded bid fee marked paid by hand (unpaid and overdue
  filters), drag-to-seed, publish per division, captain score reporting,
  results with final placements, news (public host posts tagged with the
  tournament's follow key) and following.
- Engine: `TournamentFormat.poolsPlacement` (pools, then brackets where
  every team plays for a final place), `GameStage.crossover` and
  `placement`, `GroupGame.place`, `placementsOf`, `suggestedPools` /
  `suggestedFormat`, `scheduleFor(teams, settings)`.
- Routes `/tournaments` (find), `/tournaments/new?host=`,
  `/tournaments/:id`, `/tournaments/:id/edit`; Explore → **Find a
  tournament**. Signed-in web gets the same routes; visitors sign in.
- `firestore.rules`: `tournaments` block; game docs (both kinds) may
  carry `place`. Index: `tournaments` (status, startsOn). Rules and
  indexes deployed to dev.

**Changed**
- Teams and schools/clubs get a Tournaments section; groups list hat
  tournaments under their hosted ones. Tournament follows open
  `/tournaments/:id?host=`, which falls back to the hat tournament.

## 0.0.13 — Flood protection, paging, smaller photos, push fix

Branch `hardening/scale-and-abuse`, merged into `development`.

**Added**
- **Flood control** (`functions/src/api`, deployed as `api`): create
  triggers count each person's messages, posts, comments, follows, join
  requests and new teams in `limits/{uid}`; past the limit the extra item
  is deleted and `mutedUntil` set 10 minutes ahead. `firestore.rules`
  checks `notMuted()` on those creates. The app shows "You're going too
  fast". Username sign-in is limited to 10 tries per 15 minutes.
- **`api-search`** callable (people, players, teams; rate limited), off
  until `meta/flags.use_api_search` is true. **`api-health`** for uptime
  checks.
- **App Check** in the app (`AppCheck.activate()`, `X-Firebase-AppCheck`
  on HTTPS calls); callables enforce it when `ENFORCE_APP_CHECK=true`.
  `APP_CHECK_DEBUG_TOKEN` added to the secrets files.
- **Kill switches** in `meta/flags` (`FeatureFlags`): `use_api_search`,
  `compress_images`.
- **Photo compression** (`ImageCompressor`): ≤ 1920 px, JPEG 80, EXIF
  baked in, before upload; picks up to 50 MB. Uploads get a year-long
  `Cache-Control`. `functions/scripts/compress-existing-images.ts` for
  old uploads.
- **Cursor paging** for chat, DMs, meeting chat (`fetchOlderMessages`)
  and the home feed (`fetchPostsBefore`): older pages load one at a time.
- **Deploy / Roll back backend** GitHub Actions workflows, and
  `scripts/monitoring/setup-alerts.sh` for SMS alerts.
- Docs: `ARCHITECTURE.md` restructured, `cloud-limits.md`, `rollback.md`,
  `monitoring.md`, `app-check.md`.

**Changed**
- The chat Send button shows at every width (it was hidden at 720 px and
  up, so tablets couldn't send).
- Notification rows are compact (no category icons; one line each for
  title and message); the notifications button is a flying disc
  (`DiscIcon`) instead of a bell.
- `fieldOverrides` stop indexing large unqueried fields; hosting sends CDN
  cache headers; `maxInstances: 10` for every function.

**Fixed**
- **iPhone push never registering**: `PushService.register` waited for
  `onRegistered`, which iOS can fire at launch before anything listens,
  so it timed out and no device was saved. It now waits for the APNs
  token, registers, and reads the FID from Firebase Installations
  (`firebase_app_installations`). Failures throw
  `PushRegistrationException` and show in Notification settings with
  **Try again**; the server logs "Push sent" / "No push devices".

## 0.0.12 — School and club communities, private profiles, username sign-in

Straight on `development`.

**Added**
- **School or club communities** (`TeamKind.organization`, noun
  "community"): one community with several full teams (e.g. Woof and
  Whiplash). Teams link both ways: the team sets `orgId`/`orgName`, the
  community lists it in `linkedTeams.{teamId}` `{name, division, roles}`.
  A team asks to join (`teams/{orgId}/linkRequests/{teamId}`) and the
  community accepts, or the community creates the team inside itself.
  The admin picks which community roles get onto each team; holders join
  it automatically and leave when the role is taken away (only people the
  community added, tracked in `orgMembers`). **Teams** tab on the
  community; **School or club** in the team ⋮ menu and a chip on the team
  home.
- **Community events by role**: an organization's event has an `audience`
  (role ids / `everyone`); only those roles see it. Queries use
  array-contains per held id (`Team.eventAudienceOf`), with a composite
  index (audience CONTAINS, startsAt ASC). Event editor: **Who sees it**.
- **Discord import into teams**: on a community with teams, rooms only one
  team's roles read go to that team's chat (`DiscordTeamSplit`), shared
  rooms stay in the community, each room can be overridden. Each team
  gets copies of the community roles that grant it (`Team.orgRoles`,
  team role → community role) and the community function keeps who holds
  them in step. Rooms already in the community chat from an earlier
  import are moved (deleted there after a confirm).
- **Sign in with username or email** (`account-signInEmail` callable,
  checks the password through the Identity Toolkit REST API with the
  `WEB_API_KEY` secret, then returns the email).
- **Private profiles**: Settings → Privacy → **Private profile**. Only
  name, username and photo stay in `profiles/{uid}`; the rest moves to
  `profiles/{uid}/private/details`, readable by the owner and accepted
  followers. Following one sends a request
  (`profiles/{owner}/followRequests/{uid}`); **Follow requests** in
  Settings accepts or declines.
- **Change password** in Settings → Account (current, new, confirm;
  "Forgot it?" sends a reset link).
- **In-app notification bubble** while the app is open, from the feed, on
  every platform; repeats in the same chat update it in place. iOS and
  macOS no longer show a system banner in the foreground.

**Changed**
- Playbook on phones: a 44 px minimum grab radius and a small drag
  threshold so fingers pick up dots; touching the field hides the step
  note keyboard.
- Notification settings explain when push is off on the phone, with
  **Turn on notifications** / **Check again**.

**Infrastructure**
- New Cloud Function `communities-sync` (`onDocumentWritten teams/{id}`):
  membership by role, catch-up for teams linked earlier, role copies
  (`mirrorUpdate`). `notifications` use `eventViewers` (audience) and
  honor custom roles in `roomReaders`; `account-signInEmail` added and
  join-request cleanup covers both group kinds. All deployed to dev.
- Rules: organizations, `validOrgRef`, `linkRequests`, `orgMembers`,
  `orgRoles` (map ≤ 50), event `audience`, private profiles and follow
  requests, with rules tests. Rules and indexes deployed to dev.
- Secret `WEB_API_KEY` set on dev and prod.

## 0.0.11 — Usernames, Settings, search everywhere and polish

Straight on `development`.

**Added**
- **Usernames.** Unique, 3–20 of `a-z 0-9 _ .` (no leading, trailing or
  double periods; a few reserved). Sign-up asks for first and last name,
  username (live availability check), email, password and confirmation.
  Google, Apple and older accounts are sent to **Pick your username**
  (`/welcome/username`) by `authRedirect` before anything else. Shown as
  @name on profiles, in people search, Explore, the send-post sheet and
  the invite dialog; search matches it.
- **Password policy**: 8–128 characters, a letter and a number, no
  leading or trailing space, not a common password. Strength meter and
  checklist on sign-up; show/hide on every password field.
- **Settings page** (`/settings`, gear at the top right of your profile)
  sliding over the page, a 440 px panel on wide windows: General
  (theme), Notifications, Privacy (read receipts), People you follow,
  Account (display name, username, email, delete account), Sign out and
  the version. Sub-pages `/settings/general`, `/privacy`, `/account`.
  Replaces the profile's Settings card.
- **Read receipts**: "Seen" under your last message once the other person
  reads it; off in Settings → Privacy (then you don't see theirs).
- **Notification offers**: once at first sign-in, on joining a team, and
  on following someone. Declining a team turns off its per-team
  categories.
- **One search**: Home has a search bar on phones; the top bar's box
  says "Search Stall 10". Explore searches players, teams, groups and
  upcoming USA Ultimate events (chips: All, Players, Teams, Groups,
  Events; three events in All with "See all"). `/teams/search` redirects
  to Explore. A shared `AppSearchField` everywhere.
- **Command menu**: Ctrl K / ⌘K from anywhere (a `HardwareKeyboard`
  handler, so focus doesn't matter): sections, your teams, common
  actions, and "Search Stall 10 for …". Ctrl 1–5 switch sections, from
  inside the menu too. Key-cap hints in the top bar, menu and rail
  tooltips.
- **Undo instead of "Are you sure?"** for deleting feed posts, comments
  and chat messages: hidden at once, deleted after 5 s
  (`PendingRemovals`), or when the screen closes.
- Skeleton placeholders instead of spinners (`LoadingView` and the
  feed, profile, Explore, sheets and photos); photos fade in.
- Balanced headlines (`BalancedText`) on page and auth titles.

**Changed**
- **Roles**: built in are Owner and Player only; owners create the rest.
  Coach and captain tiers migrate to custom roles (Coach and Captain
  with every permission on teams, Organizer on groups) the first time
  the owner opens the team; rooms that admitted a tier admit the new
  role. Nobody can be made coach or captain any more.
- Notifications: per-room mute moved into the room's ⋮ menu; a person's
  post notifications into the **Following ▾** menu.
- Phones: portrait only (iPhone `Info.plist`, Android under 600 dp), and
  the bottom bar has every section.
- Direct messages on phones have a back arrow to Messages instead of the
  conversations drawer (team chat keeps its drawer).
- Sign-in and sign-up fit a phone screen without scrolling.
- Theme: `RoundedSuperellipseBorder` corners, tabular figures in all
  text, drag handles on swipeable sheets, predictive back on Android
  (`enableOnBackInvokedCallback`), Cupertino slides on iOS and macOS and
  fade-forwards elsewhere. `slideOverPage` (with an edge shadow) for
  Settings and notification settings.

**Infrastructure**
- New Firestore data: `usernames/{name}` → `{uid, createdAt}`, claimed in
  the same transaction that sets `profiles/{uid}.username` (set once);
  `users/{uid}.firstName`, `.lastName`, `.readReceipts`; private read
  marks `users/{uid}/dmReads/{conversationId}`. Rules and rules tests
  for all of them, and for the role migration (deployed to dev).
- `account-deleteAccount` frees the user's username, and ownership
  passes to coach, then captain, then a member with Manage team
  (deployed to dev).

## 0.0.10 — Comments and sending posts

Straight on `development`; feature branches are retired for the beta.

**Added**

- **Comments** on people's posts. **Comment** under a post (with the
  count) opens its page at the comment box; comments show oldest first
  with who and when, and links in them are tappable. Commenting on a
  repost comments on its original. Delete your own comment, or any
  comment on your post.
- The post's author is notified ("Zed commented on your post"; comments
  on one post fold together), in the **Likes, reposts and followers**
  category.
- **Send** under a post: pick someone you've messaged (listed first) or
  search for anyone, and tap **Send**. It goes as a direct message with a
  line about the post and its link, which opens the post in the app.
  **Copy link** and **Share to other apps** are there too.
- **Post links** (`…web.app/p/<id>`) open the post in Stall 10 on phones
  with the app, or a page with an **Open in Stall 10** button. Signing in
  from one returns to the post.

**Infrastructure**

- New Firestore data: `posts/{id}/comments/{commentId}`; rules and rules
  tests (anyone signed in comments as themselves, up to 1000 characters,
  not on a repost; the commenter or the post's author deletes; nobody
  edits; nobody writes `commentCount`). A collection-group exemption on
  `comments.authorId` for account deletion.
- New Cloud Functions: `follows-commentCount` keeps each post's
  `commentCount`; `notifications-postCommented` tells the post's author.
  `follows-userPostDeleted` now deletes a post's comments too, and
  `account-deleteAccount` deletes the user's comments.
- `/p/*` added to the hosting rewrites, the iOS
  `apple-app-site-association` and the Android App Links filter.

**Also in 0.0.10** (`b80e854`)
- Discord-style **custom roles** with permissions (Manage team, Manage
  members, Manage chats, Manage events, Moderate, Keep stats) for teams
  and groups; rooms take role-based access and live in reorderable
  folders.
- **Import roles and channels from a Discord server template** link
  (`discord-previewTemplate` function).
- **Voice channels** on LiveKit (`meetings-voiceToken`), listen-only for
  members who can read but not write.
- Discord-style message rows and composer; drag to rearrange channels and
  folders.
- Faster back navigation: shared message streams, and the native iOS page
  so swipe-back works.
- A separate **dev Firebase project** (`frisbee-app-brianrhonea-dev`):
  `FIREBASE_ENV` picks the project; `development` builds TestFlight against
  dev, `main` builds the App Store against production.

## 0.0.9 — Record runs and rides with GPS

Branch `feature/gps-workouts`.

**Added**
- **Record** (Home and Profile, on phones): record a run, ride, walk or
  hike with GPS. A live map draws the route, with the time, distance,
  average pace and current pace (speed for rides). Start, Pause, Resume,
  Finish or Discard. Recording keeps going with the screen locked (an
  Android notification; iOS background location) and while you use the
  rest of the app; the Record button shows the clock.
- **Finish** opens the composer with the time, distance and route filled
  in. **Hide your start and finish** (on by default) cuts the first and
  last 200 m from the posted map; the stats are unchanged.
- Recorded workouts show the route map on the post. Opening the post
  shows **splits**: the time for each mile or kilometre, with the part
  left over, and elevation gain.
- New activities: Ride, Walk and Hike.

- **New sign-in and sign-up screens.** A disc is thrown across an ultimate
  field while the wordmark counts the stall (Stall 1… 9) and is caught as
  the "0" of the logo: Stall 10. Then the form slides up. Plays once per
  launch, not at all with reduced motion; tap the field to throw again. The
  field sits above the form on phones and beside it on wide screens.
- **Share an event with followers.** A switch on new events posts the
  event (date, time, place, team) to your profile with an optional note.
  A shared team event also shows in the feed of everyone on that team.
- **Likes and reposts** on people's posts, with counts. A repost shows
  your note over the original, which stays live (edits show; a deleted
  original says so). One repost per person per post; tap **Reposted** to
  take it back.
- **Notifications** when someone likes or reposts your post (likes on a
  post fold together) or starts following you, with **Follow back** right
  in the list. A new **Likes, reposts and followers** category turns them
  off.

**Changed**
- **Add event** moved from the post composer to **Coming up**, asks which
  schedule first, and opens over the page like the composer instead of on
  a page of its own. Saving offers **View**; closing with changes asks
  first.
- The post composer on wide screens is only as tall as its content.
- From a post's own page, tapping a person or team switches to their tab
  instead of crashing with duplicate page keys.
- Signing in or up always lands on **Community**, instead of the page you
  were on. Invite links (`/join/…`, `/g/…`) still return to the link so
  you can finish joining.
- Distances, paces and speeds show in miles in the US and UK, kilometres
  elsewhere. The manual workout distance field uses the same unit.
- Workouts store `durationSeconds` and a `route` (encoded polyline, splits
  per mile and per km, elevation gain); `validRoute` in `firestore.rules`.
- Codemagic builds the iOS app and uploads it to TestFlight on every push
  to `development`.

## 0.0.8 — Follows, the home feed and workout posts

Branch `feature/follows-feed`.

**Added**
- **Follow** people, teams, community groups, group tournaments and USA
  Ultimate events. The button is on team and group pages, tournament and
  event pages, and people's profiles. It shows the follower count.
- A **bell** next to Following turns on notifications for that one's new
  posts (push where the device allows, and always in Notifications). A new
  **Posts you follow** notification category turns them all off.
- **Home feed**: your posts, every post from your teams and groups, public
  posts from teams you follow, posts by people you follow, and posts
  tagged with a tournament you follow. Newest first, with **Show older
  posts**. On phones, Home is now the week, your team, then the feed.
  Playbook, events and rankings moved to the side column on wide screens,
  and they're still in their tabs.
- **Your own posts**: text, up to 4 photos and 5 links, optionally tagged
  with a tournament or event you follow.
- **Workouts**: share a run, sprints, throwing, gym, agility or mobility
  session. Add the time, an optional distance (pace is worked out for
  runs), effort 1–10 and up to 20 exercises with sets, reps and weight. The
  feed shows it as a stat card.
- **Profiles** (`/people/:uid`): name, photo, followers and following
  counts, Follow, Message and their posts. Open one from a post's author,
  a team's Members list, or **View profile** in people search.
- **Following** (Profile → Following, or **Following** on the feed):
  everything you follow, with each bell and Unfollow.
- Group pages list the group's tournaments for people outside the group.
  Someone who isn't playing in a tournament sees a public summary with
  Follow.
- **Invite links.** The invite dialog (team Members) shows the team's link
  to copy or **Share** to any app: Messages, WhatsApp, email. Tapping it
  opens Stall 10 at a Join screen naming the team; without the app, a page
  on Firebase Hosting (`hosting/`) has an Open in Stall 10 button.
  Inviting someone found by search also sends them the link as a direct
  message. Groups' links open their page. Links in messages are now
  tappable, and Stall 10's own open in the app.
- **Invite codes rotate; links expire.** Admins tap **Show code** on
  Members for a code that changes every 30 seconds (each works for 45).
  Team links last 1 hour, 1 day, 7 days (default) or 30 days, picked in
  the invite dialog. Codes and link tokens are `inviteCodes` docs with
  `createdAt` + `ttl`, checked by `join()` in `firestore.rules` on the
  server's clock; a TTL policy on `expiresAt` (`firestore.indexes.json`)
  deletes them. Coaches and captains can now mint codes, not just the
  owner. Permanent codes (`private/invite`, team-doc `inviteCode`) no
  longer work, and new teams get none.

**Changed**
- **The app is now Stall 10**, with a new logo: a "10" whose "0" is a
  flying disc. `tool/brand/stall10_logo.py` draws it and every launcher
  icon (Android, iOS, macOS, Windows). Bundle ids and the package name
  are unchanged.
- **Team pages have tabs.** Home, Team Events, Chat, Roster, Playbook,
  Videos, Stats and Members (groups: Home, Events, Chat, Tournaments,
  Members) sit in a tab bar under the team name. Switching tabs changes
  only the content below it; back leaves the team. This replaces the
  section tiles and the separate page for each section.
- **USA Ultimate tournament and team pages open over the current tab.**
  Tapping a tournament or ranked team on Home, Events, Rankings or
  Following no longer switches you to the Events or Rankings tab, and
  back returns to where you were. Opened from a link, back goes to
  Events or Rankings.

**Infrastructure**
- New Firestore data: `users/{uid}/follows/{key}`, `posts/{id}`,
  `followCounts/{key}` and `tournamentDirectory/{groupId_tournamentId}`.
  Team posts get an optional `tournamentKey`, which the tournament
  announcement sets. Rules and rules tests are written for all of them,
  plus Storage `users/{uid}/posts/…`; the rules tests need Java and the
  emulator to run.
- New Cloud Functions:
  - `notifications-userPost` and `notifications-teamPost` notify followers
    who turned the bell on.
  - A new `follows` group: `followCount` keeps `followCounts`;
    `profileDeleted`, `teamDeleted` and `groupTournamentDeleted` drop
    follows of deleted targets; `userPostDeleted` removes a deleted
    post's photos.
- New composite indexes: `posts` by `authorId` and by `tournamentKey`,
  each with `createdAt`. Also a collection-group index on `follows`
  (`key`, `notify`).
- Deleting an account also deletes the user's follows and posts.

## 0.0.7 — Community groups and pickup tournaments

Branch `feature/community-groups`.

**Added**
- **Community groups**: open pickup communities, alongside teams. No
  roster, playbook, videos or stats; instead Events, Chat, Tournaments and
  Members. Roles are Owner, Organizer and Member.
- Find groups in Teams search (filter All, Teams or Groups). Anyone can
  **Join**; if the owner turns on **Approve new members**, people **Ask to
  join** and organizers approve or decline requests on the Members page.
- A group's description and location. Organizers search for an address
  (OpenStreetMap / Nominatim) and fine-tune it on the map; the home page
  shows the map with a **Directions** button.
- **Pickup** events. Tournament events in groups take **Attending**,
  **Planning to attend** and **Not able to make it :(** RSVPs.
- **Tournaments** for groups: organizers set the format, rules and number
  of teams (Team 1, Team 2…, renamable) first, publish the schedule, and
  add players before or after. Players come from a Tournament event's
  attending and planning-to-attend RSVPs, or by hand; **Assign teams**
  deals them evenly into the teams with a random captain each.
- Formats: round robin, pool play + single elimination, single
  elimination and double elimination (with an if-needed final). Settings
  for 3v3 to 7v7, game length, breaks, score cap, timeouts per half,
  fields and an ideal end time.
- **Multi-day tournaments**: first and last date, with a start time for
  each day. The generated schedule splits games evenly over the days, in
  bracket order, and warns if it runs past the ideal end.
- The tournament page: schedule, pool standings, bracket and teams, plus
  "You're on…" with your captain and next game. Teams are private to the
  tournament's players and organizers.
- Captains **report** scores; the other captain **confirms**, or reports
  their own score instead. Organizers can set or correct any score.
  Confirmed results move teams on in the bracket; organizers seed the
  bracket from pool standings when pools finish.

**Infrastructure**
- Groups are `teams/{id}` with `kind: 'community'`. Firestore rules for
  group creation (no invite code), open join, `joinRequests` and
  approvals, group details and location, `groupTournaments` and their
  `games` (captain reports and confirmations, and bracket advancement
  checked against the source game with `getAfter`). Rules tests are
  written; they need Java and the emulator to run.
- Pure-Dart tournament engine in `lib/domain/tournament_engine/`
  (team builder, schedule generator, standings, bracket progress).
- New packages: `flutter_map`, `latlong2`.

## 0.0.6 — Team videos

Branch `feature/team-videos`.

**Added**
- A **Videos** section on each team for YouTube videos: meeting
  recordings, game film, anything uploaded to YouTube (Unlisted works).
  Thumbnails in a grid, newest first; tap one to play it in the app.
- Owners, coaches and captains add videos by pasting a link. UltiUP checks
  it with YouTube, shows the thumbnail, fills in the title, and warns if
  the video is private or doesn't allow embedding. They can edit the
  title and description, or remove a video (it stays on YouTube).
- YouTube's embedded player on Android, iOS and macOS, and on Windows in
  an Edge WebView2.
- **Upload a video file** (MP4, MOV, MKV, WebM, AVI, WMV, MPEG or 3GP)
  instead of a link: up to 500 MB per file and 5 GB per
  team, with an upload progress bar. Admins see how much of the team's
  space is used. Uploads play in the app with media_kit; removing one
  deletes the file.
- **Watch together** in meetings: an admin picks a team video (by folder)
  and it plays for everyone in the call, in sync, on their own device at
  full quality, instead of a screen share. Play, pause and seek follow the
  presenter; another admin can take control; Stop returns to the call.
  YouTube links and uploads both work, on Windows too (YouTube's IFrame
  API in WebView2).
- **Folders** to organize videos, like Film review, Game film and
  Highlights. Filter with chips (All, a folder, Unsorted); owners, coaches
  and captains create, rename and delete folders and move videos with
  **⋮ → Move to folder**. Deleting a folder moves its videos to Unsorted.

**Infrastructure**
- Firestore rules for `teams/{id}/videos`: members read; owners, coaches
  and captains write; only an 11-character YouTube id is stored, never a
  URL, or a video file record (deployed). Deleting a team removes its
  videos and their files.
- Storage rules for `teams/{id}/videos/{videoId}/{name}`: members read;
  owners, coaches and captains upload `video/*` files up to 500 MB (deployed).
- Firestore rules for `meetings/{id}/playback/current`: people in the
  call read; admins write as themselves, while live, for a team video
  (deployed). Ending or deleting a meeting clears it.
- Firestore rules for `teams/{id}/videoFolders` and a video's
  `folderId` (deployed). Deleting a team removes its folders.
- New packages: `media_kit`, `media_kit_video`, `media_kit_libs_video`.

## 0.0.5 — Team meetings

Branch `feature/team-meetings`.

**Added**
- Team meetings: owners, coaches and captains schedule a meeting for
  chosen roles and/or people, with an optional "Require admin approval to
  join". Meetings show on the schedule only for invitees.
- Meeting page with Attending / Not attending RSVP and a link to the
  meeting room.
- Meeting room lobby: pick microphone, speaker and camera, camera preview,
  meeting volume. Admins start the meeting (early if they like) and admit
  or deny people waiting to join.
- Video calls on LiveKit Cloud: camera or profile photo per person, a
  speaking highlight, screen share (Windows, macOS, Android), in-call
  chat, and mic / camera / sound / leave controls. Admins can end the
  meeting for everyone.
- Tap a person to set their volume (0–200%) or mute them, just for you.
  Devices and volumes are remembered on the device.
- Notifications for meeting invites, cancellations and starts; an in-app
  banner with **Join** when a meeting you're attending starts.

**Fixed**
- Opening notifications one after another (for example a play, then a
  team's events) could break navigation with a red screen.
- Leaving the play editor could throw an error while the page closed.
- Deleting a team now deletes its meetings too.

**Infrastructure**
- Firestore rules for meetings, join requests and meeting chat (deployed).
- `meetings` Cloud Functions group (`joinToken`, `closeRoom`), using the
  `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` secrets
  (deployed, with the updated `notifications` group).
- `--dart-define=FIRESTORE_MEMORY_CACHE=true` lets a second copy of the
  desktop app run on the same computer, for testing two accounts.

**Also since 0.0.4** (branches that didn't bump the version)
- USA Ultimate event schedules and brackets on tournament pages (`6f9e179`).
- Team chat rooms and direct messages (`bb69f04`).
- Notifications: push, in-app feed and settings (`106087f`).
- Team home pages, posts and team search (`d10353c`).
- Stat undo history, game and tournament delete, bigger player tiles
  (`96cc7b4`).

## 0.0.4 — UltiUP home, personal schedule, privacy by role

Branch `feature/ultiup-schedule`.

**Added**
- UltiUP branding: logo, wordmark and the Barlow Condensed heading font.
- Team-first Home: a "This week" outlook, your team (or a join/create card),
  a playbook preview, "Coming up" events with a USA Ultimate toggle, and a
  2-1-3 rankings podium with ranks 4–10 and division chips.
- Personal schedule: add your own events (same types as team events).
  Owners, coaches and captains choose which schedule a new event goes on.
- Schedule tab: a week at a time, day by day, with All / Team / Personal
  filters. Team events are blue and personal events purple, with tags.
- Swipe right on the Schedule tab to delete, with a 4-second Undo.
  Personal events always; team events only for owners, coaches and captains.
- Workout and Scrimmage event types.
- Search USA Ultimate teams from the Teams tab (ranked teams, filter by
  ranking list) and open a team's page.
- Light / Dark / System theme setting on Profile, remembered on the device.
- App version shown on Profile.

**Changed**
- Events tab shows USA Ultimate tournaments only; team and personal events
  moved to Schedule.
- Profile opens from the avatar on Home instead of the bottom bar.
- Event pages open over the current tab, so back returns where you were.

**Security and privacy**
- Players see only names, numbers and positions on the roster. Paid and
  USA Ultimate status moved to `teams/{id}/rosterStatus`, readable by
  owners, coaches and captains only.
- The team invite code moved off the team record to
  `teams/{id}/private/invite` (owners, coaches and captains only). Join
  proofs moved to `teams/{id}/joins/{uid}` so the code no longer lingers on
  the team record. Older teams are migrated the first time an admin opens
  them.
- Personal events in `users/{uid}/events`, private to their owner.

**Fixed**
- New-event pages had no way back; a stale Roster page could hijack event
  links; personal events didn't show on Home.

**Infrastructure**
- USA Ultimate scraping Cloud Functions set to run every two months, but
  left undeployed: the app scrapes live on the device until the user base
  grows.

## 0.0.3 — USA Ultimate roster import

Branch `feature/roster-import`.

- Link a team to its USA Ultimate page by searching the rankings or pasting
  the link.
- Preview a roster sync, then apply it: new players added, numbers and
  positions updated, players missing from USA Ultimate flagged. Nobody is
  removed; players are matched by name.
- On/Not on USAU and an admin-set Paid mark per player, a confirmed count
  and an "Unconfirmed only" filter.
- Team page parser updated for USA Ultimate's real layout.

## 0.0.2 — Live stats and team roles

Branch `feature/stats-mockup`.

- Stats tab: tournaments as folders of games, lines of 7, live O/D tracking
  with a pull timer, subs, timeouts and a point log.
- Stat sheets with O efficiency, break rate and ratings, plus a glossary;
  season stats.
- Roles: owner, coach, captain and player, with stats access as an add-on
  the owner grants to players. Owners can transfer ownership; only the
  owner sets roles and regenerates invite codes.

## 0.0.1 — Team calendar and animated plays

Branch `feature/team-calendar-animated-plays`.

- Team Schedule tab: month calendar and upcoming list; owners and coaches
  create, edit and delete events.
- RSVPs (Going / Maybe / Can't go) with a no-reply list, emoji reactions and
  optional single- or multi-choice polls. Only members going may react or
  vote.
- Playbook animation steps: drag players to record cuts and the disc to
  record throws, then play them back with scrubbing, speed and captions.

## 0.0.0 — MVP baseline

Branches `main` and `development`.

- Sign in with email/password, Google and Apple.
- Teams with a roster, members and invite codes.
- Playbook with a drawable field editor.
- USA Ultimate tournaments, rankings and team pages.
- iOS release setup through Codemagic; the web target was dropped.
