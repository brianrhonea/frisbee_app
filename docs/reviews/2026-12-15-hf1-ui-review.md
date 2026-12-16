# HF1 UI/UX and accessibility review (read-only, nothing modified)

Branch feature/jan-4-release at 6fb54eb1. Repo root: C:\Users\brian\Git\frisbee_app.

## Basis and limits (read this first)

- I did not open `Stall10_UI_Implementation_Guide.md`, `ui-migration-plan.md` or the four mock-up boards. Brand and token judgements rest on `design-tokens.md`, the three contracts and the token files (`site.css`, `theme.dart`) only.
- Evidence I did open:
  - Web screenshots: `review/web/postcard-cards` (home and team at 375/1280, light and dark), `review/web/reactions/picker_375.png` and `picker_1440.png`, `review/web/cover-cards/discover_375_*`, `review/web/H1-home/H1-home_375_light_dec12.png`.
  - App goldens: `post_card_player.light.360`, `post_card_team.dark.360`, `reactions_post.light.360`, `home_h1.dark.360`.
- Evidence gaps:
  - `review/app/` has no PNGs.
  - I did not open the 768 or light Home goldens.
  - The golden renders emoji as boxes, so reaction visuals are not judged from it.
  - No pictures exist of the reactors list or gallery, the web team hero, 200% text, or post cards at 360 or 1440. None of these were checked visually.
- Not reviewed in detail: web `Comments.tsx`, `TeamPostComments.tsx`, `CommentsSheet.tsx`, app `comment_tile.dart`, COV-5/6 (`teams_screen.dart`, `MyTeams.tsx`), and the app `cover_strip.dart`. I only read the comment reaction widgets (`CommentReactions.tsx`, `comment_reactions.dart`) and the app and web `CoverCard`.
- Every finding is tagged **[Approved]** (a design-system or contract clause), **[Reference conflict]** (the references disagree) or **[Optional]** (my recommendation only).
- Nothing here asks for new functionality. Where a mock-up or contract item goes beyond HF1, I say so.

## Owner decision needed: touch-target size (affects many findings)

- `design-tokens.md:77` and the brief say targets are at least 48 px.
- Contract `reactions-and-home-feed.md` §8a.3 and `post-card-redesign.md` AC9 say 48 dp in the app and 44 px on the website.
- The web HF1 code consistently uses 44 px: footer actions, picker choices, counts line, "…more", the ⋯ menu, and the team name link.
  - Files: `apps/web/components/reactions/reactions.css:27,31,52,72,90`, `PostFloat.css:12,21`, `team-post.css:15,45`.
- The app consistently uses 48. The two platforms differ in size only because the references conflict. Decide whether 44 is an approved web exception or the web must go to 48.
- Failing under either reading (regardless of the decision):
  - `.btn-small` is 36 px (`apps/web/app/site.css:293`). It is used by the Repost note form's Cancel and Repost buttons (`PostActions.tsx:187-192`). The reactors dialog uses `Button size="small"` for Close and Show more (`ReactorsDialog.tsx:77,124`). I did not confirm that `size="small"` maps to `.btn-small`, so treat that part as likely.
  - The "Sign up to react and reply" link (`.post-join`, `reactions.css:57`, `PostActions.tsx:101`) sets no min-height, so it is a text-height target. This is the signed-out footer on every post.

## Findings

### Blockers
I found no blocker. Nothing breaks core use, and the owner's "keep every feature" scope appears preserved. I could not run either app.

### Should fix

