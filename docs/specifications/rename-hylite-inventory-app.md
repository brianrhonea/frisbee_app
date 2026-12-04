# Hylite rename: inventory for the app (apps/mobile)

Task: replace every user-visible "Stall 10", "Stall10" or "STALL 10" with "Hylite" (owner, 2026-12-03). Searched case-insensitively for `stall ?10` in every tracked non-binary file of `apps/mobile` (secret files such as `*.plist`, `*.local.json` and `google-services.json` were not opened) plus `docs/release-notes.md` and `docs/CHANGELOG.md`.

Result: 190 hits kept, 14 lines changed (13 in lib and 1 test expectation: calendar name, guides, payments copy, the 18+ message). Doc comments that still say "Stall 10" are kept: they are not shown to users (a later tidy-up can reword them).

## Changed (user-visible)

| File | Was | Why |
|---|---|---|
| `lib/domain/models/calendar.dart` | `'&name=${enc('Stall 10')}';` | user-visible text |
| `lib/domain/models/guides.dart` | `'Check that Stall 10\'s notifications are allowed in your phone\'s settings.',` | user-visible text |
| `lib/domain/models/guides.dart` | `'Invite people from the team\'s Invite button: share a link, show a QR code, or search for someone on Stall 10.',` | user-visible text |
| `lib/domain/models/guides.dart` | `'Refunds and disputes go to whoever you paid; Stall 10 doesn\'t hold your money.',` | user-visible text |
| `lib/domain/models/guides.dart` | `'Report a post, message or profile from its menu. Stall 10 staff and the team\'s admins review reports.',` | user-visible text |
| `lib/domain/models/guides.dart` | `title: 'Using Stall 10 offline',` | user-visible text |
| `lib/domain/models/payments.dart` | `"Stall 10 checks your first payout, and an event's payouts once they "` | user-visible text |
| `lib/domain/models/payments.dart` | `'Fees paid online are held by Stall 10 and sent to the host a few days '` | user-visible text |
| `lib/domain/models/payments.dart` | `'Stall 10 pays you through Stripe, our payment processor. They confirm '` | user-visible text |
| `lib/domain/models/payments.dart` | `'who you are and where to send your money; Stall 10 never sees these '` | user-visible text |
| `lib/domain/models/payments.dart` | `kept('Stall 10 event'),` | user-visible text |
| `lib/domain/models/payments.dart` | `merchantName: m['merchantName'] as String? ?? 'Stall 10',` | user-visible text |
| `lib/domain/models/personal_details.dart` | `const adultOnlyMessage = 'You must be $adultAge or older to use Stall 10.';` | user-visible text |
| `test/domain/personal_details_test.dart` | `expect(adultOnlyMessage, 'You must be 18 or older to use Stall 10.');` | test expectation updated with the message |

Also changed in `docs/release-notes.md` and `docs/CHANGELOG.md`: the document titles only; new 0.0.102 entries say Hylite. Older entries are historical and stay.

## Kept, with the reason

