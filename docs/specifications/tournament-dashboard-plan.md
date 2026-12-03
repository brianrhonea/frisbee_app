# Tournament dashboard package: plan (owner-approved 2026-12-03)

Designs: https://claude.ai/artifact/WGnU5JYtjNomToxpNanRHo. The canvas has 8 boards:
- viewer registration and viewer live, website and app
- host registration and host live, website and app

Baseline: `feature/jan-4-release` at `4360b4f5`. Code freeze: Dec 23. QA and buffer: Dec 24–30. Beta: Jan 4.

## Scope

**A. One primary action under the event info, on every tab, for viewers and organisers.** It is one of:
- Apply with a team
- Not able to register (greyed, with the reason)
- Reserve a spot
- Sign up to play
- Respond to invite
- Log in to apply (web, signed out)

The duplicate apply buttons lower on the page are removed.

**B. Nothing goes live before the first game.**
- `tournaments/{id}.firstGameAt` is the earliest game `startsAt`.
- The server maintains it whenever schedules are written.
- The API and the rules refuse all of these before that time:
  - the status changing to live
  - running scores
  - reported, confirmed and host-set scores
- A running score is accepted only from that game's own start time (`liveLimits.earlyMs` drops from 2 hours to 0).
- Home, Discover, the public API and the tournament page show LIVE only when the status is live and the current time is at or after `firstGameAt`.

**C. Automatic score posts.**
- One post per final game, created by a Cloud Function.
- The post is stored in `teams/{hostId}/posts/score_{tournamentId}_{divisionId}_{gameId}`.
- Fields:
  - `kind: "score"`
  - a `score` map
  - the tournament's `tournamentKey`
  - `public`, which follows the tournament's visibility
  - a generated text `body`
- A corrected score updates the post. Undoing a final or deleting the game deletes the post.
- No push notifications.
- The post appears in the tournament's News tab and in followers' Home feed. It is filtered out of the host team's own page.

**D. Dashboards.** Each in its own design, with exact parity between the app and the website.
- The viewer registration dashboard and viewer live dashboard.
- The host Manage tab, for registration and for live.

## Owner decisions

- **Timeline:** build in priority order and cut if late:
  1. A, B, C and the Home/Discover gating
  2. viewer dashboards
  3. host registration
  4. host live

  If late, cut in this order: View as a visitor, Remind captains, Today counts, Recent activity.
- **Untimed games:** when no game has a time, `firstGameAt` falls back to 00:00 on the event's start date. Untimed games take scores from then.
- **Score post storage:** score posts sit with the host's posts and are filtered out of the host team's page. There is no separate collection.
- **Fees:** the new UI shows no fees, because payments are not in the beta.
  - The fee tile becomes "Registration closes".
  - "Roster & fee" becomes "Roster".
  - The host dashboard shows no money.
  - Existing paid flows are left unchanged.
- **No map dependency:** "Where" shows the location text and a Directions link.
- **"No score yet" alert:** appears 20 minutes after the game's scheduled end.

## Phases and owners

The backend lane owns `packages/shared`, `apps/api` and `firebase`. The Flutter lane owns `apps/mobile`. The web lane owns `apps/web`.

| Phase | Items |
|---|---|
| 0: contracts (backend) | **S1**: live-gate helpers and fixtures; confirm how `startsAt` handles time zones.<br>**S2**: score-post contract, plus `teamPostFields` in both `browse/model.ts` files.<br>**S3**: dashboard selectors and fixtures (primary action, stage, key dates, division fill, team checklist, host counts, needs-you, round progress, recent activity, next game for team, standings pick). |
| 0: mirrors | **F0**: Dart ports tested against the same fixtures.<br>**W0**: web adapters. |
| 1: backend | **B1**: API gating and `firstGameAt` upkeep.<br>**B2**: rules and rules tests.<br>**B3**: public API gating.<br>**B4**: `scoreFinalPost` function (deploy group `scorePosts`).<br>**B5**: score posts in the API feeds; excluded from the host team's page.<br>**B6**: Remind captains (P2).<br>**B7**: dev backfill script. |
| 2: UI foundation | **F1/W1**: reusable dashboard components in new files only, under `apps/mobile/lib/ui/tournaments/widgets/dashboard/` and `apps/web/components/tournaments/dashboard/`. |
| 3: viewer | **A**: header action.<br>**G1**: Home/Discover gating.<br>**G2**: app score-write gating.<br>**G3**: score-card rendering.<br>**D1**: registration dashboard.<br>**D2**: live dashboard. |
| 4: host | **H1**: Manage tab, registration.<br>**H2**: Manage tab, live.<br>**H3**: view as a visitor (P2). |
| 5: hardening | Parity QA, security review, Playwright (header action, live gate, host Manage), goldens, the owner's TestFlight pass. |

On each platform, tasks that touch the tournament page file (`hosted_tournament_screen.dart` or `TournamentPage.tsx`) or its view model run one at a time. New components go in new files.

## Approval items still open

- Deploys to dev: rules, API, and the new function group `scorePosts`.
- Running the `firstGameAt` backfill on dev.
- Any new notification type (none planned).
- Any new design token.
- Any new dependency (none planned).

## Recorded risks

- `startsAt` time zone: S1 verifies it first.
- Older app builds will be refused (permission-denied) when they try to enter a score before a game starts. Ship the new app build alongside the rules deploy.
- A large event fills followers' feeds with score posts.
- If a tournament's visibility or name changes, existing score posts keep the old values.
- A host can delete a score post; the next correction to that game re-creates it.