**S1. App team post: body text is centred under the hero photo. [Approved: parity with web and the card's left alignment; visual defect]**
- Evidence: `post_card_team.dark.360.png`. "Sign up by Friday." is centred, while the first card's body is left-aligned.
- Cause: the Column at `apps/mobile/lib/ui/core/ui/post_photo_grid.dart:188` sets no `crossAxisAlignment`, so `heroFooter` centres short text.
- Fix: `crossAxisAlignment: CrossAxisAlignment.stretch` (or an `Align` start) there. The web hero is left-aligned.

**S2. App post body is 14 sp; the reference says body is 16. [Approved: "Body 16, 14 only in dense lists"; the feed is not a dense list]**
- Team body is a literal `TextStyle(fontSize: 14, ...)` at `apps/mobile/lib/ui/teams/widgets/team_post_widgets.dart:120`. It also bypasses `AppText.body`.
- Player body uses `theme.textTheme.bodyMedium` (`post_widgets.dart:245,387`). `theme.dart:302-315` does not override it, so it resolves to Material's default 14 sp. I did not run the app to confirm.
- Text-only posts use 18, so one feed mixes 14, 18 and the website's 16.
- Fix: use `AppText.body` (16/24) for post and team bodies, and set `bodyMedium` explicitly if it is meant to be 16.

**S3. Web HF1 CSS uses raw rem and px sizes where type and space tokens exist. [Approved: tokens only; contracts say "tokens only"]**
- `--text-caption-size`, `--text-secondary-size` and `--text-body-size` exist (`site.css:81-84`), and `cover-card.css` uses them.
- Literals found:
  - `reactions.css`: font sizes 0.82rem, 0.85rem and 0.75rem (lines 27, 41, 85, 90, 100), emoji sizes 1.5rem and 1.25rem, gaps `2px` and `3px`, and `-24px`.
  - `PostFloat.css`: `padding: 14px`, 1.125rem and 0.95rem.
  - `team-post.css`: 1.75rem, 0.8rem, 0.75rem, `padding: 2px 10px`, `48px` fade height, 14px padding.
- The app has the same pattern: literal 14, 12, 28, 15, 18 and 26 font sizes, and `fromLTRB(14, 14, 6, 8)` in `post_widgets.dart:123` and `team_post_widgets.dart:143`.
  - Also the `PostFooter` counts text, `_FeedNote` (12 and 15), and emoji sizes in `reaction_picker.dart:105`, `reaction_summary_row.dart:62` and `reaction_button.dart:192`.
- The 14 px card padding is the contract's "about 14" but is not a token. The page edge and card padding tokens are 16.
- Fix: map to caption, secondary, body and `--space-*`, and add one card-padding and emoji-size token per platform.

**S4. App feed error and end notes are bespoke. [Approved: consistent loading, empty and error states; app already has `ErrorState` in `ui/core/ui/status_views.dart:24`]**
- `_FeedNote` (`apps/mobile/lib/ui/home/widgets/home_screen.dart:525-556`) shows a 12 px muted line with a text button. `_CaughtUp` does the same.
- The web equivalent is `ErrorState`: `role="alert"`, an icon, and a 48 px Try again button (`ErrorState` in `States.tsx:40`).
- Fix: use the shared `ErrorState` for "Couldn't load posts", and add a live-region announcement.

**S5. Web team post, hero reading order. [Approved: AC10, header, text, photos, footer; the app does it right]**
- `TeamPostCard.tsx:42-49` puts the photo button before the `<h3>` headline, so screen-reader and keyboard order is photo, then headline.
- The app sorts the headline first (`post_photo_grid.dart:136,202`).
- Fix: render the caption before the grid in DOM order and keep the overlay with CSS, or accept it and document it.

**S6. Web suggested team posts may show a comment count to non-members. [Approved: members-only comments, contract §3 and the app's `onComments == null ? 0 : post.commentCount`]**
- `TeamPostCard.tsx:185-193` and `PostFooter.tsx:72-79`: when `onComment` is absent, a plain "N comments" span still shows if `commentCount` is set. `ForYou.tsx:40` passes neither `comments` nor `commentsSheet`.
- The shared `PublicTeamPost` has an optional `commentCount` (`browse.ts:194`). Whether the suggested API fills it for non-members is unverified.
- Fix: gate the count on membership as the app does, or confirm the API omits it.

**S7. Offline state is not specific to the feed or the reactors list on either platform. [Approved: CLAUDE.md requires loading, empty, error and offline states]**
- Both platforms have a global banner: web `OfflineBanner.tsx`, app `offline_banner.dart`. Web also keeps a saved Home in `swrCache`.
- The reactors dialog and sheet show a generic "Couldn't load who reacted" or "Couldn't load. …" (`ReactorsDialog.tsx:61`, `reactors_sheet.dart:188`).
- The app's feed error reads the same offline or not. The app only passes `vm.offline` to comments.
- Fix: say "You're offline" in those error lines, or accept the banner as sufficient and record it.

**S8. Web target sizes: see the decision above. [Reference conflict, plus Approved for the 36 px and `.post-join` items]**

**S9. Light-theme outlines. [Approved: 3:1 for outlines; this is a system-level token issue]**
- `--line: #D4D4D8` on white is about 1.5:1.
- It draws the reaction picker border, the comment pill (`reactions.css:65,99`), the cover card border (`cover-card.css:2`), and the footer rule.
- If those edges are only decorative this is fine. For the picker and pill buttons, the shadow does the separating.
- Fix: decide whether a stronger border token (outline-grade) is needed; do not change `--line` here.

**S10. Web: touch long-press is the only non-keyboard route to the picker. [Approved: §8a.4 removed the ▾ button; Reference conflict with WCAG 2.5.1/2.5.7 intent]**
- The picker opens by hover (mouse only), long-press (touch), or ArrowDown or ArrowUp.
- Screen-reader users on touch (VoiceOver or TalkBack with the "touch exploration" gestures) have the hidden hint "Press down arrow for more reactions" but no on-screen arrow key. Mobile screen readers may expose no long-press.
- The app has custom semantic actions per reaction (`reaction_button.dart:204-212`); the web button exposes none.
- This needs a device check. A web fix could expose an ARIA `aria-keyshortcuts`, or a visually hidden but focusable "More reactions" button for touch AT.

### Nits / Optional

**N1. [Optional] Web hero and single photo are 4:5 at full width.**
- On a 1280 or 1440 card (about 670 px wide) the hero or single photo is about 840 px tall, taller than the viewport. There is no screenshot with a photo post.
- Consider a `max-height` or a wider desktop ratio. This deviates from the fixed 4:5 decision (D2), so it needs the owner.

**N2. [Parity] App and web differ in small ways** (each in its own design, so mostly acceptable). See the table.

**N3. Stale comments.**
- "equal-width" remains in `PostFooter.tsx:23` and `reactions.css:23`, but the contract moved to content-sized buttons.
- Fix: edit the comments.

**N4. [Approved: no new colours] Web hero scrim.** `--team-hero-scrim: 0 0 0` (`team-post.css:5`) is a local colour. The app uses `c.media` with 0.8 opacity. Consider mapping to `--media` if one exists.

**N5. Web picker: selected and focus rings are identical.** `reactions.css:76` and `:79` both draw a 2px accent outline, differing only in offset. A keyboard user cannot tell "current" from "focused" visually (state is correct in ARIA). Use a check or a fill for selected.

**N6. Web ReactionButton ARIA is verbose.**
- One button carries `aria-pressed`, `aria-haspopup="menu"`, `aria-expanded`, `aria-describedby`, `aria-label` and `title`.
- Screen readers announce "Reaction: Fire, toggle button, pressed, has popup menu, collapsed. Press down arrow for more reactions."
- This follows contract §8a.4. A device check with VoiceOver or NVDA would tell whether it is too noisy.

**N7. Web reactors dialog.** The dialog's name is "Who reacted" but its heading says "Reactions". The "All 12" tab has no "All reactions, 12" label (the app does). Reactor rows are 44 px tall (avatar 36 plus 8 padding).

**N8. App hit-areas.** Summary row and comment pill hang a 48 dp box below the bubble (`comment_reactions.dart:91`). It can overlap the next comment's meta line. This needs a device check.

**N9. App gallery.** It has no zoom buttons; pinch and double-tap only. The web has +/-. That is a single-pointer alternative via double-tap, so acceptable. Photo alt text is the generic "Photo n of N from X's post" on both platforms, and there is no per-photo text field (do not add one).

**N10. Cover cards.**
- The web discover team card uses a circular `Avatar` with an initial (`Explore.tsx:271`).
- The app uses `TeamBadge` (`explore_screen.dart:744`), and the web post header uses the square `TeamLogo`.
- Team identity is circle on one surface and square on others. Use `TeamLogo` on web for teams.
- The web cover card has a border and no shadow. The app has border plus shadow.
- In `discover_375_light.png` a card shows a solid orange strip. I could not tell whether that is a design preset or an unloaded cover.

**N11. Outside HF1.** `home_cards.dart:249` has `SizedBox(height: 82)` for the Needs you list. That will clip at 200% text. I did not verify the clip.

## Checks that passed (from code reading)

- Contrast, as computed from token values, not measured:
  - muted on white about 7.5:1.
  - `--disc-ink` amber on white about 7.9:1, and on dark about 9:1.
  - accent-ink and error also pass in both themes.
  - Hero white text sits on a 0.8 black scrim.
- Focus: visible 2px or 3px accent outlines on counts, picker, photo tiles, "…more", team name link and cover card link.
- Reduced motion is honoured in the picker (`reactions.css:80`, `AppMotion`).
- Screen-reader labels exist for: reaction count summary, "See who reacted", picker ("Choose a reaction"), photo tiles ("Photo n of N from X's post"), retry tiles, gallery ("n / N", Previous and Next), comment pill, and "…more".
- Team headlines are uppercased by CSS or `toUpperCase` with an unmodified screen-reader label.
- Photo grid reserves its final size while loading on both platforms; web uses `loading="lazy"` and `decoding="async"` (`MemberImage.tsx:71-72`); the app uses `cacheWidth`.
- The footer drops to icons together at card width under 320, text scale 1.5 or more, or measured overflow, on both platforms, with labels kept for assistive technology.
- Loading, empty and error for the feed: web `LoadingState`, `EmptyState` and `ErrorState` with retry; the app has `Skeleton` and a text note. Reactors list: both have loading, error with retry, empty and paging.
- Existing features (menus, report and block, reposts, workouts, events, pins, comments) appear preserved. I did not run tests.

## Parity table (features the same; mismatches listed)

| Item | App | Website | Mismatch? |
|---|---|---|---|
| Single Home feed, composer on top | Yes | Yes | None |
| Suggested label ("Suggested · Popular in the community") | Trending icon, ink2 label, semantics label | Text only, bold accent-ink, plain paragraph | Icon and colour differ. Web label is not tied to the card for screen readers |
| Suggestions failing | Silent | Silent | None |
| Footer: counts line, divider, content-sized actions | Yes, `spaceAround` | Yes, `space-between` | Contract says either; fine |
| Repost slot | Removed when not usable | Reserved invisibly so Send never moves | Intentional, differs |
| Repost undo | Confirmation dialog | Immediate | Behaviour differs; decide |
| Repost note | Dialog | Inline form with 36 px buttons | Web buttons under target size |
| Send | Yes | Yes (`ShareButton`) | None |
| Team post, non-members | Like only, no comment count | Like only; count text may show (S6) | Possible mismatch |
| Reactions: tap toggles like, hold opens picker | Yes, plus drag | Yes, plus hover and arrows | None |
| Picker screen-reader route | Custom semantic actions per reaction | Arrow keys only (S10) | Mismatch |
| Reacted colours | `accentInk`, `error`, `highlightInk` | Same tokens | None |
| Reactors list: All tab and per-type tabs, paging | Bottom sheet, infinite scroll | Dialog, Show more | Own design; "All" label differs ("All reactions, 12" vs "All 12") |
| Reactors list profile link | Pops sheet then opens | Link, closes dialog | None |
| "…more" | Muted label | Accent-ink bold | Colour differs |
| Photo grid layouts (1 to 4), retry, gallery | Yes | Yes | None. Gallery chrome differs; web has zoom buttons |
| Team hero fade | 56 | 48 | Differ slightly |
| Team badge | 40 | 44 | Differ slightly |
| Pinned label | Icon | 📌 emoji | Differ |
| Feed paging | "Show older posts" button | Infinite scroll with "Older posts" fallback | Own design |
| End-of-feed link to `/community` | I found none in `ui/home` | "See more from the community" | Likely mismatch; the contract §8 lists it as web only, so it is not an approved app feature. Confirm |
| Feed error | Small muted text | `ErrorState` alert | Mismatch (S4) |
| Cover cards (discover, my teams) | Border + shadow, `TeamBadge` | Border only, circular `Avatar` | Visual differences (N10) |

## Needs a device or runtime check

- Touch long-press and drag reactions on web (iOS Safari and Android Chrome), and whether the picker is reachable with VoiceOver or TalkBack on web.
- Screen-reader output for the web reaction button (N6).
- Hold-and-slide picker and haptics, photo grid and gallery scrolling, and memory in a long feed of 4-photo posts, on a physical iPhone.
- Text at 200% on every HF1 surface: browser zoom and root font-size on web (the picker's six 44 px buttons plus padding can exceed a narrow viewport at larger root sizes; I did not measure) and the OS text scale on the app. Only the code paths were read.
- Web and app at 360, 375 and 1440 with a photo post and a team hero post: pictures do not exist.
- Golden and Playwright results: I did not run any test. The golden compare is Windows-only, so I treat all goldens as not run.

## Source files referenced

Web (under C:\Users\brian\Git\frisbee_app\apps\web):
- `components/reactions/PostFooter.tsx`, `ReactionButton.tsx`, `ReactionPicker.tsx`, `ReactionSummary.tsx`, `ReactorsDialog.tsx`, `TeamPostReactions.tsx`, `CommentReactions.tsx`, `reactions.css`, `useIconOnly.ts`
- `components/PostCard.tsx`, `PostActions.tsx`, `PostPhotoGrid.tsx`, `PostPhotoGrid.css`, `PostFloat.css`
- `components/team/TeamPostCard.tsx`, `team-post.css`
- `components/ui/PhotoViewer.tsx`, `CoverCard.tsx`, `CoverStrip.tsx`, `cover-card.css`, `States.tsx`
- `components/home/ForYou.tsx`, `home_feed.css`, `useSuggested.ts`, `useInfiniteFeed.tsx`
- `components/Dashboard.tsx`, `components/explore/Explore.tsx`, `app/site.css`

App (under C:\Users\brian\Git\frisbee_app\apps\mobile\lib):
- `ui/core/ui/post_footer.dart`, `reaction_button.dart`, `reaction_picker.dart`, `reaction_summary_row.dart`, `reactors_sheet.dart`, `comment_reactions.dart`, `post_photo_grid.dart`, `photo_viewer.dart`, `cover_card.dart`
- `ui/posts/widgets/post_widgets.dart`, `ui/teams/widgets/team_post_widgets.dart`
- `ui/home/widgets/home_screen.dart`, `home_cards.dart`
- `ui/explore/widgets/explore_screen.dart`
- `ui/core/themes/theme.dart`

Pictures viewed:
- `review/web/postcard-cards/*`, `review/web/reactions/picker_*.png`, `review/web/cover-cards/discover_375_*`
- `apps/mobile/test/ui/goldens/post_card_player.light.360.png`, `post_card_team.dark.360.png`, `reactions_post.light.360.png`, `home_h1.dark.360.png`