| File:line | Decision | Why |
|---|---|---|
| `android/app/src/main/AndroidManifest.xml:62` | kept | URL, domain or email (stays) |
| `android/app/src/main/AndroidManifest.xml:63` | kept | URL, domain or email (stays) |
| `android/app/src/main/AndroidManifest.xml:69` | kept | comment, not shown to users |
| `android/app/src/main/AndroidManifest.xml:74` | kept | URL scheme or reserved-name identifier (stays) |
| `android/app/src/main/kotlin/com/brianrhonea/frisbee_app/MainActivity.kt:13` | kept | native channel identifier (stays) |
| `ios/Runner/AppDelegate.swift:16` | kept | native channel identifier (stays) |
| `ios/Runner/AppDelegate.swift:18` | kept | native channel identifier (stays) |
| `lib/config/dependencies.dart:98` | kept | comment, not shown to users |
| `lib/config/dependencies.dart:135` | kept | comment, not shown to users |
| `lib/config/legal_links.dart:10` | kept | comment, not shown to users |
| `lib/data/repositories/auth/auth_repository.dart:129` | kept | comment, not shown to users |
| `lib/data/repositories/auth/auth_repository_firebase.dart:43` | kept | comment, not shown to users |
| `lib/data/repositories/calendar/calendar_repository_api.dart:27` | kept | URL, domain or email (stays) |
| `lib/data/repositories/chat/chat_repository_firebase.dart:68` | kept | comment, not shown to users |
| `lib/data/repositories/chat/chat_repository_firebase.dart:481` | kept | URL, domain or email (stays) |
| `lib/data/repositories/direct_message/direct_message_repository_firebase.dart:65` | kept | comment, not shown to users |
| `lib/data/repositories/event/event_repository_firebase.dart:25` | kept | comment, not shown to users |
| `lib/data/repositories/follow/follow_repository_firebase.dart:22` | kept | comment, not shown to users |
| `lib/data/repositories/hosted_tournament/hosted_tournament_repository_firebase.dart:73` | kept | URL, domain or email (stays) |
| `lib/data/repositories/moderation/moderation_repository.dart:12` | kept | comment, not shown to users |
| `lib/data/repositories/moderation/moderation_repository.dart:31` | kept | comment, not shown to users |
| `lib/data/repositories/moderation/moderation_repository_api.dart:35` | kept | URL, domain or email (stays) |
| `lib/data/repositories/outbox/outbox_repository.dart:54` | kept | comment, not shown to users |
| `lib/data/repositories/outbox/outbox_repository.dart:100` | kept | comment, not shown to users |
| `lib/data/repositories/outbox/outbox_repository.dart:179` | kept | comment, not shown to users |
| `lib/data/repositories/payment/payment_repository.dart:4` | kept | comment, not shown to users |
| `lib/data/repositories/payment/payment_repository.dart:26` | kept | comment, not shown to users |
| `lib/data/repositories/payment/payment_repository.dart:49` | kept | comment, not shown to users |
| `lib/data/repositories/personal/personal_repository_api.dart:139` | kept | URL, domain or email (stays) |
| `lib/data/repositories/post_comment/post_comment_repository_firebase.dart:48` | kept | comment, not shown to users |
| `lib/data/repositories/profile/profile_repository_firebase.dart:30` | kept | comment, not shown to users |
| `lib/data/repositories/ranking/ranking_repository.dart:3` | kept | comment, not shown to users |
| `lib/data/repositories/team/team_repository_firebase.dart:52` | kept | comment, not shown to users |
| `lib/data/repositories/team/team_repository_firebase.dart:78` | kept | comment, not shown to users |
| `lib/data/repositories/team_post/team_post_repository_firebase.dart:281` | kept | URL, domain or email (stays) |
| `lib/data/repositories/user_post/user_post_repository_firebase.dart:22` | kept | comment, not shown to users |
| `lib/data/repositories/user_post/user_post_repository_firebase.dart:71` | kept | comment, not shown to users |
| `lib/data/repositories/video/video_repository_firebase.dart:258` | kept | URL, domain or email (stays) |
| `lib/data/services/api_client.dart:46` | kept | comment, not shown to users |
| `lib/data/services/auth_service.dart:53` | kept | comment, not shown to users |
| `lib/data/services/connectivity_service.dart:9` | kept | comment, not shown to users |
| `lib/data/services/connectivity_service.dart:22` | kept | comment, not shown to users |
| `lib/data/services/device_permissions.dart:4` | kept | comment, not shown to users |
| `lib/data/services/feature_flags.dart:25` | kept | comment, not shown to users |
| `lib/data/services/payment_sheet_service.dart:38` | kept | comment, not shown to users |
| `lib/data/services/payment_sheet_service.dart:40` | kept | URL scheme (stays) |
| `lib/data/services/payment_sheet_service.dart:120` | kept | comment, not shown to users |
| `lib/data/services/payment_sheet_service.dart:124` | kept | URL scheme or reserved-name identifier (stays) |
| `lib/data/services/push_service.dart:39` | kept | native channel identifier (stays) |
| `lib/domain/models/agreement.dart:3` | kept | comment, not shown to users |
| `lib/domain/models/data_export.dart:4` | kept | comment, not shown to users |
| `lib/domain/models/data_export.dart:10` | kept | comment, not shown to users |
| `lib/domain/models/data_export.dart:12` | kept | export file name the API names (stays) |
| `lib/domain/models/guides.dart:1` | kept | comment, not shown to users |
| `lib/domain/models/guides.dart:288` | kept | URL, domain or email (stays) |
| `lib/domain/models/hosted_tournament.dart:213` | kept | comment, not shown to users |
| `lib/domain/models/hosted_tournament.dart:231` | kept | comment, not shown to users |
| `lib/domain/models/hosted_tournament.dart:321` | kept | comment, not shown to users |
| `lib/domain/models/hosted_tournament.dart:438` | kept | comment, not shown to users |
| `lib/domain/models/hosted_tournament.dart:692` | kept | comment, not shown to users |
| `lib/domain/models/hosted_tournament.dart:1358` | kept | legacy data note kept as `legacyPaidOnlineNote`; the Hylite wording is the current `paidOnlineNote` |
| `lib/domain/models/hosted_tournament.dart:1389` | kept | comment, not shown to users |
| `lib/domain/models/hosted_tournament.dart:1390` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:1` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:153` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:183` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:187` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:223` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:232` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:238` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:268` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:329` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:341` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:355` | kept | comment, not shown to users |
| `lib/domain/models/payments.dart:370` | kept | comment, not shown to users |
| `lib/domain/models/personal_details.dart:20` | kept | URL, domain or email (stays) |
| `lib/domain/models/player_profile.dart:390` | kept | comment, not shown to users |
| `lib/domain/models/ranking.dart:35` | kept | comment, not shown to users |
| `lib/domain/models/ranking.dart:278` | kept | comment, not shown to users |
| `lib/domain/models/ranking.dart:331` | kept | comment, not shown to users |
| `lib/domain/models/team.dart:294` | kept | comment, not shown to users |
| `lib/domain/models/team_post.dart:34` | kept | comment, not shown to users |
| `lib/domain/models/team_post.dart:197` | kept | comment, not shown to users |
| `lib/domain/models/team_share.dart:4` | kept | comment, not shown to users |
| `lib/domain/models/username.dart:17` | kept | URL scheme or reserved-name identifier (stays) |
| `lib/routing/routes.dart:82` | kept | comment, not shown to users |
| `lib/ui/auth/view_models/adults_only_viewmodel.dart:8` | kept | comment, not shown to users |
| `lib/ui/calendar/widgets/calendars_screen.dart:77` | kept | URL, domain or email (stays) |
| `lib/ui/core/ui/app_search_field.dart:7` | kept | comment, not shown to users |
| `lib/ui/core/ui/layout.dart:436` | kept | comment, not shown to users |
| `lib/ui/core/ui/linkified_text.dart:34` | kept | comment, not shown to users |
| `lib/ui/learn/widgets/guide_screens.dart:11` | kept | URL, domain or email (stays) |
| `lib/ui/moderation/widgets/team_reports_screen.dart:27` | kept | comment, not shown to users |
| `lib/ui/outbox/view_models/outbox_viewmodel.dart:8` | kept | comment, not shown to users |
| `lib/ui/outbox/view_models/outbox_viewmodel.dart:74` | kept | comment, not shown to users |
| `lib/ui/payments/view_models/payments_viewmodels.dart:72` | kept | comment, not shown to users |
| `lib/ui/payments/view_models/payments_viewmodels.dart:191` | kept | comment, not shown to users |
| `lib/ui/payments/widgets/payment_widgets.dart:78` | kept | comment, not shown to users |
| `lib/ui/payments/widgets/payment_widgets.dart:391` | kept | comment, not shown to users |
| `lib/ui/payments/widgets/payouts_setup_screen.dart:19` | kept | comment, not shown to users |
| `lib/ui/payments/widgets/payouts_setup_screen.dart:22` | kept | comment, not shown to users |
| `lib/ui/payments/widgets/payouts_setup_screen.dart:23` | kept | comment, not shown to users |
| `lib/ui/payments/widgets/payouts_setup_screen.dart:106` | kept | JavaScript channel/function identifier shared with the payout page (stays) |
| `lib/ui/payments/widgets/payouts_setup_screen.dart:154` | kept | JavaScript channel/function identifier shared with the payout page (stays) |
| `lib/ui/profile/view_models/player_profile_viewmodel.dart:123` | kept | comment, not shown to users |
| `lib/ui/profile/widgets/profile_screen.dart:1899` | kept | comment, not shown to users |
| `lib/ui/schedule/widgets/event_detail_screen.dart:193` | kept | URL, domain or email (stays) |
| `lib/ui/schedule/widgets/my_event_detail_screen.dart:127` | kept | URL, domain or email (stays) |
| `lib/ui/schedule/widgets/schedule_widgets.dart:403` | kept | URL, domain or email (stays) |
| `lib/ui/settings/widgets/version_label.dart:12` | kept | comment, not shown to users |
| `lib/ui/shell/widgets/app_shell.dart:818` | kept | comment, not shown to users |
| `lib/ui/teams/view_models/invite_members_viewmodel.dart:114` | kept | comment, not shown to users |
| `lib/ui/teams/widgets/team_share_card.dart:16` | kept | comment, not shown to users |
| `lib/ui/tournaments/view_models/host_event_viewmodel.dart:47` | kept | shared-prefs key (stays; same key as the website) |
| `lib/ui/tournaments/view_models/hosted_tournament_form_viewmodel.dart:101` | kept | comment, not shown to users |
| `lib/ui/tournaments/widgets/director_section.dart:11` | kept | comment, not shown to users |
| `lib/ui/tournaments/widgets/director_section.dart:12` | kept | comment, not shown to users |
| `lib/ui/tournaments/widgets/live_score_sheet.dart:213` | kept | URL, domain or email (stays) |
| `lib/utils/ics.dart:65` | kept | iCalendar PRODID identifier, shared with packages/shared fixtures (stays; rename together with the fixture if wanted) |
| `lib/utils/invite_links.dart:1` | kept | comment, not shown to users |
| `lib/utils/invite_links.dart:7` | kept | comment, not shown to users |
| `lib/utils/invite_links.dart:11` | kept | comment, not shown to users |
| `lib/utils/invite_links.dart:12` | kept | comment, not shown to users |
| `lib/utils/invite_links.dart:14` | kept | URL, domain or email (stays) |
| `lib/utils/invite_links.dart:15` | kept | URL, domain or email (stays) |
| `lib/utils/invite_links.dart:23` | kept | comment, not shown to users |
| `lib/utils/invite_links.dart:25` | kept | URL scheme or reserved-name identifier (stays) |
| `pubspec.yaml:2` | kept | package metadata, not shown in the app |
| `test/data/payment_sheet_parameters_test.dart:8` | kept | test fixture data or expectation, not app text |
| `test/data/payment_sheet_parameters_test.dart:18` | kept | test fixture data or expectation, not app text |
| `test/data/payment_sheet_parameters_test.dart:55` | kept | test fixture data or expectation, not app text |
| `test/data/personal_api_test.dart:149` | kept | URL, domain or email (stays) |
| `test/data/shared_fixtures_test.dart:133` | kept | test fixture data or expectation, not app text |
| `test/domain/subscribe_options_test.dart:8` | kept | URL, domain or email (stays) |
| `test/domain/subscribe_options_test.dart:9` | kept | URL, domain or email (stays) |
| `test/routing/deep_links_test.dart:156` | kept | URL scheme (stays) |
| `test/routing/deep_links_test.dart:159` | kept | URL scheme (stays) |
| `test/screenshots/chat_test.dart:244` | kept | URL, domain or email (stays) |
| `test/screenshots/chat_test.dart:307` | kept | URL, domain or email (stays) |
| `test/shared_fixtures/guide_fixtures_test.dart:1` | kept | comment, not shown to users |
| `test/shared_fixtures/ics_fixtures_test.dart:15` | kept | URL, domain or email (stays) |
| `test/shared_fixtures/ics_fixtures_test.dart:21` | kept | URL, domain or email (stays) |
| `test/shared_fixtures/ics_fixtures_test.dart:30` | kept | URL, domain or email (stays) |
| `test/testing/api_fakes.dart:27` | kept | comment, not shown to users |
| `test/testing/fakes.dart:257` | kept | export file name the API names (stays) |
| `test/ui/account_gate_screens_test.dart:186` | kept | URL, domain or email (stays) |
| `test/ui/add_to_calendar_test.dart:62` | kept | URL, domain or email (stays) |
| `test/ui/add_to_calendar_test.dart:143` | kept | URL, domain or email (stays) |
| `test/ui/calendars_test.dart:522` | kept | URL, domain or email (stays) |
| `test/ui/calendars_test.dart:526` | kept | URL, domain or email (stays) |
| `test/ui/calendars_test.dart:658` | kept | URL, domain or email (stays) |
| `test/ui/download_data_test.dart:32` | kept | export file name the API names (stays) |
| `test/ui/download_data_test.dart:38` | kept | export file name the API names (stays) |
| `test/ui/download_data_test.dart:39` | kept | export file name the API names (stays) |
| `test/ui/download_data_test.dart:66` | kept | export file name the API names (stays) |
| `test/ui/download_data_test.dart:67` | kept | export file name the API names (stays) |
| `test/ui/event_guide_test.dart:61` | kept | test fixture data or expectation, not app text |
| `test/ui/event_primary_action_test.dart:66` | kept | test fixture data or expectation, not app text |
| `test/ui/host_event_test.dart:58` | kept | test fixture data or expectation, not app text |
| `test/ui/host_event_test.dart:63` | kept | URL scheme or reserved-name identifier (stays) |
| `test/ui/host_event_test.dart:64` | kept | URL scheme or reserved-name identifier (stays) |
| `test/ui/host_event_test.dart:81` | kept | URL scheme or reserved-name identifier (stays) |
| `test/ui/host_event_test.dart:82` | kept | URL scheme or reserved-name identifier (stays) |
| `test/ui/host_event_test.dart:88` | kept | URL scheme or reserved-name identifier (stays) |
| `test/ui/host_event_test.dart:89` | kept | URL scheme or reserved-name identifier (stays) |
| `test/ui/host_event_test.dart:96` | kept | URL scheme or reserved-name identifier (stays) |
| `test/ui/host_event_test.dart:156` | kept | test fixture data or expectation, not app text |
| `test/ui/hosted_tournaments_test.dart:449` | kept | test fixture data or expectation, not app text |
| `test/ui/invites_test.dart:119` | kept | URL, domain or email (stays) |
| `test/ui/invites_test.dart:134` | kept | URL, domain or email (stays) |
| `test/ui/invites_test.dart:158` | kept | URL, domain or email (stays) |
| `test/ui/invites_test.dart:261` | kept | URL, domain or email (stays) |
| `test/ui/invites_test.dart:355` | kept | URL, domain or email (stays) |
| `test/ui/invites_test.dart:386` | kept | URL, domain or email (stays) |
| `test/ui/payments_test.dart:268` | kept | URL scheme (stays) |
| `test/utils/invite_links_test.dart:9` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:11` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:16` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:17` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:18` | kept | URL scheme (stays) |
| `test/utils/invite_links_test.dart:21` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:22` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:23` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:28` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:30` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:35` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:38` | kept | URL scheme (stays) |
| `test/utils/invite_links_test.dart:42` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:49` | kept | URL, domain or email (stays) |
| `test/utils/invite_links_test.dart:54` | kept | URL, domain or email (stays) |

