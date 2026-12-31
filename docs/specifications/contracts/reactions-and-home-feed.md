# Reactions and the single Home feed

**Status:** APPROVED by the owner on 2026-12-09 (plan, then this contract and schema). Deploys, the dev backfill, issues and pushes are still separate gates (§11).
**Branch:** `feature/home-feed-reactions`, from `feature/jan-4-release` at `3f18178c`.
**Target:** Jan 4 founding beta. Slices 1–4 must land; slice 5 has a cut line on Dec 22 (§10).
**Shared code:** `packages/shared/src/reactions.ts` and `packages/shared/src/home_feed.ts`, tested in `packages/shared/test/reactions.test.ts`.

**Owner decisions (2026-12-09)**
- **D1. Home has one feed.** The tabs go. The feed holds posts from people the member follows, their teams, followed teams and followed tournaments, with suggestions mixed in. This reverses UI-Q10.
- **D2. Suggested posts are popular public posts,** ranked by the API: about one in every 5 items, labelled "Suggested".
- **D3. Reactions replace likes:** 👍 like, ❤️ love, 🔥 fire, 👏 clap, 😂 haha, 😮 wow. Each person has one reaction per item, or none.
- **D4. Reactions apply to** player posts, team posts (this pulls PL-A17's team-post likes forward), and comments on both. There is a "who reacted" list.

## 1. Storage [SCHEMA]

**Reaction documents**

| Item | Reaction document |
|---|---|
| Player post | `posts/{postId}/reactions/{uid}` |
| Comment on a player post | `posts/{postId}/comments/{commentId}/reactions/{uid}` |
| Team post | `teams/{teamId}/posts/{postId}/reactions/{uid}` |
| Comment on a team post | `teams/{teamId}/posts/{postId}/comments/{commentId}/reactions/{uid}` |

- **Fields:** `{ uid: string, type: ReactionType, createdAt: Timestamp, updatedAt: Timestamp }`.
- **Why `uid` is a field as well as the id:** it lets the collection-group query `reactions where uid == X` find a person's reactions, for account deletion.

**Totals on the parent document (post, team post or comment)**
- `reactionCounts: { like?: n, love?: n, … }`, the people per type. Types at 0 are removed.
- `reactionCount: n`, everyone who reacted.
- The ranking query and old builds use the total.

**Writes**
- Only the API writes these, in **one transaction** per request:
  1. Read the parent and `reactions/{uid}`.
  2. Work out the new counts with `applyReaction` (shared).
  3. Write the reaction document, or delete it.
  4. Write `reactionCounts` and `reactionCount`.
- Setting the same type again, or removing a reaction that doesn't exist, writes nothing.
- **Cap:** `postReactionMax` (20,000) people per item. Going past it returns 412, as the cap on likes does today. Changing your type is still allowed at the cap.

**Transition: `likedBy`**
- **Retired 2026-12-16 (HF1 M2, API 0.67.0).** The API, functions, app (0.0.113) and website (0.99.0) no longer read or write `likedBy`. `/like` routes still answer, as a 👍 reaction, and the data export's `likedPosts` is derived from the member's 👍 reaction documents. Leftover `likedBy` fields are deleted by `firebase/functions/scripts/remove-liked-by.ts` (dry run by default; `--apply`; dev or emulator only), which skips any item whose `likedBy` has a uid with no reaction document. Before retirement the API kept `likedBy` in step for old builds; the notes below describe that transition.
- **Removed in a follow-up issue** once the owner retires builds older than reactions. **[A]** Whether old builds are still on TestFlight on Jan 4 is the owner's call.
- **Repost documents** (`r_{orig}_{uid}`): reacting to a repost reacts to its original, as liking does today.

## 2. Firestore rules [RULES]
- `match /{path=**}/reactions/{uid}`: `allow read, write: if false`. The API uses the Admin SDK.
- Player posts, team posts and comments: no client may change `reactionCounts`, `reactionCount` or `likedBy`.
  - This removes the `likedBy` self-toggle on `posts/{id}` (`firestore.rules:2701-2711, 2781-2790`) and on comments (`:2842-2844`).
  - The app already likes through the API (`user_post_repository_firebase.dart:482-487`) and the website does too, so no current client writes `likedBy`. **[A]** Lane A greps both apps to confirm before removing it.
- `create` rules for those documents must not accept `reactionCounts`, `reactionCount` or `likedBy` on a new document, or accept only empty values. Lane A picks one and tests it.
- **Rules tests that change on purpose** (`firebase/functions/test/rules/firestore.rules.test.ts`):
  - 3700 "lets anyone like a post…" becomes "no client writes likedBy or reaction counts".
  - 3813, the same for comments.
  - Add: reaction documents can't be read or written by anyone, including the author and the reactor.
  - The repost tests (3714) stay: reposting still writes `repostedBy` directly.

## 3. API [CONTRACT]
**General**
- All routes need a signed-in caller (`requireCaller`) and use the same error shapes as `posts/routes.ts`.
- `:type` and query values are validated with the zod schemas in `reactions.ts`.
- Writes are rate-limited the same way as likes today.

### 3.1 React and un-react

| Route | Item |
|---|---|
| `PUT /v1/posts/:id/reaction` `{type}` · `DELETE /v1/posts/:id/reaction` | Player post (its original, for a repost) |
| `PUT\|DELETE /v1/posts/:id/comments/:commentId/reaction` | Comment on a player post |
| `PUT\|DELETE /v1/teams/:teamId/posts/:postId/reaction` | Team post |
| `PUT\|DELETE /v1/teams/:teamId/posts/:postId/comments/:commentId/reaction` | Comment on a team post |

- Each returns `ReactionResult { reaction, counts, total, top }`.
- **Old routes stay:** `PUT|DELETE /v1/posts/:id/like` and `…/comments/:commentId/like`.
  - PUT sets `like`, replacing another type.
  - DELETE removes whatever reaction the caller has.
  - They still return `LikeResult`, with `likeCount` = total.

**Checks (all must be tested)**

| Check | React (PUT) | Remove (DELETE) |
|---|---|---|
| Caller can see the item (player post: `checkSeesPost`; team post: a member, or the post is `public`; comment: its parent post) | yes, 404 if not | yes, 404 if not |
| Not blocked either way with the author (`refuseBlocked`) | yes | yes (today unlike skips this) |
| Not muted or suspended (`checkNotMuted`) | yes | no (taking one back is always allowed) |
| Account OK (the account gate) | yes | yes |
| Comment: the parent post exists and is visible (today skipped if the parent is missing) | yes | yes |
| Team-post comment: the caller is a member of the team (owner, 2026-12-10: members only, matching who can read team-post comments; non-members can still react to a public team post itself) | yes | yes |
| Score posts (`kind: "score"`) | can be reacted to | — |

### 3.2 Who reacted
- **Routes:** `GET …/reactions?type=&after=`, under each of the four item paths in §3.1.
- **Returns** a `ReactorPage`: `reactorPageSize` (50) per page, newest first, and an opaque `next` cursor (`after`).
- **Visibility** is the same as reading the item, or 404. People blocked either way with the caller are left out. Accounts that have been deleted or hidden are left out.
- **Fields:** `name` and `photoUrl` come from `profiles/{uid}`, the same data the comment list shows. It never includes email, age or private-profile details beyond the card.
- **Index:** `reactions(type ASC, createdAt DESC)`, COLLECTION scope, for the filtered list. The unfiltered list uses the single-field `createdAt` index.

### 3.3 State: "my reaction"
- `GET /v1/posts/state?ids=` (exists) adds `myReaction` and `reactions` to each `PostState`.
  - **Fix:** a post the caller can't see is now left out. Today it returns counts for private posts.
- **New:** `GET /v1/teams/posts/state?refs=teamId/postId,…`.
  - Up to `teamPostStateLimit` (50) refs.
  - Returns `TeamPostStates` (`Record<ref, TeamPostState>`): `ReactionState` plus `canListReactors` (owner, 2026-12-11, design review / security P2-2). It is false for non-members of youth, private-host and drafted-league teams (S1); clients then show the totals without the tap target that opens "who reacted". The list route keeps its own check.
  - Posts the caller can't see are left out.
- **New:** `GET /v1/posts/:id/comments/reactions/mine` and `GET /v1/teams/:teamId/posts/:postId/comments/reactions/mine`.
  - Return `MyCommentReactions`: only the comments the caller reacted to.
  - Totals for comments come with the comments (`reactionCounts`), read live as today.

### 3.4 Feed responses
- `PublicPost.reactions` is filled wherever `likeCount` is today: `browse/model.ts:74` and the functions copy at `firebase/functions/src/browse/model.ts:69`.
  - It is `summarizeReactions(data.reactionCounts)`.
  - `likeCount` becomes `reactions.total`.
- `PublicTeamPost` gains `reactions` and `commentCount` where the API serves team posts.

### 3.5 Suggested posts: `GET /v1/me/suggested`
- **Response:** a `SuggestedPage { items: SuggestedItem[] }`. At most `suggestedMax` (30) items, best first, in one batch with no paging. The rate limit is the same as `/v1/me/home` (60 per minute).
- **Candidates:** from the last `suggestedWindowDays` (7) days, newest first, up to about 300 of each kind:
  - player posts with `private == false`
  - team posts with `public == true`, through a collection-group query on `posts`. Top-level player posts have no `public` field, so the query only finds team posts.
  - **[INDEX]** This needs `posts (public ASC, createdAt DESC)` with COLLECTION_GROUP scope.
- **Score:** `suggestedScore(...)` (shared), using `reactionCount`, `commentCount` and the `repostedBy` length.
- **Removed from the candidates (each needs a test).** Moderation deletes content (there is no hidden state), so "hidden by moderation" needs no filter (lane A, 2026-12-10):
  - the caller's own posts
  - authors the caller follows, and teams they follow or are a member of
  - posts whose tournament the caller follows (those are already in the feed)
  - authors blocked either way with the caller, or muted or suspended
  - private profiles, age-hidden authors, and authors under 18
  - posts of youth-level teams (club-age rule, visitor-access memory)
  - `kind: "score"` posts
  - reposts (the original can be suggested instead)
  - posts with 0 engagement (score 0)
  - posts the caller has already reacted to
  - posts hidden by moderation, or whose author's account is deleted
- **Not personalised beyond follows.** There is no location or division matching.

## 4. Cloud Functions (`notifications` group, plus clean-up) [DEPLOY]

**Triggers: `onDocumentWritten` on each of the four reaction paths**

| Change | What happens |
|---|---|
| Created | One notice to the item's author (not for reacting to your own), folded as today: `likes_{postId}`, `commentLikes_{postId}_{commentId}`, plus new team keys `teamPostReactions_{teamId}_{postId}` and `teamPostCommentReactions_{teamId}_{postId}_{commentId}` |
| Type changed (an update) | No new notice. The folded entry may show the newest emoji |
| Deleted | Retract the reactor from the folded entry (`retract`) |

- **Notice text:** "Ben reacted 🔥 to your post". The fold reads "Ben and 3 others reacted to your post".
- **Settings:** the "Likes, reposts and followers" category (`account.ts:75`) is renamed "Reactions, reposts and followers". The stored key stays, so it's copy only.
- `deliver.ts` re-checks that the reaction document still exists before sending, instead of checking `likedBy`.
- **Removed:** `postLiked` and `commentLiked`. Otherwise every reaction notifies twice through `likedBy`.
- **Team-post pushes:** a team-post author is notified the same way. **[A]** Team posts have no notification category today. They use the same category as player posts.

**Clean-up**
- **Deleted items.** When a player post, team post or comment is deleted, its `reactions` subcollection goes with `recursiveDelete`: in `postRemoved` (`triggers.ts:604`), plus team-post and comment delete triggers. Lane A adds these where none exist.
- **Account deletion** (`account/functions.ts:319` `removeReactions`):
  - Query the collection group `reactions where uid == X`.
  - For each match, delete it and decrement the parent's counts in a transaction. Batch these, 500 per round.
  - Keep the `repostedBy` removal.
  - **[INDEX]** This needs a collection-group single-field override: `reactions.uid` ASC.
  - It also fixes the existing gap where comment likes were left behind (B-B3).
- **Duplicate notices.** The triggers must cope with running twice for the same event: the fold uses the reactor's uid as a set member.

## 5. Indexes (`firebase/firestore.indexes.json`) [INDEX]
1. `posts`: `public ASC, createdAt DESC`, **COLLECTION_GROUP** (for suggestions).
2. `reactions`: `type ASC, createdAt DESC`, COLLECTION (for the filtered "who reacted" list).
3. Field override: `reactions.uid` ASC, **COLLECTION_GROUP** (for account deletion).
4. `posts`: `private ASC, createdAt DESC`, COLLECTION (for suggested players' posts; added by lane A, approved by the owner on 2026-12-10).
5. Field overrides: exempt `reactionCounts` from indexing on `posts`. Optionally exempt `likedBy` and `repostedBy` too; it's cheap and avoids 20,000-entry index fan-out.

## 6. Backfill (dev only) [DATA]
- **Script:** `firebase/functions/scripts/backfill-reactions.ts`, owned by lane A.
  - For every `posts/{id}` and every comment with `likedBy`, write `reactions/{uid}` = `{type: "like", createdAt: post.updatedAt ?? now}`, then set `reactionCounts` and `reactionCount`.
  - Safe to rerun: existing reaction documents are kept.
  - Dry run by default; `--apply` to write.
  - Uses the emulator unless given `--project hylite-dev` (or the dev project id), with the owner's approval.
- **No notifications:** the triggers ignore documents whose `createdAt` is older than the deploy, or the script sets `backfill: true`, which the triggers skip. Lane A picks one and tests it.
- **Not run on prod.** Prod isn't set up; it gets the script during its DB clean-up.

## 7. App (Flutter): lane B
**Home**
- **Single feed.** `home_screen.dart` loses `_Tab` and `_TabRow`, and the composer is always at the top. `HomeViewModel` keeps `feed` (`HomeFeed`, not `teamsOnly`) and drops `_teamFeed`, `community`, `openTeams` and `openCommunity`. `CommunityFeed` is deleted, since only Home used it.
- **Suggestions.** A new `SuggestedFeed` (ChangeNotifier) is loaded with the feed and on refresh.
  - It calls `/v1/me/suggested`, then watches each item live: `watchPostsByIds` for player posts, and a team-post watch-by-id (added to `TeamPostRepository` if missing).
  - If it fails, Home shows the main feed alone, never an error for suggestions.
- **Mixing.** A Dart port of `interleaveSuggested` and `suggestedFeedKey` in `lib/domain/models/feed_item.dart`. A "Suggested" label sits above each suggested card, with a reason line: "Popular in the community".

**Reactions**
- **Model.** `lib/domain/models/reactions.dart` holds Dart ports of `reactionTypes`, the emoji, the labels, `summarizeReactions` and `applyReaction`.
- **Controller.** A `ReactionsController` (ChangeNotifier), one per screen, created with the screen's view model.
  - It keeps state per item (key: `user/{id}`, `team/{t}/{p}`, `comment/{…}`): `myReaction`, plus pending optimistic counts.
  - It fetches through a batching `ReactionStateRepository`, a port of `apps/web/lib/postState.ts`: about 50 ms of batching, up to 50 ids per request.
  - Calls run per item, so a tap on another post is never dropped (today's shared `toggleLike` drops it).
  - On error it rolls back and shows a snackbar.
  - Shown counts are the live document's `reactionCounts`, plus the pending change until the snapshot confirms it.
- **Widgets** (`lib/ui/core/ui/`): `ReactionButton`, `ReactionPicker`, `ReactionSummaryRow` and `ReactorsSheet`.
  - Tap gives `like`, or removes the current reaction.
  - Long-press opens the picker, with haptics.
  - Screen readers get `customSemanticsActions`, one per reaction plus "Remove reaction". The label is, for example, "Reaction: Fire. Double tap to remove."
  - Tapping the summary opens `ReactorsSheet`: an "All" tab, then one tab per type that has reactions, paged.
- **Used in:** `_PostFooter` (`post_widgets.dart:487`), `TeamPostCard` (`team_post_widgets.dart`), and the comment rows on post detail and team-post comments.
- **`PostActions`** keeps reposts. Its like code moves to the controller. `UserPost` and `TeamPost` gain `reactions` (read from `reactionCounts`). Since app 0.0.113 `likedBy` is not read at all; a missing `reactionCounts` means no reactions.
- **Fixtures** (Dart is the reference): `test/shared_fixtures/post_reactions_fixtures_test.dart` and `home_feed_fixtures_test.dart` write `packages/shared/fixtures/post_reactions/*.json` and `home_feed/interleave.json`. Lane A adds the TypeScript fixture tests at integration.

## 8. Website (Next.js): lane C
**Home**
- **Single feed.** `Dashboard.tsx` removes the feed `SegmentedTabs`. The feed is `useForYou` (full) plus `/v1/me/home` pages plus `/v1/me/suggested`, mixed with the shared `interleaveSuggested` (main ended = no `next` and every live source exhausted).
- **Old links.** Any `?tab=` value is dropped with `router.replace`.
- **Everyone.** `/community` stays the place to browse everyone. Home links to it from the end of the feed ("See more from the community").
- **Composer:** always shown.

**Reactions**
- `PostActions.tsx` swaps Like for `ReactionButton` (`components/reactions/`):
  - A click toggles `like`.
  - Hovering for 400 ms, the ▾ button (Enter on it), a long-press on touch, or Arrow-down / Arrow-up on the main button opens a `role="menu"` picker. Arrow keys move, Enter picks, Escape closes and returns focus.
  - Enter and Space on the main button act as a plain click (toggle 👍), as for any button (orchestrator, 2026-12-10, from lane C's question).
  - `aria-pressed` and the label say the current reaction.
- **Counts.** `ReactionSummary` opens `ReactorsDialog` (the existing `Dialog`, with tabs per type and paging).
- **State.** `lib/postState.ts` is extended for team-post refs (`/v1/teams/posts/state`).
- **Also:** `TeamPostCard.tsx` and `Comments.tsx` and `TeamPostComments.tsx` get reactions. Notification copy changes in `Notifications.tsx:223`.

## 8a. Post footer layout: Facebook/LinkedIn style (owner, 2026-12-10)
This replaces the footer layout in §7 and §8 on **both** platforms. It applies to player posts (including reposts and suggested posts) and team posts. Each platform keeps its own design system.

**1. Counts line** (shown only when there is something to count)
- **Left:** the top 3 reaction emoji as a small overlapping stack.
  - If the user reacted: "You and N others", or "You" alone.
  - Otherwise the total, e.g. "12".
  - Tapping it opens who reacted (sheet in the app, dialog on the website).
- **Right:** "4 comments · 2 reposts". Each part is hidden at zero.
  - Tapping comments opens the comments, the same as the Comment button.
- Muted caption style. If every count is zero, the line is hidden.

**2. Divider:** a thin full-width line in the `border` / `--line` token.

**3. Action row:** buttons with an icon and a word side by side. Each button is as wide as its content (plus padding), and the buttons are spread evenly across the row (space-between / space-around), as on Facebook and LinkedIn phones. Owner, 2026-12-10, replacing equal-width buttons: these never fit four words on a 390-wide phone. No stacked icon-over-word variant.
- Player posts: **Like · Comment · Repost · Send**.
- Team posts: **Like · Comment** for members, **Like** alone for non-members.
- Not reacted: 👍 outline icon + "Like", in muted.
- Reacted: the reaction's emoji + its name ("🔥 Fire"), in its colour:

| Reaction | App token | Website token |
|---|---|---|
| like | `accentInk` | `--accent-ink` |
| love | `error` | `--error` |
| fire, clap, haha, wow | `highlightInk` | the website's highlight-ink equivalent |

  - No new colour tokens.
- Tap: 👍, or remove your reaction.
- Press and hold (app and touch web), or hover for 400 ms (web mouse): opens the picker above the button, as before.
- Repost keeps its current behaviour (repost or undo, plus a note), shown as "Reposted" in the accent colour once reposted.
- Words drop to icon-only, all four together, when the content-sized buttons don't fit at their normal size (measured), when the card is under 320 dp/px wide, or at a text scale of 1.5 or more. Labels are never scaled down individually. Every button keeps its full name for screen readers. Targets are at least 48 dp in the app and 44 px on the website.

**4. Website keyboard and screen readers**
- The separate ▾ button is removed.
- The Like button opens the picker with ArrowDown or ArrowUp. It carries `aria-haspopup="menu"`, `aria-expanded` and a visually hidden hint ("Press down arrow for more reactions").
- It keeps `aria-pressed` and the click toggle, per the 2026-12-10 Enter decision.

**5. Comments: Facebook comment style**
- The meta line under a comment reads "2h · Like · Reply".
- "Like" becomes the reaction's name in its colour once you react. Press and hold or hover opens the picker.
- A small pill on the comment's bottom corner shows the top emoji + total. Tapping it opens who reacted.

**6. UI review fixes in the same change (2026-12-10)**
- **App:**
  - The picker is placed correctly with a notch or status bar inset. It flips below when there's no room and is clamped on screen. Test this with a 59 dp top padding.
  - The picker has the semantic label "Choose a reaction".
  - "All reactions, 12" is read with its count.
  - Literal paddings and sizes in the reactors sheet move to tokens.
- **Website:**
  - The picker is measured against both edges and the top. It flips below and is clamped, and re-measured on resize. Test at 320 px.
  - Picker choices are at least 44 px. The counts line's targets are at least 44 px tall.
  - The reaction button's state-load failure shows a retry, not a button that stays disabled.
  - The reactors dialog falls back to "Someone" for an empty name.
  - The Home feed error has a Try again button (shared `ErrorState`) and loading has `role="status"`.
  - Touch long-press suppresses the iOS callout and text selection.

## 8b. Security review follow-ups (review 2026-12-10; owner decisions the same day)
**Owner decisions**
- **S1. Youth teams.** On a youth team's public post, non-members may react and see the totals. Only members may see the list of who reacted; anyone else gets 404. The same members-only rule covers private-host and drafted-league teams (`isYouthHost` / `isPrivateHost`, as in `browse/service.ts`). This revises §3.2.
- **S2. `likedBy` during the transition holds only 👍 reactors.**
  - Changing from 👍 to another reaction removes the uid. Changing to 👍 adds it.
  - Old builds show the 👍 count.
  - This revises §1's "everyone who reacted".
- **S3. Removing your own reaction is always allowed.** DELETE `…/reaction` (and the `/like` alias DELETE) skips the visibility and block checks only when the caller has a reaction document on the item. It then removes that document and decrements the counts. A caller with no reaction goes through the normal visibility and block checks, so the totals of an item they can't see never leak (owner, 2026-12-10). If the item is missing, it returns 404.
- **Notification cooldown record (owner-approved schema addition, 2026-12-10).** `users/{uid}/reactionPushes/{entryId}__{reactor}` records the last reaction push, with an `expireAt` timestamp one day ahead. Rules deny all client access. A Firestore TTL policy on `reactionPushes.expireAt` deletes old records; setting that policy on dev is a deploy step for the owner.

**Fixes, no decision needed**
- **Rate limits and pushes:**
  - A route write limit of 30 per minute on every PUT `…/reaction` and the `/like` aliases.
  - A per-reactor, per-item push cooldown (10 minutes) that survives a retract, so reacting and un-reacting in a loop doesn't spam the author.
- **`comments/reactions/mine`:** its own read limit of 30 per minute.
- **Caching:** cache the caller's block set and their suggestions for 60 seconds.
- **Who-reacted cursor:**
  - Make it opaque and signed (HMAC with an existing server secret, never a new secret file), or otherwise impossible to decode to a uid.
  - A malformed or tampered cursor returns 400, never 500: Timestamp range, `isDocId`.
- **Suggestions fail closed:** if an author's adult age can't be confirmed (report mode, or `ageOk` missing), they're left out.
- **Blocks:** check per candidate (`getAll` on `users/{caller}/blocks/{id}`) instead of a capped list.
- **Backfill:** recount inside a transaction.
- **Re-notifying:** switching type from a pre-backfill `likedBy` like doesn't notify again.
- **Account deletion:** the loop throws when a round removes nothing.
- **Deleted team posts and team comments:** their folded reaction notices are removed.
- **"Download your data":** includes the person's reaction documents (path, type, time).

## 9. Tests that change on purpose (owner sees each one in the completion report)
**Removed for D1**
- `apps/web/tests/e2e/h1-home.world.spec.ts`: three tabs becomes one feed plus a Suggested card.
- `n9-tabs-keys.world.spec.ts`: the Home feed-tab cases are removed; other screens' tab cases stay.
- `apps/mobile/test/ui/home_test.dart:1039` "keeps the three feed tabs" becomes "one feed, no tabs".
- The Community-tab VM tests (`home_test.dart:393-519`, `test/data/community_feed_api_test.dart`): removed with `CommunityFeed`.
  - The `/v1/feed` API tests stay, because the website's `/community` page uses that route.

**Replaced for D3 (old assertions kept as alias tests)**
- `test/ui/post_actions_test.dart` and the API `posts.test.ts` like cases.
- The rules tests in §2.

**Regenerated**
- Goldens: `home_h1.*` and `q4_post.*`, on Windows only.

## 10. Slices and cut line
1. **Contract** (this document and the shared code), rules, rules tests, indexes and the backfill script. Lane A.
2. **Player-post reactions:** API (§3.1, 3.3, 3.4), triggers and clean-up (§4); app and website buttons, picker and summary. Lanes A, B and C.
3. **Single feed** without suggestions. Lanes B and C.
4. **Suggested posts:** API §3.5, app and website mixing. Lanes A, B and C.
5. **Team-post and comment reactions, and the "who reacted" list:** §3.1 rows 2–4, §3.2, and the app's and website's sheets and dialogs. Lanes A, B and C.

**Cut line:** if slice 5 isn't QA-clean by **Dec 22**, it moves to the Jan 18 release.

## 11. Owner gates
- [x] This contract and the shared code (schema, indexes, endpoints): approved 2026-12-09.
- [ ] The rules change, then a dev deploy of rules and indexes.
- [ ] The API deploy to dev (Cloud Build; the owner runs services replace).
- [ ] The `notifications` function group deploy to dev, and the clean-up triggers' group.
- [ ] The backfill `--apply` on dev.
- [ ] GitHub issues, one per slice, each with app and website tasks.
- [ ] Each slice's completion. Any push or pull request.
