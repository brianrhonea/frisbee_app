# Rename to Hylite: website inventory (apps/web)

Owner-approved 2026-12-03. Branch `feature/rename-hylite-web`, baseline `a2f30fa5`, web 0.93.0.

Method: `grep -rniE 'stall ?10'` over `apps/web` (excluding `node_modules`, `.next`, test output), plus a multi-line search
(`Stall\s+10`) because `content/terms.html:54` wraps between "Stall" and "10". 376 raw hits in total. The site
was already almost entirely "Hylite" (earlier work), so the only user-visible hits left were the legal and policy pages.

## Changed (user-visible text), `apps/web/content/*.html`

Every "Stall 10" (and "Stall 10's") became "Hylite" ("Hylite's"). These pages are rendered by the web app; the HTML comment on
line 1 of each carries the page `<title>` and meta description, so those changed too.

| File | Hits changed | Lines (before) |
| --- | --- | --- |
| `content/terms.html` | 24 | 1, 6, 11, 12, 15, 23, 40, 54-55 (wrapped), 60, 62, 63, 67, 73, 89, 103, 107, 126, 133, 138, 139, 144, 155 |
| `content/privacy.html` | 17 | 1, 6, 10, 13, 24, 42, 60, 61, 93, 97, 128, 179, 182, 195 (x2), 199 |
| `content/guidelines.html` | 5 | 1 (title, description), 3, 31, 53 |
| `content/delete-account.html` | 4 | 1 (title, description), 6, 17 |
| `content/cookies.html` | 3 | 1 (title, description), 6, 10 |

Why: page text, `<title>` and meta description are in scope.

## Kept on purpose

| Hit | Where (file:line) | Why kept |
| --- | --- | --- |
| `@stall10/shared`, `@stall10/web` imports and package names | about 230 `import` lines across `app/`, `components/`, `lib/`, `tests/`; `package.json:2,8,15` | package names |
| `support@stall10.app` | `content/*.html`, `app/settings/help/page.tsx:8`, `components/PersonalDetailsForm.tsx:35`, `components/AdultOnly.tsx:14`, `tests/unit/accountGateScreens.test.tsx:237` | email address |
| `stall10.app` URLs and domains | `README.md`, `scripts/vercel-ignore.sh:5`, `components/Schedule.tsx:380` and `components/team/TeamSchedule.tsx:438` (ICS event UID domain) | URLs, domains; an ICS UID must stay stable so calendars do not duplicate events |
| `stall10.theme` | `lib/theme.ts:12`, tests | localStorage key |
| `stall10.hostAs` | `components/tournaments/HostEvent.tsx:28`, `tests/unit/HostEvent.test.tsx` | localStorage key |
| `stall10.schedule.view`, `stall10.chats.folded`, `stall10.paying.*`, `stall10.personalPrompt.*`, `stall10.sectionsHintDismissed.*`, `stall10.meetingPrefs*`, `stall10.hiddenCalendars` | `components/Schedule.tsx:621`, `Messages.tsx:858`, `payments/Payments.tsx:389`, `PersonalGate.tsx:38`, `team/SectionsHint.tsx:22`, `team/meetings/settings.ts:5,38`, `lib/calendar.ts:63`, tests | localStorage keys |
| `stall10-outbox` (IndexedDB name, BroadcastChannel, lock name) | `lib/outbox.ts:29,31,259` | identifiers; renaming would orphan queued offline messages |
| `stall10:home-refresh` | `lib/homeRefresh.ts:6` | DOM event name |
| `x-stall10-web-key` | `app/api/revalidate/route.ts:8`, `lib/api.ts:62`, `README.md:31` | HTTP header contract with the API |
| `stall10` app scheme | `lib/site.ts:12` | `stall10://` URL scheme |
| `Stall10Payouts`, `stall10StartPayouts` | `components/payments/EmbeddedPayouts.tsx:4-30` | JavaScript channel and function names the Flutter app registers |
| `demo-stall10` | `playwright.config.ts:38,46,124`, `tests/e2e/world/*`, `tests/e2e/worldApi.ts`, `tests/e2e/*world.spec.ts` | emulator project id (env var value) |
| Stall 10 in `CHANGELOG.md` (29 hits) | `CHANGELOG.md` | historical entries (the new 0.93.0 entry mentions the old name only to describe the change) |
| `README.md` (5 hits) | `README.md` | developer docs: package names, domains, header (not rendered by the site) |
| `stall10.*` keys and `demo-stall10` in tests (about 25) | `tests/unit`, `tests/e2e` | follow the kept keys and ids above |

## No user-visible hits found in

Metadata (`app/layout.tsx`, manifest, Open Graph, Twitter, `apple-mobile-web-app-title`), alt text, aria labels, badges
("Hylite verified", "Hylite staff"), error messages and empty states already say "Hylite" in the web app. The legal page
titles and descriptions (comment on line 1 of each content file) were the only metadata with the old name.

## Text that comes from `packages/shared` (renamed by the backend lane)

The website renders these, so they change when shared changes: `adultOnlyMessage`, `birthDateLockedMessage` / the age gate
messages (`account_gate.ts`), `tooYoungMessage` (`personal.ts`), help topics and guides (`guides.ts`, `helpTopics`),
moderation and word-filter messages (`moderation.ts`, `word_filter.ts`, `safe_search.ts`), payment notes (`payments.ts`:
`paidOnlineNote`, `refundedNote`, `payoutTimingNote`, `payoutReviewNote`, payouts consent text).

Web tests that touch shared copy (check after merge): `tests/unit/accountGate.test.ts` and
`tests/unit/accountGateScreens.test.tsx` (both import `adultOnlyMessage` and `birthDateLockedMessage` rather than
repeating the literal, so they should follow the rename), and `tests/unit/errorReport.test.tsx` and
`tests/unit/QScreens.test.tsx` (use the shared messages). No web test asserts a literal "Stall 10" or "Stall10"
string (verified by grep). `dataExportFileName` (`stall10-data-...json`) and the `stall10-data-export` format tag in shared
are file and format identifiers; no web test pins them.
