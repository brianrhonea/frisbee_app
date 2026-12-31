# Post card redesign (UI only): plan

Status: **draft for the owner's approval** (2026-12-10). Branch `feature/home-feed-reactions`, baseline `a47c2fd4`.

Mock-ups: https://claude.ai/artifact/MZxUVmvmxmq1SvER1p3fwm. The direction is "B · Floating cards" for player posts and the "Team posts" style for team posts. The mock-ups illustrate the direction. They are not approval for anything beyond this plan.

## Owner decisions (2026-12-10)

| # | Decision |
|---|---|
| D1 | Player posts use floating cards. Team posts use the team style. |
| D2 | A single photo has a fixed 4:5 shape. Photo sizes are not stored, so there is no data change. |
| D3 | The floating card gets a soft shadow and 20 px corners on both platforms, as new shared tokens. This is an approved design-system deviation: the app was flat before. In dark mode, elevation is a lighter surface step, not a shadow. |
| D4 | Tapping a photo opens a full-screen, swipeable gallery of the post's photos, at the tapped photo. On the website this replaces opening the photo in a new tab. |
| D5 | The reactions line keeps emoji. The coloured badge circles are dropped. |

## Defaults taken (no new data or behaviour)

- **"…more"** opens the post's page, which shows the full text. It does not expand in place.
- **Team badge** is a square initials tile in a token colour. Uploaded badges and team colours would need new fields, so they are deferred.
- **"Members only"** keeps today's rules for where it shows (`showVisibility` / `showAudience`). It is restyled as a chip with a lock icon.
- **Team-post footer** stays as it is today: Like and Comment only.
- **Scope** covers every surface that shows these cards: Home, profile, post page, team page, community, tournament news, and the quoted post inside a repost (compact, no shadow).
- **Out of scope:**
  - score posts (`ScorePostCard`)
  - the composer
  - the footer (contract `reactions-and-home-feed.md` §8a)
  - video
  - more than 4 photos

## Layout

- **Player card:**
  - 16 px side margin on phones (the page gutter, on the website and the app; owner 2026-12-11), 20 px radius, shadow token, about 14 px padding.
  - Header: round avatar, name, meta line, ⋯ menu.
  - Text above the photos, cut off after 3 lines with "…more".
  - Text-only posts use larger body text (about 18).
- **Photo grid** (one shared component per platform):
  - 4 px gaps, 14 px radius.
  - Layouts: 1 photo at 4:5; 2 side by side at 4:5; 3 as a large left photo with two stacked; 4 as a 2×2 grid.
  - A grey block at the final size while loading.
  - An icon and "Tap to retry" if a photo fails, with a target of at least 48 dp / 44 px.
  - Each tile is a button labelled "Photo n of N from {author}'s post".
- **Team card:**
  - Square initials badge; team name; author · time.
  - Condensed (Barlow Condensed) uppercase headline. It is uppercase on display only; screen readers get normal case.
  - Optional hero: the first photo full width at 4:5, with the headline over a dark fade and a "Team update" label. White text must keep 4.5:1 contrast over a white photo.
  - Any other photos go in the grid below.
- **Gallery:**
  - Full screen; swipe or arrow keys between photos; pinch to zoom.
  - Close returns focus to the tile.
  - Shows "n / N".
  - App: extend `ui/core/ui/photo_viewer.dart` to take image bytes and several photos. The profile-photo viewer keeps working.
  - Website: extend `components/ui/PhotoViewer.tsx` to take resolved sources and several photos.
- **Performance:**
  - App: decode at tile size (`cacheWidth`), and don't reload bytes on rebuild.
  - Website: `aspect-ratio` boxes so nothing shifts, `loading="lazy"`, `decoding="async"`.

## Slices and lanes

At most 3 implementation agents at once. Every app slice has a website counterpart, and tests are mirrored.

