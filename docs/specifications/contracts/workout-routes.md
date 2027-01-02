# Workout routes stored apart from posts

Owner approved 2027-01-01, for before January 18. **Why:** a post's queries can't check blocks, so a blocked member can list an author's public posts and read `workout.route`. A route shows where someone goes. Words and numbers stay as they are.

## 1. Data
- `posts/{postId}/private/route`: `{ authorId, path, splitsMi, splitsKm, elevationGainM? }`. `authorId` is the post's. The other fields are `WorkoutRoute`'s, unchanged.
- The post's `workout` no longer holds `route`. It holds `hasRoute: true` when there is a route document, and no `hasRoute` otherwise.

## 2. API (0.71.0)
- `POST /v1/posts` is unchanged for callers: it still takes `workout.route`, so installed apps and queued posts keep working. It writes the post without the route, `hasRoute: true`, and the route document, all in one atomic write. `hasRoute` from a caller is refused.
- No response ever contains a route or `hasRoute`, except the member's own data export, which includes their routes (old and new place).
- Deleting a post deletes its route document.

## 3. Rules
- `get` of `posts/{id}/private/route`: signed in, may see the post (`canSeePost`), and no block either way with the author. A missing route document of a post the reader may see reads as missing, not refused. No `list`, no client writes.
- A client can't set or change `hasRoute`. In step 4 (section 6) a client also can't put a `workout.route` in a post. An author's other direct edits still work on a post with `hasRoute`, and on an old post that still holds a route if they leave it as it is.

## 4. Functions and script
- A deleted post's route document goes with it (`follows` group, `cleanUpUserPost`), and with a deleted account.
- `firebase/functions/scripts/backfill-workout-routes.mjs`: moves old routes. Dry run unless `--apply`; safe to run twice; each post in a transaction; prints counts only, never ids with places. Needs an explicit project id and refuses production without its own flag, as the other scripts do.

## 5. App and website
- Show the map from the route document. Read it only when the post has `hasRoute` (app) or is a recorded workout near the screen (website), once per post and member, in memory; forgotten on sign-out.
- Until the backfill has run, a route still inside the post is used as before.
- While loading: the map's space, without a map. Refused, offline or missing: the post without a map and without splits or climb. No error is shown.
- The author's own new or queued post shows its map from what they recorded.
- Splits and climb come from the route document too.

## 6. Order on dev: readers first (each step needs the owner's approval)
App 0.0.126 and website 0.99.15 read a route only from the post, so nothing stops writing the old place, and nothing is moved, until their successors are out.
1. **Readers.** App 0.0.127 and website 0.99.16 read both places. Safe on today's rules and API: with no `hasRoute`, nothing new is read (app); a refused or missing route document falls back to the post (website).
2. Firestore rules for the route document and blocks, without yet refusing a route inside a post; the `follows` and `browse` functions.
3. When testers have app 0.0.127: API 0.71.0, then the backfill.
4. Then the rules that refuse a route inside a post.

Until step 3 is done, a blocked member can still list public posts with routes in them.

## 7. Details
- `hasRoute` is added by the server after validation. It never reaches `workoutSchema` (strict) or a public view: both `postView` copies (API and `browse` functions) leave it out with `route`.
- The backfill changes only `workout` on the post. It doesn't touch `updatedAt`, and mustn't cause a notification, a feed change or a repeat of the text or photo checks that alters the post.