## Visible names in secret or native files (owner must change)

These were not opened or edited. The owner should check and change them:

- `ios/Runner/Info.plist`: `CFBundleDisplayName` and `CFBundleName` (the name under the iOS icon), and every permission prompt string (`NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSPhotoLibraryAddUsageDescription`, `NSLocationWhenInUseUsageDescription` and any other `NS...UsageDescription`) that says "Stall 10". Keep `CFBundleURLSchemes` `stall10`, bundle ids and associated domains.
- Any other `*.plist` (for example a notification or Firebase plist) is not visible text; no change expected.
- `google-services.json` and `secrets*.local.json`: identifiers only; leave as is.
- Android: `AndroidManifest.xml` label is already Hylite (its only `stall10` hits are the deep-link host and scheme, kept). `android/app/src/main/res/values/strings.xml`, if any, was checked: it has no Stall 10 text.
- Store listings (App Store Connect and Play Console names, subtitle, description, screenshots) are outside the repo.

## Dart tests that read shared fixtures

- `test/shared_fixtures/guide_fixtures_test.dart` (guides/guides.json): passes after merging c0ddb195.
- `test/shared_fixtures/ics_fixtures_test.dart` (ics/events.json): PRODID `-//Stall 10//Calendar//EN` is kept in both.
- `test/data/shared_fixtures_test.dart` (team_listing.json and others): the official team case is now "Hylite".
- `test/ui/payments_test.dart` reads `packages/shared/src/payments.ts` (payout notes).