| Slice | App (lane A) | Website (lanes B/C) | Estimate |
|---|---|---|---|
| 0. Tokens | `theme.dart`: card shadow/elevation, card radius 20, photo radius 14, dark surface step | `site.css`: `--shadow-card`, `--radius-card`, `--radius-photo` | 0.5 d each |
| 1. Gallery | `photo_viewer.dart` bytes and multi-photo mode; remove the ad-hoc dialog in `team_post_widgets.dart` | `PhotoViewer.tsx` multi-photo mode; `MemberImage` passes its resolved source | 1.5 d each |
| 2. Photo grid | new `ui/core/ui/post_photo_grid.dart`; replaces the photo code in `post_widgets.dart` and `team_post_widgets.dart`; the composer's thumbnails keep working | new `components/PostPhotoGrid.tsx`; replaces `.post-images` (`app.css`, `member.css`, `team_hub.css`); retry on failure | 2.5 d each |
| 3. Player card | `UserPostCard` and `_EmbeddedPost` (`post_widgets.dart`) | `PostCard.tsx`, scoped class `.post-float` (lane B) | 3 d each |
| 4. Team card | `TeamPostCard` (`team_post_widgets.dart`) | `team/TeamPostCard.tsx`, new `team-post.css` (lane C) | 3 d each |
| 5. Rollout check | every surface listed above, goldens | Playwright route sweep with screenshots | 1.5 d each |

**Order:**
1. Slice 0 is committed first, since everything depends on its tokens.
2. Slices 1 and 2 run next, on the app (lane A) and the website (lane B) in parallel.
3. Slices 3 and 4 follow. Lane C (website team card) can start on the badge, headline and chip before the grid lands.
4. Slice 5 runs last.

**Files not to touch:**
- the footer: `post_footer.dart`, `PostFooter.tsx`
- reactions: `useReaction.ts`, `lib/client.ts`, the app's reaction controller and repository

**Shared rules for the website CSS:** `.post` is shared with the composer, comments and score cards, so use new class names. `app.css` and `member.css` belong to lane B, and `team_hub.css` to lane C.

## Acceptance criteria (both platforms)

1. The cards match the layout above in light and dark themes, at 320, 375 and 430 px (and 1280 px on the website).
2. Each photo count from 1 to 4 uses the stated layout. Nothing jumps between loading and loaded.
3. A failed photo shows "Tap to retry", and the retry reloads it.
4. Tapping photo n opens the gallery at photo n. Swipe and arrow keys move between photos, and closing returns focus.
5. "…more" appears only when the text is longer than 3 lines, and opens the post page, which shows the full text.
6. Team posts:
   - The hero appears only when the post has a photo.
   - The chip appears only where it does today.
   - The pinned label and admin menu are unchanged.
7. There is no change to menus, report and block, reposts, workouts, events, pinning, reactions, comments or permissions. The existing tests for these pass without edits.
8. Text at 200 % size causes no overflow.
9. Targets are at least 48 dp in the app and 44 px on the website.
10. Photos have meaningful labels, focus order is header → text → photos → footer, and axe finds no new violations.
11. No hard-coded colours: tokens only.

## Tests

- **App:**
  - widget tests for each photo count, loading/error/retry, gallery open/swipe/close, the "…more" rule, large text and semantics
  - goldens in light and dark (Windows only)
  - the existing post, team-post, report, workout and score tests stay green
- **Website:**
  - Vitest component tests mirroring the app tests
  - axe checks
  - Playwright screenshots at 375, 768 and 1280 in light and dark
  - the existing ForYou, ScorePosts, TeamPostReactions and Q6 tests stay green
- **Physical device:** scrolling a long feed of 4-photo posts (memory and smoothness), the gallery's swipe and zoom on an iPhone, and dark mode.

## Risks

- **Golden churn:** every post and team-post golden changes. They can only be regenerated on Windows.
- **Memory in long photo feeds:** mitigated by decoding photos at tile size.
- **Shared CSS:** `.post` changes could leak into other components. Mitigated with scoped class names.
- **Accidental logic changes:** the cards hold menus, block filtering, reposts and pinning. Restyle the layout only, and keep the existing tests unchanged.
