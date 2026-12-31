# Cover cards (LinkedIn-style covers on person and team cards)

Owner-approved 2026-12-10 with the orchestrator's recommendations. Plan by the planner agent; branch `feature/home-feed-reactions`.

## Decisions
1. **Cover card** is a new design component. P1: Discover and search results (people, teams, groups, clubs). P2: the Teams tab (top-level rows only). Compact lists stay rows: Following, members, sidebar, Home team chips, follow requests, rankings, pickers.
2. **Team header photo upload** is out of scope for January (teams pick a design only).
3. **Private profiles** show their cover on search cards (as the private profile page already does).
4. **Uploaded header thumbnails**: later. Cards load the full header with lazy loading and a decode-width cap. Designs use `<id>.thumb.webp` (600x200).
5. **Linked teams inside a community** stay plain rows (no cover data there; never draw a guessed default).

## Cover strip rules (both platforms)
- Height about width / 5.5, clamped to 56-72 px. Top corners use the card radius; 1 px border token.
- Name, avatar, subtitle and action sit on the card surface, never on the artwork.
- Source order: uploaded `headerUrl` > `coverPreset` > `effectiveCover` default for the doc id. Unknown well-formed design id: neutral field colour. Draw a strip only where the data carries the cover fields; a missing field never falls through to the default on a surface that lacks the data.
- Always paint the design's `fallback` colour first (photo header: accent-soft), so loading, error and offline keep the same height.
- Decorative: excluded from semantics (app) / `alt=""` + `aria-hidden` (web). The card is one tap target, at least 48 px; the trailing action (Join/Joined/Requested) keeps its own target and fits at 200% text.
- Existing tokens only. App: no edit to `theme.dart`. Web: new CSS file, no edit to `site.css`.

## Issues
| Id | Platform | Scope | Priority |
|---|---|---|---|
| COV-1 | App | `ui/core/ui/cover_strip.dart`, `cover_card.dart` (reuse `CoverArt`, `effectiveCover`) | P1 |
| COV-2 | Web | `components/ui/CoverStrip.tsx`, `CoverCard.tsx`, own CSS; `CoverImg` gains `loading="lazy"`; Showcase entry | P1 |
| COV-3 | App | Discover search results (`explore_screen.dart` `_ResultTile`, `PlayerTile`) | P1 |
| COV-4 | Web | `explore/Explore.tsx` listing and athlete rows, `TeamFinder.tsx` | P1 |
| COV-5 | App | Teams tab top-level rows (`teams_screen.dart`) | P2 |
| COV-6 | Web | My teams (`ProfileDashboard.tsx` `TeamList`, `MyTeams.tsx` top-level rows) | P2 |
| COV-7 | API | `searchProfileView` returns validated `headerUrl` and `coverPreset` (via `cardOf`); mirror in `firebase/functions/src/browse/model.ts`; reverse the two pinning tests on purpose | P1, deploy to dev needs owner approval |
| COV-8 | Web | Settings header upload goes through the cropper (`settings/IdentitySettings.tsx`) | P1 |

Parity pairs: COV-1/2, 3/4, 5/6. COV-8 has no app counterpart (the app already crops). COV-4 athlete cards use the strip once COV-7 data is present; until then they render without one.
