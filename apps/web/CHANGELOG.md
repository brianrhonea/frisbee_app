# Hylite website changelog

The website's version is `version` in `apps/web/package.json`, shown in
the site's footer. Bump it with every change to the site and add an entry
here; `pnpm test` fails without one (`scripts/check-versions.mjs`).

## 0.99.16 — 2027-01-01

Workout routes are being stored apart from their posts (`docs/specifications/contracts/workout-routes.md`, step 1).
A recorded workout's map is now read from `posts/{id}/private/route` first; when that is missing or refused, the route
inside the post is used as before. Offline or any other failure shows no map and asks nothing more. Still members
only. Routes read are forgotten on sign-out. The app does the same (0.0.127). Tests:
`tests/unit/workout/RecordedWorkout.test.tsx`, `tests/unit/workout/routeForget.test.tsx`.

Editing a workout post shows the workout in the editor, read-only, with "A workout can't be changed after it's
posted.", as the app. Test: `tests/e2e/route-map.spec.ts`, `tests/unit/workout/RecordedWorkout.test.tsx`.

The Cookie Policy's table fits a 320 px phone instead of scrolling the page sideways; the words are unchanged. Test:
`tests/e2e/legal-narrow.spec.ts`.

## 0.99.15 — 2027-01-01

Near you on Discover (`docs/specifications/contracts/near-you.md`), for signed-in members, under the search card while
the All chip is on and the search box is empty: communities to join, teams to follow and athletes to follow around a
city, found from the browser's location (asked once; rounded to about a kilometre and never stored) or typed as a city
or ZIP code, within 10, 25, 50 or 100 miles. Phones get swipe rows and a "Choose a location" sheet; computers a grid
with the field in the section. The chosen place and distance stay in this browser until sign-out. Settings, Privacy:
"Suggest me to players nearby" (off at first). Needs the API's near-you routes; without them the section is hidden.
Place data from GeoNames. The app does the same. Tests: `tests/unit/near/`, `tests/e2e/near-you.spec.ts`,
`tests/e2e/near-you.world.spec.ts`.

Near you never moves an unfinished account by itself: the section says why, and only "Finish setting up" goes on.

Workout form (`docs/specifications/contracts/workout-form.md`): "Type of workout", and exercises are added from one box
above a list with a line each, with suggestions; tapping a line changes it. Same as the app's Exercises page. Tests:
`tests/unit/workout/`, `tests/e2e/workout-form.spec.ts`.

Recorded workouts show their route on a still map, with time, distance, pace or speed, climb and effort. Members only:
the browser reads the route from the post itself, which the rules allow only to those who may see the post; visitors
get the numbers. OpenStreetMap is asked for the pictures, with the site's origin and never the page. Tests:
`tests/e2e/route-map.spec.ts`, `tests/e2e/route-map.world.spec.ts`.

Privacy policy (owner-approved, January 1, 2027): Near you, "Suggest me to players nearby", and what map pictures tell
OpenStreetMap.

## 0.99.14 — 2026-12-31

The Teams page's own teams and communities are the app's new cards (`components/TeamCard.tsx`): a taller cover, the
initials over its edge, the role as a pill, then the whole name, kind, city and member count; two across on a computer.
A community's teams are inside its card behind an "N teams" button, folded at first. Search results are unchanged.
The app does the same (0.0.125). Tests: `tests/unit/CoverCardsLists.test.tsx`, `tests/e2e/cover-cards.world.spec.ts`.

## 0.99.13 — 2026-12-31

Discover (owner-approved): the week calendar, the big Coming up heading and the Your schedule button are gone. It shows the app's two cards, Coming up (tournaments and leagues, with See all) and Team events (Pickup games under the Pickup chip; community tournaments are listed there too). The Jump in shortcuts are outlined buttons. Test: `tests/unit/DiscoverEvents.test.tsx`.

Rankings has a "‹ Discover" link back, as the app's back button. Test: `tests/unit/RankingsBack.test.tsx`.

Signing out while a post or comment is on its first way out asks about it too ("1 unsent item"). Confirmed, the send is stopped and nothing is saved to go out later; before, one that then failed was kept in the browser. A post whose photos finish uploading after the sign-out is never sent. Sends from other open tabs count and are stopped too (each holds a browser lock while it's on its way).

The app does the same (0.0.124). Tests: `tests/unit/chat/SignOutUnsent.test.tsx`.

## 0.99.12 — 2026-12-31

Signing out with unsent messages asks first (owner, 2026-12-31). Every Log out and Sign out button goes through `lib/signOut.ts`. If anything of yours is still in the outbox (waiting, on its way or failed): "Sign out and delete unsent messages?", "You have N unsent message(s). They'll be deleted from this device.", Stay signed in / Sign out and delete ("unsent items" when posts or comments are among them). Confirmed, your queue is deleted here and in other open tabs, a send under way is stopped, and nothing from before is saved or sent again. With nothing waiting, sign-out is unchanged. Deleting the account clears the queue without asking. A session that ends by itself keeps the queue for that account only; other accounts' queues are never touched or counted.

Security: member requests are only made to paths under `/v1/` on the API's own origin (`apiUrl` in `lib/client.ts`); a stored queue item pointing anywhere else is dropped.

The app asks the same question (0.0.123). Tests: `tests/unit/chat/SignOutUnsent.test.tsx`, `tests/unit/ApiPath.test.ts`, `tests/e2e/zz-signout-unsent.world.spec.ts`.

## 0.99.11 — 2026-12-31

Followers and following lists (owner, 2026-12-31; `docs/specifications/contracts/follow-lists.md`). Needs API 0.69.1.

On a player's profile, Followers and Following open the lists when you may see them (public profiles, private ones you're approved for, your own), with a "Followed by" line under the name. The list is a dialog over the profile on wide screens and the whole screen on a phone, at `/players/{uid}/followers` and `/following` (not indexed), so back returns to the profile where you left it. Search, "People you follow" / "You both follow" first, Follow, Following or Requested on each row, and Show more. Your own Followers can be removed (with a confirmation); your own Following stays in Settings. The private-profile notice says what following gets you and when your request is waiting, and a private profile you can't open shows its number of posts (up to 50+).
- A search shows at most 50 people and says so. A chat no longer offers React where the server refuses it (a blocked chat, a message request not accepted or declined).

## 0.99.10 — 2026-12-31

Chat sending, receipts and the app's thread look (owner, 2026-12-31). No rules or data changes from the website.

**Instant send** (direct, group and team chats; meeting chat unchanged): the box clears at once and keeps focus (so a phone's keyboard stays open), and the message shows straight away with a clock. Quick sends go in order. Offline, timeout and 5xx/429 sends wait and go by themselves under the same id; refusals show a red "!" (retry) with "Failed to send" and Delete. Built on the outbox (`lib/outbox.ts`, `components/outgoing.tsx`).

**Receipts** (ticks in direct chats; groups have "Seen by" only): time and ticks inside the bubble: Sent (one grey), Delivered (two grey), Read (two blue). Direct chats have a "Send read receipts" switch for that chat; with receipts off on either side they stay grey. Groups always show reads ("Seen by N"). The site tells the API a message arrived (`lib/received.ts`). Delivered and the per-chat switch need the API's `deliveredAt`, `POST .../received` and `PUT .../read-receipts`; until then ticks stay at Sent. New tokens `--receipt-read`, `--receipt-read-on-accent` (the app's counterpart uses the same entries in `tokens.json`).

**Thread look, as the app** (`components/thread.tsx`): team rooms and groups are a list with each sender's photo (your own too), name, @username and profile link, team role colour, runs of 5 minutes and day dividers; one-to-one chats are bubbles without names, with day dividers and the time after 15 minutes. Inbox rows and the header show photos. One `profiles/{uid}` read per person (`lib/people.ts`). Fixed: the chat header and composer no longer overflow their card on a phone.

**Chat layout** (same version): your own bubbles reach the right edge; the failed "!" is a small mark in a 48 px tap area with "Failed to send" close under the message; the conversation header is one row, with the bell and a "⋯" menu (Send read receipts, People, Report, Block, Archive, Delete) that team rooms now share (`components/ui/CoverMenu.tsx`, with its keyboard behaviour); the composer's placeholder stays on one line; on phones the chat gives up the offline banner's line so the composer stays above the tab bar.

**Approved chat design** (same version): one-to-one time and ticks are always on their own line at the bottom of the bubble; groups and tournament chats have no ticks, show the time beside every name and a small clock under a message while it is sent (team rooms use the same clock position); times and ticks are two thirds of the message text; "Seen by N" opens a card of who has seen the message (a popover on wide screens, a sheet on phones); only one-to-one chats report "Delivered". This replaces the group ticks described above.

The app needs the same instant send and receipts (counterpart task; the app already has the thread look).

Tests: `tests/unit/chat/`, `tests/e2e/zz-chat-send.world.spec.ts`, `tests/e2e/zz-chat-look.world.spec.ts`.

## 0.99.9 — 2026-12-31

The staff page (`/staff`) no longer shows its headings to everyone (owner, 2026-12-31). `StaffOnly` renders nothing of the page until the API confirms the `staff` claim: visitors go to log in and come back, anyone who isn't staff gets the not-found page, and an unreachable API offers a retry. The page's title no longer names it either. The not-found page now says "Page not found" and has a Return home button (`PageNotFound`, shared by both). The API already refused non-staff on every staff route; that is unchanged. Known limit: sign-in lives in the browser, so the server answers `/staff` with a 200 and an empty shell, not a 404. Website only: the app has no staff page. Tests: `StaffOnly.test.tsx`, `n8-gates.spec.ts`.

## 0.99.8 — 2026-12-27

Release hardening. **API address guard:** `lib/apiBaseUrl.ts` (`resolveApiBase`, used by `lib/api.ts` and `lib/client.ts`) falls back to `http://localhost:8787` only in development and tests, or in a `next build` outside Vercel (CI). A production server or browser bundle with no `NEXT_PUBLIC_API_BASE_URL` throws, and `next.config.ts` fails any Vercel build (Production or Preview) without it. `ALLOW_LOCAL_API=1` opts in for local runs only. **Playbook (security review L2/L3/L4):** an edit made while a save is in flight keeps the play unsaved (edit counter); a new-play retry that meets a 409-as-success PUTs the current body when it differs from the first try, so later drawing isn't lost; plays read from Firestore go through `lib/playDoc.ts` (`cleanPlay`, `cleanPlays`), which repairs entries (points clamped and thinned with `decimate`, long text cut, unknown keys stripped) and skips only unrepairable ones, so one bad play no longer breaks the list; a cut is thinned to 200 points (it could reach 201); arrows stop at 100 with a status note; `playBody` clamps name and notes to 100 and 5,000. Follow-up (security review L1-L6, QA): in strict mode both addresses must parse as `https://` and not be localhost (`lib/publicUrl.ts`); the site address goes through one resolver (`lib/siteUrl.ts`, used by the layout metadata, ShareButton and TeamBanner) and a Vercel build also requires `NEXT_PUBLIC_SITE_URL`; `ALLOW_LOCAL_API` is documented as server-only. A new play's first save keeps PUTting (at most 20) until the stored body matches what's on screen, otherwise it stays on the page, unsaved, with a note; a 409 replay always sends one PUT (`postWithId` returns `replayed`). `cleanPlay` also caps name, notes and list counts (100 elements, arrows and drawings; 30 steps). Tests: `ApiBaseUrl.test.ts`, `SiteUrl.test.ts`, `PlayDoc.test.tsx`, `PlayDocQa.test.ts`, `PlaybookEditorQa.test.tsx`, more in `PlaybookEditor.test.tsx`. **Vercel:** Preview and Production need both `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_SITE_URL`.

## 0.99.7 — 2026-12-25

Playbook: plays and the whiteboard are one editor (owner, 2026-12-24). `PlayEditor` gains a Pen (four colours) that works on the setup and on any step; strokes are the play's `drawings` and stay visible during playback; undo, redo and Clear cover them; 100-stroke cap with a status note. The Plays | Whiteboard switch is gone (`?view=whiteboard` shows the single list); old whiteboards list as plays. "Blank field" (`/plays/new?board=1`) is for every member; "New play" for admins. Non-admins draw, add steps and play back but never save; before leaving unsaved changes, members who can't save are asked "Discard sketch?" and admins "Discard changes?" (the app's wording). Opening or adding a step keeps Move, Pen or Erase and drops setup-only tools, as the app does. Saved points are rounded to 4 decimals (`roundPoint` in `playBody`), roughly halving the request so heavily drawn plays fit the API's 64 KiB limit. Every save sends `kind: "play"`, so an old whiteboard becomes a play and can take steps. `/whiteboards` redirects to the playbook, `/whiteboards/new` to the blank field, `/whiteboards/:id` to the play. Removed `Whiteboard.tsx`, `whiteboard_state.ts`, `whiteboard.css` and the dead `.wb-toast` rule; logic in `play_editor_state.ts`. New tests: `playEditorState.test.ts`, `PlaybookEditor.test.tsx`, `PlaybookList.test.tsx`.

## 0.99.6 — 2026-12-16

QA follow-up: checkboxes and radio buttons in settings and event forms (for example "Allow multiple") and in the Discord import picker are 24 px, like everywhere else, instead of the 13 px browser default: two scoped rules set their size back to auto. Toggle switches are unchanged (42 × 24). `selectChevronCss.test.ts` now also fails if a scoped rule sizes a checkbox or radio back to auto.

## 0.99.5 — 2026-12-16

QA fix: dropdowns keep their arrow. The native-control baseline (0.99.1) draws the select chevron as a background image, and scoped rules that set the `background` shorthand on a select (settings and event forms, settings pages, create pages, the stats team filter, invite expiry, workout fields, audience chips, meeting device pickers and group-tournament chips) wiped it, so those dropdowns showed no arrow. They now set `background-color` only and leave room on the right for the arrow. A new unit test (`selectChevronCss.test.ts`) fails if any scoped select rule uses the `background` shorthand again. Website only: the app's dropdowns are unaffected.

## 0.99.4 — 2026-12-16

FMT1 follow-up: hosts are warned before re-publishing. When a division's games are already published, the Regenerate confirm (hosted tournaments) and the Publish a new schedule confirm (group tournaments) now also say, for pool play with a placement bracket of 6 teams in 1 pool, 10 in 2 or 16 in 4, that the division will switch to the new format for N teams, with a one-line description, but only when the published games differ in shape (game count and stages/rounds) from what the engine generates now, so a division already on the new format is not told it will switch. The scores-lost wording and the destructive confirm are unchanged; other divisions see no new sentence. App counterpart: the same wording in the Flutter app.

## 0.99.3 — 2026-12-16

FMT1: tournament formats in the shared engine (web counterpart of app 0.0.114; no web code changed). New schedules for pool play with a placement bracket: 6 teams play one pool of 6 and then semifinals, a final, a 3rd place game and 5th v 6th; 10 teams play two pools of 5 with four crossovers (A2 v B3, A3 v B2, A4 v B5, A5 v B4) and only A1 and B1 wait; 16 teams play four pools of 4, then crossovers for the quarterfinals and a game for every place. 8 and 12 teams are unchanged. Games already generated are never changed; only a new Generate or Publish uses the new formats.

## 0.99.2 — 2026-12-15

Chat mute icon, message action bar and one event card (owner-approved mock-up boards 2 and 3).

- Mute is an icon button (48 px, bell, or a slashed bell on the accent tint while muted) in team rooms and direct messages, with `aria-pressed`, an "Unmute notifications" name and a tooltip. The room list's muted marker and the room menu use the same icons; menu items stay text.
- Reply, React, Pin, Report and Delete are a floating toolbar (`role="toolbar"`, "Message actions") of 40 px icon buttons, Delete in the error colour behind a divider. It shows on a message's hover or keyboard focus (opacity, so Tab still reaches it); on touch screens it shows on the tapped message. Delete still asks first; who sees Delete, Pin and Report is unchanged. "Pinned" is a pill, not an emoji.
- A shared event in chat, Explore's Live now events and a video's linked event are the shared `EventCard`: date tile (grey, tinted while it needs an answer), title, grey detail lines and a status pill. The chat card's answer is a Going / Maybe / Can't go segmented control (`role="group"`, "Your answer"); picking your saved answer still takes it back.
- Board 6: tournament list rows (`TournamentCard`) take the EventCard shape (16 px radius and padding, 56x60 tile tinted while registration is open, 14 px muted lines, the verified mark as an icon that keeps its words for screen readers, a slim `role="progressbar"` spots bar beside the unchanged "N spots left" text, status pill on the right). The schedule's event detail has Needs RSVP in its header, time and place as divided rows with Add to calendar and Directions as small buttons (still the same menus), and "Are you in?" on a band with the shared Going / Maybe / Can't go control with counts.

## 0.99.1 — 2026-12-15

Native form controls (owner report: some fields looked like plain HTML).

- `app/site.css` has a baseline for text-like inputs, dates and times, selects and text areas (token background, border, focus ring, 48 px height, token placeholder), a token-coloured select chevron, token-coloured 24 px checkboxes and radios, a styled file-picker button, and disabled and invalid states. Every selector is `:where`, so each existing scoped style (settings form, auth card, text fields, composer) still wins and nothing already styled changes.
- Unclassed buttons get only a `font`, `color` and `cursor` reset. An audit found every unclassed button already styled by its parent, and every classed control has a rule, so none needed a class.
- Test: `tests/unit/nativeControlsCss.test.ts`.

## 0.99.0 — 2026-12-15

HF1 design review fixes (S3, S5 to S10, N3, N7, FX4 R1, M2).

- Touch targets are 48 px, as the app (owner decision, 2026-12-15): footer actions, picker choices, counts, "...more", the post menu, the team name link, reactor rows, the sign-up link under a post. New token `--target-min`. The repost note and the reactors dialog use the normal-size button (the old small button was 36 px). Other `.btn-small` uses are unchanged.
- Team post: the headline comes before the photo in reading order; the look is the same. Visitors and non-members no longer see a comment count on a team post.
- Offline: the reactors dialog and Home's feed errors say "You're offline. Check your connection and try again."
- New border token `--line-strong` (outline grade, 3:1) for the reaction picker and a comment's reaction pill; `--line` is unchanged. New tokens `--emoji-size` and `--text-heading2-size`; the reaction, post-card and team-post styles use type and space tokens (card padding is `--space-card`, 16 px, was 14).
- "More reactions": a button that is invisible until focused opens the picker (touch screen readers); arrows, hover and long press are unchanged.
- Reactors dialog: the heading says "Who reacted"; the All tab is named "All reactions, N".
- Team history card: the request is deferred one tick, so a Strict Mode double mount (next dev) no longer sends two requests (429).
- Comments no longer read the retired `likedBy` field; totals and "my reaction" come from `reactionCounts` and the mine route.
- Tests: HF1WebDesign (new), ReactionButton, ReactorsDialog, TeamPostReactions, PostCards, CommentReactions, PostFooter and others updated.

## 0.98.2 — 2026-12-15

Pay sheet refund line on official events matches the app (PAY3).

- When Hylite's part is $0 the pay sheet says "A refund returns the fee. The card processing fee isn't refunded." Other hosts are unchanged.
- Tests: PaymentsOfficialFee.

## 0.98.1 — 2026-12-15

No Hylite fee wording on official events (PAY3; API 0.66.2 charges none there).

- Pay sheet: when Hylite's part is $0 it says "Includes $1.80 card processing fee." (on a $50 fee) instead of "Includes $X in service and processing fees." Other hosts are unchanged.
- Host fee preview and payout card (display only, from the hosting team's official flag; the server sets the real amount): on an official team's event the preview shows no Hylite line, "Paid online, they pay $51.80: $50, plus about $1.80 for Stripe's card fee.", and the payout card says "Payers only pay Stripe's card fee."
- Tests: PaymentsOfficialFee.

## 0.98.0 — 2026-12-12

Hold and drag to react on touch screens; comments open in a sheet on Home; a click on a post card opens the post.

- Reactions on touch: hold Like until the picker opens, then slide across it without lifting. The emoji under the finger is highlighted and enlarged (no scaling with reduced motion, the ring stays) and the phone ticks when it changes, where the browser allows. Lift on an emoji to react with it (the one you already have removes it). Lift anywhere else, or without sliding, and the picker closes with no change. The page cannot scroll during that held gesture only; a scroll that starts on the button before the hold still scrolls. The mouse hover, the keyboard and the menu are unchanged.
- Home feed: the Comment button and the "N comments" count open the post's comments in a dialog, not inline. Under 600 px it is a bottom sheet lifted above the on-screen keyboard; wider it is a centred dialog. It is a modal dialog named Comments (focus stays inside, Escape or a click outside closes it, focus goes back to the button). Inside: read, react, reply (with a "Replying to" bar), edit and delete your own, and write; the box stays fixed under the scrolling thread. Loading, empty, error (with Try again) and signed-out states are the same as before. The card's comment count follows the thread. Other pages (a profile, the community, the post's own page) keep their inline comments.
- Home team posts: a team member's Comment button and count open the team thread in the same dialog (read, react, write and delete your own; team threads have no replies or edits). Non-members get no button, as on the team page.
- Post cards (every feed): a click anywhere that is not a control opens the post's page, as on the app. The time link stays the one real link; Ctrl, Cmd or Shift click and middle click open a new tab; selecting text, using a control or a dialog, and editing do not navigate.
- Review fixes (0.98.0): touch reactions follow the LinkedIn hybrid: hold and lift without sliding leaves the picker open to tap an emoji (a tap outside or Escape closes it), while sliding onto the bar and lifting off an emoji closes it with no change; the hit zone has 8 px of slack and snaps to the nearest emoji, and the enlarged emoji stays inside the bar. Team-post comments hide people you blocked or who blocked you, and a team manager can delete anyone's comment in the Home dialog. Comment actions (Reply, Edit, Delete, Report, Like) have 48 px targets. In the dialog: pinch-zoom no longer lifts it as if a keyboard were up, no safe-area padding while the keyboard is up, Escape ends an inline edit instead of closing the dialog, an unsent comment is kept per member and post (and cleared on send and sign-out), an offline note shows, Enter is a new line on a touch keyboard, focus goes to the writing box after a delete, a comment you send scrolls into view, the box says "Add a comment…", and type uses the shared sizes. The post time link has a focus ring.
- Tests: reaction drag (unit and touch browser), the comments dialog, the card click.

## 0.97.1 — 2026-12-12

Design-review fixes.

- Post footer: Repost has a fixed slot in the row (an invisible copy of its widest label holds the width), so Send no longer moves when Repost loads, or is missing on your own and private posts. The empty slot cannot be focused and is not announced; Repost is still only usable when allowed.
- Throwing hand: tests now cover arrows, Home and End moving the selection with the focus.
- Change cover is 44 px tall everywhere; "Add to calendar" and "Directions" in the event rows have 44 px hit areas.
- Text zoom: the team and profile names, the event title and the calendar block use rem; the calendar's small text is at least 12 px.
- Between 561 and 900 px the team and profile name is 36 px beside the logo.
- Phones: the team meta line (kind, members, year) drops its bullets, so a wrapped line never starts with one.

## 0.97.0 — 2026-12-12

Team page, profile and edit profile redesign; full-width app frame; Repost only where it works.

- Team header: a 240 px cover, a 152 px rounded-square logo half over it on a solid 6 px ring, the name at 44 px, one meta line (kind, city, members, year, your role) and Invite, Message, Share and Settings on the name row. The shared cover header gained "team" and "profile" variants; the old look is the default.
- Team schedule: an open event has a header with a full calendar block (month, day, weekday; never clipped), a type tag and the title, then rows for the time (with Add to calendar, a .ics download) and the place (with Directions), the RSVP, and Edit event and Delete at the bottom. List rows show the small calendar block.
- Profile header: a 300 px cover, a 184 px round photo on the same ring, the name at 44 px with @username under it, Edit profile on the name row and Posts, Followers and Following at the lower right.
- Edit profile is a page of its own: a sticky bar (Cancel, Save changes), then Photos, About you (the bio counter beside its label; the username shown as "Can't be changed") and Player details (throwing hand as four radio buttons), and a link to Settings > Privacy. Every field and behaviour is unchanged.
- The signed-in app now fills the window (no 1600 px cap) with the sidebar at the left edge and the right column at the right.
- "Learn to play" is no longer in the members' sidebar; Discover's page still links to it, and /learn keeps Discover highlighted. Visitors keep their Learn tab.
- Fixed a profile's recent games printing "[object Object]": the stat line now reads "4 goals, 1 assist, 2 blocks".
- Repost shows only when it can be used: not on your own posts, private posts, signed out, or before the post's state has loaded. If you already reposted, it stays so you can undo it.

## 0.96.1 — 2026-12-11

Design review and security fixes for the post cards and reactions.

- The "who reacted" list is hidden where the API won't give it (youth, private-host and drafted-league teams for non-members); the counts still show.
- Choosing the reaction you already have in the picker removes it, as on the app.
- On Home a team post shows its name once, as a link to the team inside the card.
- Team post photo header: a fade, then a solid dark band behind the label and headline; the headline shows at most 4 lines and is a heading.
- A photo that failed to load says "This photo couldn't load." in the gallery instead of "Photo loading". Previous and Next stay focusable at the ends.
- Phone cards keep the 16 px page margin on both platforms; reaction counts read their visible text first to screen readers; larger comment Like and reaction pill targets; visible hover in dark; "No reactions yet."

## 0.96.0 — 2026-12-11

Single Home feed, reactions, new post cards and cover cards (API 0.66.0).

- Home is one feed (people you follow, your teams, teams you follow) with suggested posts mixed in; old `?tab=` links are ignored.
- Reactions (👍 ❤️ 🔥 👏 😂 😮) on player posts, team posts and comments, with a "who reacted" dialog; likes count as 👍.
- Post cards: floating player cards with "…more" after 3 lines, team cards with a photo header and a Members only chip, a photo grid and a swipeable gallery.
- Cover cards in Discover, search, the team finder and My teams; the header cropper in Settings keeps the chosen area.

## 0.95.1 — 2026-12-05

Cover saves use the cover-only route (security review P2-2, P3-2; API 0.65.0).

- Team, group and club cover saves now call `PUT /v1/teams/:id/cover` with exactly `{ coverPreset }` (a design id, or null to remove) instead of the whole-details `PATCH /v1/teams/:id`, so a cover change can no longer overwrite another admin's name, city or level edit.
- `TeamCoverHeader`: the cover just chosen is shown only until the live team doc reflects it, then cleared, so a later change by another admin shows without a remount. For a member the live doc is authoritative (no cover there means none), so a stale server-rendered listing value can't bring back a removed cover. Visitors still see the listing's.
- Tests: `tests/unit/CoverQa.test.tsx` (QA's 15 plus the route, the exact body, URL-encoding, and the live-doc cases).

## 0.95.0 — 2026-12-04

Cover designs: the website draws and lets people choose the ready-made covers (owner-approved; the Flutter app gets the same in `feature/cover-picker-app`, exact parity). Backend: API 0.60-0.63, `packages/shared/src/covers.ts`.

- Drawing: every profile and team/group/club header shows the effective cover: the photo, else the chosen design (`coverPreset`), else the default design for that page's id (`defaultCoverPreset`, the same one the app draws). Full size from the public Storage path `covers/v1/` (`coverPresetUrl`; bucket = `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`), the design's average colour behind it while it loads or if it can't load, a neutral band for a design this version doesn't list. Signed-out visitors included (public player and team pages). Event headers keep their plain band. `CoverHeader` takes a new `cover` source; `lib/covers.ts`, `components/ui/CoverImg.tsx`. No card draws a cover today, so the 600 px thumbnail is used only in the picker.
- Picker (`components/ui/CoverDesignPicker.tsx`): "Choose a design" opens a dialog with all 26 designs in the shared order under Scenes, Sport and Colors; a radio group (one tab stop, arrow keys, Home/End, Enter or Space picks, Esc or Cancel closes), each tile named for screen readers, the current design marked (none when a photo is the cover). Tokens only, light and dark.
- Profile: in the in-place editor (Edit profile) beside "Change cover": "Choose a design" and "Remove cover" (shown when a photo or design is set). Like the other pictures they wait for Save, which sends `coverPreset` (a design replaces a staged or saved photo and a photo replaces a design, so the two are never sent together) or, for Remove, `headerUploadId: null` and `coverPreset: null` (back to the default design). The profile page shows the saved cover when editing closes. Settings → Name and pictures: "Choose a design" and "Remove cover" too, changing the cover at once and putting it back with the message if the API refuses.
- Teams, groups and clubs: members with Manage team (as Settings → Details) get a "…" menu on the header with "Choose a design" and "Remove cover" (shown when a design is set). The cover changes at once and goes back, with the message, if the API refuses. The server still checks the permission. `PATCH /v1/teams/:id` is the whole details form, so the save sends the current name, city and (teams) level from the live team doc beside `coverPreset`. Teams hold no photo.
- Tests: `tests/unit/CoverDesigns.test.tsx` (drawing, picker, editor, Settings, team header) and `tests/e2e/cover-designs.spec.ts` (gallery section `/dev/ui`: picker, keyboard, axe, screenshots at four widths, light and dark).

## 0.94.1 — 2026-12-04

Review fixes for the saved-copy speed work (0.94.0).

- A read that finishes after sign-out no longer saves that member's Home or Schedule: Home and Schedule save and show a result only while they are still on screen, it is the newest read, and that member is still the signed-in one. `writeCache` also refuses any member's answer unless that member is signed in (`isCurrentMember`; public answers unaffected).
- Switching straight from one account to another: Home and Schedule are keyed by member, so nothing of the first account's late answer is shown or saved for the second.
- A refused session (API 401, or 403 other than "finish your account") drops that member's saved Home or Schedule List and shows the normal error state with Try again, instead of keeping the saved copy on screen (`sessionRefused` in `lib/client.ts`).
- The saved public events page no longer lists events or tournaments that have ended (end time, else start; a tournament runs to the end of its last day), like the app's saved copy. Items with no usable time are kept.
- Tests: `tests/unit/SwrReview.test.tsx` (11), `SwrSchedule.test.tsx` (5); `SwrHome.test.tsx` now signs the test member in.

## 0.94.0 — 2026-12-04

Speed: show the last data first, refresh behind it (owner-approved; the Flutter app gets the same behaviour in a parallel task).

- Warm-up: when the site first loads in a tab, one anonymous `GET <API>/health` (no credentials, no-cors, 8 s timeout, errors swallowed, never awaited) wakes the idle API. At most once per 5 minutes per tab (`sessionStorage` key `hylite.warm`). `lib/warmApi.ts`.
- Saved copy (`lib/swrCache.ts`, localStorage key `hylite.swr.v1:<scope>:<name>`, entry `{v:1, at, data}`): read after mounting (no hydration mismatch), shown at once, then the fresh read replaces it and is saved. A failed read keeps the saved copy and the existing error note/offline banner. Entries older than 7 days, of another format version or unreadable are ignored and removed.
  - Public scope (same answer for everyone): `events` (`usePublicEvents`, used by the Upcoming card; Discover only uses it when the server gave no list, since the server's list is fresher) and `tournament-spots` (`useTournamentSpots`, members only).
  - Per member (scope = uid): Home (`home`: the `/v1/me/home` answer and the personal calendar events) and the Schedule List (`schedule-list`: calendars, invites, events for the List window; other months and the Month/Week reads are not saved). Home keeps showing the saved copy when a refresh fails; the error page only shows when nothing is saved.
  - Cleared: every member's entries go on sign-out (also deletion, which signs out) and when a different member signs in; only the signed-in member's stay. Public entries stay. Messages and chat are never saved; team events and meetings (live Firestore) and "live now" are not saved, and "coming up" drops events that have ended using the current time.
- Tests: `tests/unit/swrCache.test.ts`, `SwrHooks.test.tsx`, `SwrHome.test.tsx`.

## 0.93.0 — 2026-12-03

Rename to Hylite and hidden-host display (owner-approved).

- Visible text: the website's remaining "Stall 10" is now "Hylite" (the legal and policy pages: terms, privacy, cookies, community guidelines, delete account, and their page titles and descriptions). Kept on purpose: package names (`@stall10/*`), identifiers, localStorage keys (`stall10.*`), the web key header, the outbox database, the `stall10` app scheme, URLs, domains and email addresses (`stall10.app`, `support@stall10.app`), env vars and the `demo-stall10` emulator project. The full list is in `docs/specifications/rename-hylite-inventory-web.md`. Copy that comes from `@stall10/shared` is renamed by the shared package.
- Hidden official host (API 0.62.0 contract, `hostHidden`): an event's host is shown as plain text (its name and, for an official host, the "Hylite verified" badge) with no link to a team page: the event page's "hosted by" line, and the News tabs' "Also on the host's page" pointer. The server-side page does not fetch the host's public page for such an event. A signed-in viewer still reads the host's team doc (its members, the staff, are the managers and see Manage); a refusal or missing doc reads as not a manager, with no error shown. A signed-out visitor reads nothing. Ordinary and visible official hosts stay links. Event lists and cards already showed the host as text and are unchanged.
- New `HostName`, `AlsoOnHostPage` and `VerifiedBadge` in `components/tournaments/HostLink.tsx`; tests in `tests/unit/HiddenHost.test.tsx`.

## 0.92.0 — 2026-12-03

Schedule: swipe to change the period, weeks start on Sunday (owner-approved P1; the Flutter app gets the same changes in a parallel task, exact parity).

- Swipe: on a touch screen or with a pen, a horizontal swipe on the week (tiles and day), the month (grid and list) or the List pages it: left goes on, right goes back, by a week or a month. It counts when the move is mostly sideways (more than 1.5 times the vertical) and past about 50 px, or a quick shorter fling. `touch-action: pan-y` keeps vertical scrolling native, a mouse drag does nothing, and taps and clicks on days and events are not swallowed. The new period slides in from the side it came from (200 ms; none with reduced motion). The arrows and Today stay.
- Weeks start on Sunday: the month grid, the week strip and the header (S M T W T F S) are Sunday-first (`monthGrid` and `weekOf` in shared). The week view shows the Sunday-to-Saturday week of the picked day; it opens on the current week with today picked. Next and previous move 7 days: today is picked when it is in that week, else the same weekday as before. Days are calendar dates, so a daylight-saving change cannot shift one.
- List pages by month too, as the app's: it shows the upcoming run for this month and, on another month, that month's days that have entries, under the same header with the arrows.
- The day grid now has `row` elements (they take no space), which fixes the axe errors `aria-required-children` and `aria-required-parent` on the Month and Week grids.
- Spacing: the week tiles' left and right edges already line up with the header and the chips at 390 and 1440 px; a test keeps it so.
- Home, Coming up (owner-approved, same version): it now shows the 3 soonest events across the person's whole schedule, as the app's: the team events from `/v1/me/home` plus the events on their own and shared calendars (the Schedule page's `/v1/me/calendar-events` read; calendars hidden on this browser are left out), each once, not over yet, strictly by start time with the event id as the tie-break. Phones and the side panel both show 3 cards at most, and a tournament-day card counts as one of them. "Upcoming" counts every such event still to come and "To answer" the team events among them still awaiting an answer. Home waits for both reads (one skeleton, nothing jumps in later); if the personal read fails the team events still show. No API change. Personal events link to Schedule.
- Tests: `tests/unit/ScheduleSwipe.test.tsx`, `tests/unit/HomeComingUp.test.tsx`, `tests/e2e/schedule-swipe.world.spec.ts` (touch swipe, 390 px pictures in light and dark, axe), shared `schedule.test.ts` (Sunday-first, month starting Sunday or Saturday, leap February, DST).

## 0.91.0 — 2026-12-03

Host an event, redesigned as one simple page (owner-approved P1, "Option A"; the Flutter app gets the same change in a parallel task, exact parity).

- "What are you hosting?" is now a real radio group (fieldset and native radios, arrow keys work) of three equal-height cards: Tournament, League, Hat tournament, each with its icon, name, one-line description and a radio dot. League is still the default unless `?type=` names one. Under 720 px the cards are full-width rows (icon tile, text, radio); wider they sit side by side with the icon and radio on top.
- "Host as" is one row showing the chosen host (mark, name, subtitle such as "Club team · Open", "School or club", "Pickup community", "Official event") with Change. The default is the first official host, else the first team alphabetically; the last choice is kept in `stall10.hostAs` when it is still valid.
- Change opens a picker (a bottom sheet on a phone, a centred modal wider; focus is trapped, Escape closes, focus returns to the row): HYLITE STAFF (official hosts, with the verified pill) first, then Teams, Schools and clubs, Communities. Empty groups are hidden; picking a host closes it.
- Continue (full width and sticky above the tab bar on a phone, right-aligned wider) opens `/tournaments/new?host=<id>&type=<type>` as before. Who can host (Manage events) and the empty state ("Start a team or group") are unchanged.
- New `/dev/host-event`: the page with synthetic hosts for the browser tests (a 404 in production builds).
- Tests: `tests/unit/HostEvent.test.tsx`, `tests/e2e/host-event.spec.ts` (390 and 1440 px, light and dark, axe, equal card heights).

## 0.90.0 — 2026-12-03

Theme: Light and Dark only (owner-approved P2 UI; the Flutter app gets the same change in a parallel task).

- The "System" choice is gone: the top bar toggle now flips between Light and Dark (sun or moon icon, label "Switch to dark theme" / "Switch to light theme"), and Settings → Account → Appearance shows two options.
- First visit, or no saved value, or an old saved "system" or invalid value: the site reads `prefers-color-scheme` once and saves light or dark under the same `stall10.theme` key. From then on only the saved choice counts; a later device change does not change the site. The pre-paint script in the root layout gives the same answer, so nothing flashes.
- Tests: `tests/unit/Theme.test.tsx`, `tests/e2e/theme.spec.ts`. Browser specs that switched themes in place with `emulateMedia` now use `switchTheme()` in `tests/e2e/helpers.ts` (the saved choice no longer follows the emulated scheme after load).

## 0.89.0 — 2026-12-03

Move an event to another calendar (owner-approved P1; the Flutter app gets the same change in a parallel task, exact parity). Needs API 0.59.0.

- Event editor: for an existing calendar event the Calendar picker is enabled and lists My calendar and the shared calendars you own or can edit (no team schedules, no "New shared calendar"). Picking another shows "Moves to <name> when you save." and, for a shared calendar, "Its members will see it."
- Save with a changed calendar sends `PATCH /v1/calendars/:from/events/:id?scope=` with `calendarId` (the destination) in the body, then refreshes the schedule and closes. A repeating event asks "Move this event / this and following events / all events" (All events is offered only when moving; plain edits are unchanged).
- Errors: 403 "You can't edit one of these calendars.", 404 "This event was already moved or deleted. Refresh and try again.", 409 "An event with the same id is already on that calendar.", 429 "You can't add events to that calendar right now."; the editor stays open.
- A team event (`teamEvent` prop) keeps the picker locked with "Team events stay on their team's schedule." Team events open their own editor today, so this is for when one is opened here.
- New events and the share flow are unchanged. `useSeriesScope().ask` takes `{ all: true }`; `scopeQuery` handles `all`.
- Tests: `tests/unit/EventMove.test.tsx`.

## 0.88.0 — 2026-12-03

Profile header redesign (owner-approved P1; the Flutter app gets the same work in a parallel task, same features in its own design).

- Header: the profile photo is 120 px on a phone (clamp(120px, 10vw, 160px)) and overlaps the cover's lower edge by half its height, with a ring in the page background colour. One compact stats card (Posts, Followers, Following) sits to the right of the name and wraps under it on narrow widths. Followers and Following are new on the website: read live from `followCounts/user_{uid}` (the document the app reads; the rules let any signed-in member get one by its key, Cloud Functions keep it). On your own profile they link to the follow list (`/settings/following`, as the app's tiles open its Following screen); on others they are plain numbers. No API or rules change.
- Cover shape: `.ui-cover-photo` is `aspect-ratio: 3 / 1` with `max-height: 220px` (was 140/200 px), object-fit cover. Applies to every CoverHeader (profile; team and community headers use it too).
- Cover crop: choosing a cover photo opens a crop dialog (fixed 3:1 frame, drag, zoom slider, wheel, pinch, arrow keys and +/-, Cancel / Apply) with a centred 5.5:1 "Desktop shows this strip" guide and a note that phones show the whole frame. Output is a canvas crop of exactly 1500 x 500 JPEG (quality 0.85) uploaded through the existing upload path (`purpose: "avatar"`, `headerUploadId`); storage paths, rules and fields are unchanged. EXIF orientation is applied (`createImageBitmap` `imageOrientation: "from-image"`), photos with a side over 4096 px are decoded smaller, and a crop with fewer pixels than the output warns "This photo is small and may look blurry". The profile cover is the only cover upload the website has today; `useCoverPicker` (components/ui/CoverPicker.tsx) is the one way to add the next.
- In-place editing: "Edit profile" on your own profile turns the header into the editor (no dialog, no settings page for the header fields): Change cover (camera) on the cover, a camera button on the photo, inline Name, Bio and Location (hometown), and a "More details" section with Pronouns, Playing since, School and Throwing hand. Cancel and Save are in the header. Save uses the same writes as Settings (`PUT /v1/me/identity` for name and pictures, `PUT /v1/me/profile/details` for the rest, same checks); field errors show inline and the editor stays open on an error. Cancel with changes, a link, Back, or closing the tab asks first. Pictures are staged and upload on Save. Settings → Profile keeps working unchanged. The username is shown but not editable (it is claimed once, as in Settings and the app).
- Photo viewer: with a photo, the profile picture is a button (anyone's profile) opening a full-screen viewer, `role="dialog"` "Profile photo of {name}", dark backdrop, zoom by wheel, pinch, +/- buttons or keys and double click, drag to pan when zoomed, closes with Esc, the close button or a backdrop click; focus is trapped and returns to the photo. In edit mode the camera changes the photo instead.
- Tests: `tests/unit/cropMath.test.ts`, `tests/unit/ProfileHeader.test.tsx`, `tests/e2e/profile-header.spec.ts` (against the /dev/ui gallery, which gained a profile-header section). The two signed-in world specs that looked for an "Edit profile" link now look for the button.

## 0.87.0 — 2026-12-03

Fluid pages (owner-approved layout change; CSS only, no behaviour change).

- Page content now fills the space between the sidebar and the right column instead of stopping at fixed pixel widths. The only content cap is the shell's 1600 px; `.page`, Home (`.page.huddle`), the sign-in prompt banner and standalone join prompts no longer have their own caps.
- Side columns are proportional with bounds: sidebar `clamp(200px, 16vw, 260px)`, right column `clamp(260px, 22vw, 360px)` (both CSS variables, `--side-w` and `--aside-w`), settings nav, profile dashboard, team feed, Home and play-editor side columns, and the hub and chat lists.
- Card grids use `minmax(min(Npx, 100%), 1fr)` so nothing overflows a narrow screen; the tournament dashboard columns shrink the same way.
- Kept on purpose: focused forms and cards (sign-in, centred cards, personal-finish, dialogs) have a fluid maximum (`min(100%, 27.5rem)` and similar); legal and help text keeps a readable measure (72ch); the phone mock-up on the marketing pages stays a fixed illustration.
- Test: `tests/e2e/layout-fluid.spec.ts` (no sideways scroll at 360, 768, 1024, 1280 and 1920 px; content grows from 1280 to 1920 and stops at 1600). The shell spec now checks the sidebar is between 200 and 260 px instead of exactly 236.
- Parity: the Flutter app is native and already responsive; no counterpart task.

## 0.86.1 — 2026-12-03

Tournament dashboards: QA fixes and the owner's parity decisions (`docs/specifications/tournament-dashboard-parity.md`; the app mirrors them). No fees are added to the new surfaces.

- Fix (QA M1): the host now lands on Manage as soon as the host's team doc has loaded (it can arrive after the tournament's), not on the viewer Overview. A tab the user already chose, or `?tab=` / `?game=`, is kept.
- Fix (QA M2): viewers lost their private thread with the organizers. Team strips (registration and live) offer "Message organizers" (the team's thread); "Captains chat" stays for captains in the channel; visitors get neither.
- Fix (QA M4): the live strip offers "Confirm score" (confirm, or "That's not right") to the other captain when a score was reported; after your own report the button is disabled with "Waiting for the other captain to confirm."; before the start with "This game hasn't started yet."; non-captains get no score button.
- Fix (QA m1): inside Manage, Run your event shows no open, close or reopen buttons (the Manage action row has them). Fix (QA m5): the reserve form shows the spot fee again.
- Registration Manage: Reopen registration is a primary button; Invite teams only for events that take teams; tiles are a value with a sub-line ("of {capacity}", "of {n}", "Waiting on you"); Needs you hides when empty and shows the first 3 with "See N more"; the empty activity text; Copy link becomes "Link copied".
- Live Manage: Needs you hides when empty; Settle and Enter on a game a later game depends on are disabled with "A later game has been played, so this score is locked."; Next step always says "Available when pools are final."; "No updates yet.".
- Viewer registration dashboard: About comes before the tiles; strip subtitle "{Division} · roster {n}" (or "no roster yet"), sentence-case eyebrow; "Registration closes" says Closed once passed; Roster tile "At least N players"; Captains checklist item "Name your captains"; "Up to N teams, rosters of M+"; an expired or second invite's strip has its own Respond link.
- Viewer live dashboard: Live now cards read "Field N · Division · Pool X" and open the game; standings show the top 4 plus your team, titled by the pool; Up next bolds your team. A link to a game on the same page (a score row) opens the Schedule tab on it.
- Score posts show no Edit, Delete, Report or Block menu (well-formed or not).

## 0.86.0 — 2026-12-03

Tournament dashboard, wave 4 (owner-approved; the app mirrors it in its own design). Nothing here shows fees. Out of scope for now: "View as a visitor" and "Remind captains" (Manage shows "Message captains" on the existing Captains' channel instead).

- Viewer live dashboard (D2): the first view of a live event (its status is live and its first game's time has come) for everyone but the host's managers. Its tab says Live (a live event now opens on it, no longer on the Schedule; `?tab=` and `?game=` still win). Cards: a team strip for each team you manage that is in (Next: vs X · time · field, Report score on the existing report form, disabled with "This game hasn't started yet." before its start, Captains chat, Our games), Live now (a card per game being played, "No games live right now"), Scores & posts (final-score posts and the host's posts, newest first, All news), Up next, a Standings snapshot (your team's pool, else the first; Full standings), and Fields & info (location and Directions, the director). Before the first game the registration dashboard shows, never this. Everything is the selected division's (the division picker changes it). The tabs and routes are unchanged.
- Host Manage tab, registration (H1): the host's managers (the same check as before) get Manage as the first tab until the event finishes; nobody else sees it. Before the first game: a "You're hosting" badge and the stage bar (Draft, Registration, Seeding, Schedule published, Live at first game); the actions Close registration (now asks first; Publish and open registration and Reopen registration by stage), Invite teams, Post an update and Format & divisions; counts (Accepted of capacity, To review, Waitlist, Rosters ready); Needs you with each application's Accept, Waitlist and Decline on the existing entry status route (a full division offers no Accept and says why; the row is disabled while a decision is out, so a double click decides once); the divisions table; Recent activity; the existing Run your event checklist and Talk with captains (moved here from the Overview, which keeps the rest); and Copy link for the registration page (clipboard, with a fallback and a "Link copied" line).
- Host Manage tab, live (H2): from the first game, Manage shows the round's progress, the actions Post an update, Message all captains (the Captains' channel) and Edit schedule, Needs you (scores that differ: Set final score; no score 20 minutes after a game's scheduled end, by the division's game length: Enter score; each with Message captains), the round's games with Settle, Enter or Edit on the existing score dialogs, the Next step (seed the bracket, disabled with the reason until the pools are final) and today's counts. Every score action obeys the score gate.
- Run your event says "rosters due" (not "roster and fees due") for an event without a fee.
- The Needs you application row takes a `busy` state, the news composer a `compact` form, and the state carries each game's running score (`liveById`). No change to the API or the rules.

## 0.85.0 — 2026-12-03

Tournament dashboard, wave 3 (owner-approved; the app mirrors it in its own design). Nothing here shows fees.

- Score posts (G3): an automatic final-score post (kind "score") shows as a score row (Final, "Sirens 13–11 Kestrel", division and round) in the tournament's News tab, the Home feed and a post page. It opens the event on that game (`?division=` and `?game=`). A score post with a malformed score map shows its text body. The host team's own page leaves score posts out (members' live list, pinned list and the public list), as the app does.
- Viewer registration dashboard (D1): the Overview of an event before its first game (registration, seeding, scheduled, or a "live" event whose first game is still ahead) is a dashboard for everyone but the host's managers (who keep the Overview and Run your event until the host wave). The header, Follow, Share and the one primary action stay. New: a Your team strip for each team the viewer manages that is in (status, Captains chat, Roster, Withdraw with its confirm; an invite shows Respond or Invite expired); key details (First game, Format, Registration closes, Roster); About; Divisions with spots filled and the waitlist; Latest from the host (the newest three posts, no score posts, All news); and beside them each team's checklist (roster named, captains), Key dates, Where (location text and a Google Maps Directions link, no map) and the Tournament director. Each card hides without data. Visitors have no team strip, checklist or Captains chat; youth rosters stay private. The tabs and routes are unchanged.
- Gates before the first game: Report score, Confirm and Set final score are disabled before a game starts (its own time, else the event's first game) with "This game hasn't started yet." beside them, and the live-score dialog says the same. The API's 412s ("This game hasn't started yet.", "The event goes live at its first game.") show as the form's error.
- The event director card moved to its own file (no change to how it looks).

## 0.84.0 — 2026-12-02

Tournament dashboard, wave 2 (owner-approved; the app mirrors it in its own design). Nothing here shows fees.

- One action under the event info, on every tab, for viewers and organizers: Apply with a team, Not able to register for this event (greyed, each reason on its own line), Reserve a spot, Sign up to play, Respond to invite, or Log in to apply (signed out, returning to the event). When two options are open (a mixed event), the others show beside it. It comes from `@stall10/shared`'s `primaryAction` through `lib/tournamentDashboard.ts`.
- The old entry points lower on the page are gone: Your teams' Enter a team and not-eligible button, the Or reserve a spot card, and the Players tab card's Sign up button. Reserve a spot opens its form under the header; Sign up to play opens the Players tab's form. Your teams keeps each entered team's status, roster and captains links, Withdraw, and a second invite's own Respond.
- Nothing shows LIVE before the first game: tournament cards and filters, Discover's Live now (the event sits under Coming up with its date until then), the event header pill and its opening tab, and the team's tournament-day card. An older event without a first game time uses the start of its first day. A game with no time of its own takes a running score from the event's first game, and none shows before its game starts.

## 0.83.2 — 2026-12-02

Review fixes for division fit (the app applies the same, with the same strings).

- Not able to register: every place (team option, Enter a team gate, Your teams button, invite search rows) shows "Not able to register for this event" in bold, then each reason on its own line (with several teams, each reason starts with the team's name). The text is no longer faded (it was about 3.3:1): only the team's name, mark and radio dim; the blocked button has a dashed border at full contrast instead of opacity, and is the normal button size.
- Under the division buttons, when any is disabled: "Division and level must match your team's." (linked to the group; disabled buttons are readable, dashed and struck out).
- The blocked button only points at a reason when there is one.
- Team settings shows Division and Level read-only (as a term and its value) with "To change the division, contact support." and "To change the level, contact support."
- After creating an event whose team wasn't entered, the note shows once and `hostEntered=0` is removed from the URL, so a reload doesn't show it again.

## 0.83.1 — 2026-12-02

A league players sign up for plays at the League or Youth level (owner decision; the app has the same). The rule is `@stall10/shared`'s `eventLevels` and `eventLevelProblem`.

- The event form's Level select offers only League and Youth for a league where players sign up (or teams and players). Switching to that from another level moves it to League; a level outside the two also blocks Save with the message, shown by the select. The API's 400 (same message) and its 412 "Teams have entered <Division>; its level can't change." show as the form's error.

## 0.83.0 — 2026-12-02

Division fit (owner-approved; the app has the same, built in parallel as Lane B). The rule is `@stall10/shared`'s (`entryFitProblem`, `fittingDivision`, `eventFitProblem`); the API enforces it (412).

- A team enters an event's division only when its division and level match (a league's League-level division takes any level). Missing division reads as mixed, missing level as club.
- Enter a team: a team that fits no division is greyed and disabled with "Not able to register for this event" and the reason in text. The division buttons the team doesn't fit are disabled; the one it fits is selected. When none of your teams fits, the page says so instead of the form.
- Event page, Your teams: when none of your teams fits, "Enter a team" becomes a disabled greyed button "Not able to register for this event" with the reason.
- Invite a team: a search result that doesn't fit the division is greyed with the reason and has no Invite button.
- Creating an event with your team entered: if the API says the team fit no division (`hostEntered: false`), the event page shows "Your team wasn't entered: no division fits it." (an absent field shows nothing).
- A team's level can't be changed after creation: Team settings shows it as text with "To change the level, contact support." (no level is sent; the club-switch message is gone). Create a team and Start a group/school/club say "Division and level can't be changed later."; Create a team's "Women's" is now "Women".

## 0.82.0 — 2026-11-30

Log in shows what you can do (owner-approved; the app has the same, built in parallel). No sign-in logic change.

- Log in step 1 has four big rotating lines under the lockup and above "Log in": "The ultimate community, all in one place.", "Chat, plays and stats. Your whole team in one app.", "Every game, practice and event on one schedule." and "Find pickup and other teams near you." (the accent word in the accent colour). Four thin story bars sit under them; the current bar fills over 3.2 s, then the next line rises in and it loops. A bar jumps to its line, the text goes to the next.
- Still: with reduced motion nothing advances or animates (bars up to the current one are full); while the identifier field has focus; and while the page is hidden. Screen readers get a hidden list of the four lines once, not the rotating text. The form never moves when a line changes (all four lines share one grid cell). Step 2, Sign up and the other auth pages have none.
- On step 1 the lockup's muted line is hidden (the lines repeat it); it stays on step 2 and Sign up.
- New `AuthShowcase` component; the lines live in one array (`showcaseLines`).

## 0.81.0 — 2026-11-30

Log in and Sign up, minimal restyle (owner-approved "Option A"). Same sign-in logic, redirects and routes; no business-logic change. Parity with the app's matching task is in behaviour, not pixels.

- The large dark brand panel is gone. A small centred lockup (H 44 px, wordmark 24 px, one muted line) sits on the card's own surface in light and dark. `AuthHero` is replaced by `AuthBrand`.
- Log in is two steps on `/sign-in`, in the page (no route or hash change). Step 1 "Log in": "Email or username" and Continue. Step 2 "Welcome back": the identifier with Change, Password, "Forgot your password?" and Log in. Nothing is looked up between the steps, so the second step says nothing about whether an account exists; errors appear only after Log in, with the same wording.
- Password managers: one form holds both inputs on both steps (the one not in use is off screen, never `display:none`), `autocomplete="username"` and `current-password`. A browser that has already filled the password lets Continue log in straight away. Change clears the password.
- Google and Apple are small round outline icon buttons ("Continue with Google" / "Continue with Apple" as their names) under "or continue with"; same handlers. Sign up shows them the same way where it already had them.
- Card footer: "New to Hylite? Create an account", then Terms of Service and Privacy Policy.
- Sign up: same fields, order, validation and steps; first and last name now stack; the lockup replaces the dark panel.
- Log in sits low on phones (under 600 px, `/sign-in` only): the panel fills the space between the top bar and the tab bar (`dvh`, with a `vh` fallback; min-height only, so short screens and the keyboard just scroll), the lockup stays high and the heading, field, button, social icons and card footer are anchored to the bottom. Desktop, tablet and Sign up are unchanged.
- Tests: new `AuthForm.test.tsx`; `HyliteBrand.test.tsx` updated; Playwright (shell) checks overflow and axe on both pages at 320, 390 and 1440 px in light and dark, and the two-step flow; the signed-in suites press Continue between the fields. The Playwright config gives the non-world dev server demo Firebase values so the forms render (never a real project).

## 0.80.0 — 2026-11-29

No duplicates, ever (owner requirement; pairs with API 0.56.0). Nothing looks or reads differently.

- Everything a person creates is sent with a client-made id (made once per form and reused on every try), so a double click, a retry after a slow or lost answer, or a button live again before the page changes can't make a second copy: tournaments and leagues, group tournaments (and their event and announcement), tournament updates, meetings and the call chat, team-post and video comments and notes, videos and folders, plays and whiteboards, stats games and tournaments, personal and shared calendars, chat rooms, folders, polls and shared events, group messages, roster players, shared-event posts, and new schedule events made from the stats forms. A replayed id (the API's 409 `already_exists`) counts as done.
- Teams (`POST /v1/teams` and a community's linked teams) send an id too, but a 409 there is still a real name clash and is shown, never treated as done.
- `useAction` ignores a call made while one is in flight and can keep its buttons off after a save that changes the page; the create forms stay disabled until the page moves on (play editor and the rest).
- A tournament created from the form is remembered, so a later Save updates it instead of making another.
- New helpers: `postWithId` (lib/createOnce) and `useClientId` (lib/useClientId).

## 0.79.0 — 2026-11-29

Hylite rebrand (owner-approved; parity with the app's Hylite brand).

- The site's name is Hylite in page titles, the header and footer, page copy, alt text and empty states. Web addresses (stall10.app), the legal pages (Terms, Privacy, Guidelines, Cookies, Delete account) and Stripe-side text are unchanged.
- Header: the Hylite logo and wordmark image (ink on light, white on dark). Footer: the wordmark.
- Log in and Sign up: a dark brand panel with the H, the wordmark and "MADE TO STAND OUT"; the forms are unchanged.
- New `HyliteMark` (the H as SVG) and `HyliteWordmark` components.

## 0.78.0 — 2026-11-28

Owner feedback from iPhone Safari.

- Chats and team chat on phones: the list, or the open chat with "‹ Chats" / "‹ Rooms" back (no more scrolling down past the list). Tablet and desktop keep both side by side.
- Team events on iPhone: Add no longer does nothing when the picker's Reset puts an end before the start; the form says "It can't end before it starts." Ends has a Clear button (event, personal and meeting forms), as in the app. The repeat's "Ends on" explains problems in words instead of silently blocking.
- Schedule › Add event: teams you can add events to are listed under Calendar ("Team schedules"), as the app's "Add to" offers; players don't see them.
- Profile: a wide season-stats table scrolls in its card instead of widening the page (Safari zoomed the whole profile out to a narrow column).
- The notification badge sits on the bell inside the header instead of being cut off above it.

## 0.77.0 — 2026-11-28

Sprint 5 (parity with app 0.0.87).

- Profile, Discover, communities and post pages restyled (Q1–Q4): cover header with a designed default cover, Posts count tile, summary tiles, list rows, "Needs RSVP" and "No comments yet. Start the conversation."
- Profile "…" menu over the cover (Report, Block, Share; Share only on your own), Posts / Media switch with your photo posts.
- Discover: "Athletes" chip, new "Events" chip, "Joined" pill on your teams and groups.
- Team history card on the player profile, with past teams and season stats.
- Team roster for non-members no longer mixes up people without an account; app links with `?section=` open the right team section; a repeating event's retry returns the series id.

## 0.76.0 — 2026-11-27

Sprint 4 fix round (parity with app 0.0.86).

- New events (personal, shared and team calendars) send a client id; a retry or double-click can't make a duplicate (409 counts as saved).
- Overlap warning checks every occurrence of a repeating series and skips the event's own series when editing.
- Team header Message lists the owner, coaches and captains only; people the API doesn't share are left out.
- Roles tab matches the app: empty tiers hidden, Edit roles for the owner only. "Ask to join" wording everywhere.
- Own profile shows a Roster spots card with Unlink.
- Phone team header wraps its actions so the Settings gear never overlaps Share.

## 0.75.0 — 2026-11-27

Sprint 4 owner feedback (parity with app 0.0.85).

- Schedule Month: a scrollable list of the whole month under the grid; clicking a day scrolls to it and highlights it.
- Roster: Roles tab, Add member menu (Invite people, Add player to roster), Link to a member picker; a linked player is saved in one call. "This is me" claiming removed; Unlink me kept.
- Teams search: Join / Ask to join / Request to join where a join path exists.
- Event editors: overlap warning before saving (loaded events only).
- Team header Message: Team chat for members plus the staff to message; signed-in outsiders get staff from GET roster.
- Phone team header keeps the Settings gear visible; phone Home no longer shifts or scrolls after load.

## 0.74.0 — 2026-11-27

UI review fixes (restyle only).

- Team header on a phone is compact (no cover band, logo beside the name, actions in one row); the stray dot before the member stack and in the Owner pill is gone.
- Schedule: no bare Delete under team event rows (Delete is in the event's details).
- Chats: one scrollable chip row: All, Teams, Direct, Unread, Requests, Archived.
- Teams: Create a team is the one primary; the other actions are a quieter row.
- Settings: profile card layout fixed, sections wrap on a phone instead of clipping.
- Targets: buttons and RSVP answers 48 px, top-bar icon buttons 48 px, notification dismiss 48 px and named Dismiss.
- Post button: more room under the last row on pages that show it.

## 0.73.0 — 2026-11-27

H10 Sign-in and sign-up restyle. Every option stays: Google, Apple, email or username, password, Forgot your password, Log in, Create an account, and the sign-up details and terms.

- Fields are the shared TextField (label above, hint, error tied to the input) and buttons the shared Button.
- Forgot your password? sits under the password field instead of beside its label.

## 0.72.0 — 2026-11-27

H9 Settings restyle. Same sections, forms, appearance, privacy and the delete-account flow.

- The section list is three grouped lists with chevrons, with a profile row (picture, name, View your profile) above it; on a phone the sections still run along the top.
- Fixes Learn to play being listed twice (a repeated React key too).
- Fixes the profile card: its header picture was inset and the profile picture sat behind it.
- Appearance (Light, Dark, System) is unchanged, under Account.

## 0.71.0 — 2026-11-27

H8 Notifications restyle. Same filters, Mark all read, Clear, follow requests, opening a notification's target and unread dots.

- The Requests, Today and Earlier groups are headings over rows instead of boxed cards; rows keep their icon, unread dot and clear button, with more room around them.
- Fixes the page being wider than a phone screen (the chevron on Follow requests was cut off).

## 0.70.0 — 2026-11-27

H4 My teams restyle. Same teams, communities, invites, create, join with a code and the team finder.

- Your teams, Communities and the finder's results are headings over list rows (C3) with the logo, name and role, kind and place; no boxes.
- More space between the sections.
- Not built: a Join button on finder results. Teams join by invite or code, and the page's Join with a code stays; a per-row Join would be a new action.

## 0.69.0 — 2026-11-27

H6 Roster restyle. Same members, filter, line picker, pending invites and Invite.

- Members are list rows (C3): picture, name, @username and role pills; those who run the team (owner, coach, captain and so on) are in the accent tone, others neutral.
- The roster, invites and members sections lose their boxes: a heading and spacing separate them.
- Not built: a Members/Roles tab pair and an Add member button. Roles are managed in Settings (owner only) and adding is Invite; both would be new screens, so they are left for owner direction.

## 0.68.0 — 2026-11-27

H5 Team overview and feed restyle. Same sections, posts, composer, comments, pins, invite, follow, join and share.

- The team header is a cover header (C5): logo, name, member stack and count, your role, and the actions (Invite, Message, Share, Settings). On a phone the actions sit in a row under the name.
- Coming up in the side column is a list of event cards (C8).
- The two quick tiles no longer carry an aria-label that differed from their visible text (an axe name-mismatch); they read their own text.
- CoverHeader's title can now be any content, so the team's name (which members read from the team doc) can sit in it.

## 0.67.0 — 2026-11-27

H3 Event details and RSVP restyle. Same events, RSVP answers, notes, reactions, polls, edit, delete and series scope.

- The team schedule is a list of event cards (C8): date badge, title, time, place, how many are going, your answer or Needs RSVP, and Repeats. The open event is outlined.
- The open event has a cover header (C5) with the date badge, its title, type and time, and Edit and Delete beside it; place, notes and Add to calendar sit under it without extra boxes.
- EventCard takes selected and scroll options for lists that open their details beside them.
- Test notes: the K5-B/K5-C checks that named the old team-schedule today row no longer apply (that row is gone; the date badge shows the day).

## 0.66.0 — 2026-11-27

H7 Chats restyle with the filters the app has (UI-Q12). Same inbox, requests, archive, search, sending and unread rules.

- All, Teams, Direct and Unread filter chips over the inbox; Unread shows how many are waiting (team chats with news plus unmuted direct conversations).
- Team and direct chats are list rows (C3): avatar, name, last line, time and an unread dot; the open one is tinted with an accent edge. No dividers.
- Empty states (C9) for no matches, nothing unread and no team chats.
- Test note: the K5-B check that named the old .conv-row.active rule no longer applies (the rule is gone); the selected row now uses the shared .ui-row-selected, which has the accent edge.

## 0.65.0 — 2026-11-27

H2 Schedule restyle, with the Week view the website adds (UI-Q12). Same calendars, filters, invites, add, edit and delete.

- Views: Month, Week and List. Week is a seven-day strip with previous and next week and a count; Month keeps its grid. Both show the picked day's events under them (Month used to list the whole picked week). The choice is still remembered in this browser, and List stays the default.
- Every row is an EventCard (C8): date badge, title, time range, team or calendar, place, your RSVP or Needs RSVP, and Repeats; actions (Delete, Edit, Add to calendar) sit under the card.
- Calmer page: the schedule is no longer a bordered card with dividers; spacing and type separate the days.

## 0.64.0 — 2026-11-27

H1 Home restyle (restyle only; same data, tabs, composer, drafts and refresh).

- Greeting with the date under it, then SummaryTiles (C6): Teams, Upcoming and To answer, from the data Home already loads, linking to Teams and Schedule.
- Upcoming events are EventCards (C8) in the right column (four) and on phones (three, under "Coming up"), replacing the tinted next-event box and the boxed date list.
- More space between the parts; the upcoming events sit on the page instead of in a card.
- Accessibility found by the new signed-in axe run: the notifications bell and the account menu no longer have an accessible name that differs from their visible text.
- Tests: signed-in browser tests for Home and axe (light and dark) for it.

## 0.63.8 — 2026-11-27

Signed-in browser fixtures (emulators only, synthetic data) and the profile directory's adult filter.

- `PersonPicker` lists profiles with `where("adult", "==", true)` next to the keyword filter (the new Firestore rules refuse a profiles list without it); unit test added.
- Opt-in `E2E_WORLD=1` Playwright projects: seed a synthetic world through the real API into the Auth and Firestore emulators (two teams with chat, single and weekly events, posts, DMs, notifications, a community, adult profiles and one unmarked minor that must not be found), sign Ada in through the sign-in form, and capture the H screens at 375 and 1440 px, light and dark. See tests/e2e/world/start.md. The normal suite is unchanged.

## 0.63.7 — 2026-11-26

- The four scripted smooth scrolls (compose, back to top on Home and Videos, jump to a pinned message) use a shared `prefersReducedMotion()` helper and scroll instantly under reduced motion (N13).
- Checked the whiteboard toast: `.frame .team-hub .wb-toast` (app.css) outranks the fixed `bottom: 24px` rule, so it sits above the phone tab bar.

## 0.63.6 — 2026-11-26

Navigation motion onto the K7 tokens (N13). Motion polish only; no routing changes.

- Dialogs open over the sheet time (`--dur-sheet`, 300 ms, `--ease`) with a short rise and a backdrop fade; both are 0 under reduced motion.
- The username check spinner stops under reduced motion; the pinned-message highlight fade uses `--dur-base` instead of a fixed 0.4 s.
- Tests: reduced-motion and token checks, and a width-change check (the page is not reloaded, URL and scroll place stay). Opt-in video recordings of the main journeys at 375 and 1440 px, light and dark (`E2E_MOTION=1`, projects `motion-*`), saved untracked under `review/web/motion/`.

## 0.63.5 — 2026-11-26

UI review fixes for the shell and components (Sprint 3 lane C). No routes, logic or permissions change.

- Blocker: an EmptyState's primary button was invisible (`.empty a` set the accent colour on an accent fill); it is now `.empty a:not(.btn)`.
- Confirm dialogs have their own title and confirm label for unblock, block, delete post, take back repost, leave team or community, make owner, cancel request, move Discord rooms, deal players, regenerate or replace the schedule, the staff actions, finish and cancel draft ("Keep draft" / "Cancel draft"), and "Tell the community?" ("Post it" / "Not now"). Destructive: delete post, block, make owner, move rooms, deal teams, regenerate and replace schedule.
- Phone: `--tabbar-h` is on `:root`; focused fields scroll above the tab bar (`scroll-padding-bottom`); the floating Post button hides where the stats dock or tournament bar shows; tab and rail labels are 11 px and ellipsise.
- Sidebar links are 48 px high; the search clear button has a 48 px hit area and the WebKit cancel button is hidden; summary-tile labels wrap and tiles go two across under 360 px.
- Second confirm question answers the first with no; a ReactNode message is not wrapped in a paragraph; ErrorState drops the old `form-error error-note` classes; SearchField's `role="search"` is opt-in (`landmark`); "Your sideline" is a paragraph and the sidebar a plain `div`.
- Tests: CRLF-safe CSS reads, new unit and browser checks for each fix, and `E2E_PORT` to run the browser tests on another port.

## 0.63.4 — 2026-11-26

Browser-test setup only: the route check (N8) is its own Playwright project that runs after the width projects (it starts a stub API on port 8787, which must not run beside them), and the shell width test has a longer timeout for first-visit compiles.

## 0.63.3 — 2026-11-26

Browser tests only (Sprint 3 N8 and N10): every page in `app/**/page.tsx` opens signed out (77 checks, with a stub API answering 404 so server-rendered pages do not need a real one), and the shell works by keyboard (skip link, reading order, focus rings, only the visible navigation is reachable, arrows on chips and tabs). The review-picture spec also captures the new gallery sections.

## 0.63.2 — 2026-11-26

C9: 168 plain `<p className="form-error">` messages in 84 files are now the shared ErrorNote (ErrorState): the same words in a soft red box, announced as an alert (`role="alert"`), the same colours in light and dark. Messages that sit in a form row keep their place; nothing about when an error shows has changed.

## 0.63.1 — 2026-11-26

C10: the browser's `window.confirm` is replaced by the shared ConfirmDialog (`useConfirm()`) in 39 files, about 60 call sites: deletes, removals, withdrawals, unblock, publish and the rest. Deletes and removals use the destructive variant. Same questions, same outcomes; only the dialog is new.

- Left on purpose: the two payment screens (`Payments.tsx`, `StaffPayments.tsx`, behaviour not touched without approval) and `StatsHome.tsx`, whose helper returns the answer synchronously. `tests/unit/noNativeConfirm.test.ts` fails if any other `confirm()` comes back.

## 0.63.0 — 2026-11-26

Shared components C5-C10, the website halves (Sprint 3). Same names as the app's: CoverHeader, SummaryTiles, ListRow, EventCard, DateBadge, EmptyState, ErrorState, LoadingState, TextField, SearchField, ConfirmDialog. All in `components/ui/`, every state on the `/dev/ui` gallery. No business logic, routes or permissions change.

- New: CoverHeader, SummaryTiles, ListRow, EventCard (RSVP chip, Cancelled, Repeats), DateBadge, TextField, TextArea, SearchField, ConfirmDialog, and `useConfirm()` with a `ConfirmProvider` in the layout (destructive variant; Esc cancels; focus returns to the opener; messages keep their line breaks).
- `StatusViews.tsx` (`Loading`, `EmptyState`, `ErrorNote`) now renders the shared LoadingState, EmptyState and ErrorState (a soft red box, `role="alert"`, a 48 px Try again button).
- `DateTile` and the event list's date badge are the shared DateBadge.
- `Dialog` keeps Tab inside the dialog (it wraps at the ends), so every modal has a focus trap.
- `Button` accepts `ref`.

## 0.62.0 — 2026-11-26

Website shell matching the boards (Sprint 3 S3, UI-Q5 and UI-Q11). No route changes.

- Sidebar from 900 px; an icon rail from 600 to 899 px; the tabs as a bar fixed to the bottom under 600 px (it was a row under the top bar). The right panel shows from 1200 px, and the whole shell is capped at 1600 px.
- Members' tab order is Home, Discover, Teams, Schedule, Chats. Learn is no longer a member tab: it opens under Discover (highlighted there, a "Learn to play" link in the sidebar, and a card on Discover). Signed-out visitors keep Learn as a tab.
- Bottom-fixed elements (floating Post, voice bar, game and stats docks, whiteboard toast) sit above the bottom bar, with the safe-area inset.
- A "Skip to content" link; the icon rail's create button has a name.
- Tests: tests/e2e/shell.spec.ts (N9) and tests/unit/AppFrame.test.tsx.

## 0.61.0 — 2026-11-26

Release-branch merge of #3a (account gate, web 0.60.0/0.60.1 on hold/3a-account-gate) with C1-C4 (0.59.9-0.59.14).

- 0.60.1 on the #3a branch was the same video-upload flag change as 0.59.8 below; it is listed once.

## 0.60.0 — 2026-11-26

Account gate (SEC-2, item #3a; docs/specifications/contracts/account-gate.md):
the website explains the gate, the API and rules enforce it.

- A write refused with 403 `account_incomplete` asks the status route once,
  refreshes the token if told (`refreshToken: true`) and retries once; if
  still refused it shows the first missing step: verify your email, About
  you (birth date) or the Terms. No loops. Every answer carrying
  `refreshToken: true` refreshes the token.
- New "Verify your email" step (resend, "I've verified" reloads the user
  and refreshes the token). Email sign-up now sends Firebase's verification
  email.
- Adults only (18+): the sign-up and About you birth date are refused under
  18 with the server's message; the guardian fields are gone; under 18 ends
  at a "Stall 10 is for players 18 and older" page with Sign out and Delete
  account (the account is no longer removed automatically).
- The birth date is read-only once saved; a refused change shows the
  server's message and support@stall10.app.
- Onboarding order: the birth date is saved (and the token refreshed with
  `ageOk`) before the username is claimed; accounts that skipped it are
  asked About you before "Your name and username".

## 0.59.14 — 2026-11-26

Review fixes 2 for C1-C4 (Sprint 2).

- Visitor home: the "From the community" link is drawn as the single feed tab
  again (accent text and underline); it lost its style when the feed tabs
  moved to SegmentedTabs.
- A loading button keeps full colour (only disabled buttons dim), and a
  disabled button no longer takes the hover fill.
- Scrolling tab and chip bars fade at the end (or start) that has more, only
  while they overflow.
- Avatar: a picture is not treated as broken just because an SVG reports no
  natural width.

## 0.59.13 — 2026-11-26

Review fixes for C1-C4 (Sprint 2).

- Fixes found in review of C1-C4: migrated pills keep their row layout
  (`.row-card > .ui-pill`, member roles, team share, team banner and roster
  sizes); `Button` and `IconButton` are client components and `buttonClass`
  moved to its own plain module so server components can use it; the existing
  `.btn-danger` stays solid ink (only the Button's destructive variant is the
  error fill); the gallery's browser checks are skipped against a deployed
  site, and a check that Explore, Learn and Sign in do not scroll sideways at
  320 px was added.

## 0.59.12 — 2026-11-26

C4: Avatar, TeamLogo, AvatarStack (Sprint 2).

- New `Avatar`, `TeamLogo` and `AvatarStack` (components/ui/Avatar.tsx): the
  image, else the initials, else a neutral glyph; a picture that fails to
  load falls back the same way. `AvatarStack` overlaps avatars with a "+N".
  Decorative unless given a `label`. Parity with the app's Avatar, TeamLogo
  and AvatarStack. `components/Avatar.tsx` and `TeamBadge` stay as thin
  re-exports so no caller changed.
- The sidebar's "Your spaces" and Home's team strip no longer colour each team
  from a hash of its id: a logo is drawn by kind (team, pickup community,
  school or club) from tokens. The team page's member stack uses
  `AvatarStack`. In dark mode the team logo blue is a little deeper (50% team
  over the board, from 55%) so its initials pass 4.5:1.
- The K5-D check on the hashed tints is replaced by a check on the logo tones
  in light and dark and that no per-team colour is left.

## 0.59.11 — 2026-11-26

C3: SegmentedTabs and FilterChips (Sprint 2).

- New `SegmentedTabs` and `FilterChips` (components/ui): the selected tab or
  chip is filled indigo with heavier text; the bar scrolls sideways instead of
  wrapping (holds up at 320 px and large text); each is a 48 px target.
  `SegmentedTabs` is a proper ARIA tablist (one Tab stop, Left/Right with wrap,
  Home/End, `aria-selected`, optional `aria-controls`); `variant="underline"`
  draws the line style. `FilterChips` is a radio group (one choice) or toggle
  buttons with `aria-pressed` (`multiple`). Parity with the app's
  SegmentedTabs and FilterChip.
- Moved onto them: the Home feed tabs (their own key code is gone), schedule
  view and filter, notifications filter, Explore chips, following settings,
  draft divisions, invite dialog, meeting panel and list, playbook, game and
  tournament stats tabs, group tournament tabs. Tabs that are links (Messages,
  team schedule) and the play editor's steps are left as they are.
- Their old per-page button styling is removed from the stylesheets.

## 0.59.10 — 2026-11-26

C2: Button and IconButton (Sprint 2).

- New `Button` and `IconButton` (components/ui): primary, secondary, ghost,
  destructive; small, medium, large; loading keeps focus, shows a spinner,
  ignores clicks and sets `aria-busy`. `buttonClass()` styles links the same.
  Parity with the app's AppButton.
- `.btn*` and `.icon-btn` gain hover, pressed and loading states from tokens
  (no brightness filters) and a 48 px hit area in every size without moving
  the layout (an invisible band around the control). The Button's destructive
  variant is the error fill; the existing `.btn-danger` (solid ink) is
  unchanged, pending the owner's choice between them.
- Messages, Notifications, Schedule, the invite and create/join dialogs use
  the components; the other buttons get the new states through the classes.

## 0.59.9 — 2026-11-26

C1: StatusPill (Sprint 2).

- New `StatusPill` (components/ui): one soft-fill pill for every status, with
  a label and an optional icon, in six tones (neutral, accent, success,
  attention, live, error). Parity with the app's StatusPill.
- `RsvpPill` and the loose "Needs RSVP" / "RSVP needed" / "Vote" spans now use
  it (`NeedsPill`). Plain status spans on tournaments, entries, rosters, team
  share, profile, explore, drafts and payments moved from `.pill` to it, with
  tones chosen by meaning (accepted success, declined error, live live, ...).
  Pills that are buttons or links, and counts, keep `.pill` / `.count-badge`.
- A components gallery at /dev/ui (404 in production) and browser checks on it.

## 0.59.8 — 2026-11-26

Video uploads behind the server flag (item #13, website part; docs/specifications/contracts/meta-flags.md).

- The site reads `meta/flags` from Firestore (readable signed out). Native
  video upload is offered only while `videoUploads` is literally `true`;
  loading, unreadable, missing or mistyped means closed.
- Team and direct chat: while closed, the attach button and menu say "Photo
  or file", and a video (picked or pasted, by type or by name: .mp4 .mov
  .m4v .webm .3gp) is refused with "Video uploads aren't available right
  now." before any request. Photos and documents are unchanged.
- If the flag is turned off after the page loads, the API's 412 message is
  shown on that file.
- The site has no other native video upload: team videos are YouTube links.
  No web version gate (the contract explains why).

## 0.59.7 — 2026-11-26

- Crash reporting (#7): `app/global-error.tsx` and `app/error.tsx` show a
  friendly message with "Try again" and a link home, and report the error
  (message, stack trimmed to 8 KB, page path without query string, web
  version, digest) to the API's `POST /v1/client-errors`. Uncaught errors
  and unhandled rejections are reported too: once per error per page
  load, at most 5 per page. Emails, tokens and query strings are blanked
  first; failures are silent.

## 0.59.6 — 2026-11-26

- Text, spacing, corner and motion tokens in `site.css` (K6/K7): `--text-<name>`
  (`weight size/line`, plus `--text-<name>-size`), `--space-<name>`,
  `--radius-pill`, `--dur-fast/base/sheet` and `--ease`; durations are 0
  under `prefers-reduced-motion`. Spacing, font sizes, corner radii and
  transitions that equalled a token now use it (no layout change; the
  .15s transitions now run at 120ms). The 26 skipped token-parity checks run.

## 0.59.5 — 2026-11-24

- Notifications: each row has an icon for what happened (like, repost,
  comment, follower, mention, message, meeting, event, …, as the app's
  bubble), the count sits beside the title instead of across the card,
  and Follow requests and its arrow aren't underlined.
- Styled links (cards, rows, buttons) are no longer underlined anywhere
  unless their own style says so (`:where(a[class])` in `site.css`);
  links in text keep theirs.

## 0.59.4 — 2026-11-24

- New logo colours: a red disc with a turf-green trail (logo and favicon,
  from the app's `tool/brand/stall10_logo.py`).

## 0.59.3 — 2026-11-24

- Hosting from a team: the form starts with the team's division and
  level ticked, and "Enter <team> in this event" (on by default) puts
  the team in its own event, with no fee.
- The host's team shows "Host · no fee"; it isn't asked to pay.
- Tournament cards show spots left per division ("Mixed: 3 left").
- The Captains' channel button shows only to organizers and the captains
  picked with a roster; other team admins message the organizers about
  their team.
- Paying needs the roster's minimum first, and confirms the team's spot
  (the reason shows on the Pay button until then).

## 0.59.2 — 2026-11-24

- Pay: when a fee can't be paid online, the reason shows (the host isn't
  set up for online payments, you run the event, …) above "We'll pay
  another way", instead of no button and no reason.

## 0.59.1 — 2026-11-24

- Setting up payouts more than 15 minutes after signing in asks you to
  confirm it's you (password, Google or Apple) and then opens Stripe's
  form, instead of Stripe's form saying it couldn't sign in.
- "Set up payouts" (was "Set up payments with Stripe"), with a line saying
  Stall 10 pays hosts through Stripe and never sees their details
  (`payoutsSetupNote`), so hosts know they aren't opening a Stripe account.

## 0.59.0 — 2026-11-23

Stall 10 collects every fee and pays hosts out. With app 0.0.51 and API
0.47.0.

- Embedded Checkout loads on Stall 10's account (no `stripeAccount` when
  the API sends none).
- Payouts card: new wording (Stall 10 sends the whole fee once each event
  is over; no Stripe account needed), held, sent, refunded and owed
  totals, and **Bank account and payouts** (Stripe's notification banner,
  account management and payouts components) once it's on.
  `/embed/payouts?view=manage` shows the same in the app's WebView.
- **Refund** for a fee paid online, on the event's Teams tab and hat
  signups, in place of the paid checkbox; it asks first and says the
  service and processing fees aren't refunded.
- Payouts card: **Each fee**, the list of fees paid online and where each
  stands. Payout setup says when a fresh sign-in is needed.
- `/staff`: **Payments**, problems found by the check against Stripe, the
  latest payments, **Send what's due to hosts** and **Check against
  Stripe** (staff only).
- `/staff` Payments: **Waiting for approval** (a host's first payout, and
  an event's once its payouts pass $2,000) with **Approve**.
- The event form's Publish waits until registration can open, 60 days
  before the start (Save draft still works), and says when.
- Terms and privacy: paying fees and getting paid (Stall 10 collects,
  payout hold, refunds, disputes, owed amounts, Stripe's agreements),
  payment records and Stripe in the privacy policy.

## 0.58.0 — 2026-11-23

With app 0.0.50 and API 0.46.0.

- **Respond** to a tournament invite a step at a time
  (`/tournaments/:id/respond`, also `/enter`): Accept or Decline first,
  then the roster (or **Set later**), then the fee (or **Pay later**),
  then **Request confirmed!** with what's left. Applying to a public
  event is the same flow and ends with **Request sent!**.
- The team page's invites have one **Respond** button, and **Entries to
  finish** lists entries still missing a roster or fee with **Finish
  entry**.
- Organizers: the event page's **Run your event** card (registration,
  confirm seeds, publish every schedule at once, play). The Teams tab
  saves the seed order once (**Save order** / **Confirm seeds**) and
  flags **Roster missing** and **Unpaid** teams.
- Event form: **Fees & deadline** (one entry deadline for rosters and
  fees) and a **Director** step (a Stall 10 member, or anyone by name,
  email and phone). The event page shows the director with **Message**,
  or their email and phone; visitors see the name only.
- Payments: Stripe setup happens on the page (embedded onboarding) with
  a **Payments: On / Finish setup / Not set up** status; organizers who
  aren't the owner are told who sets it up. Team settings show it to
  anyone who manages events. `/embed/payouts` hosts the same form for
  the app.
- A paid hat signup goes on to **Payment** (pay now or later), then
  **You're signed up!**.
- Deleting an event says its captains' chats go too.

## 0.57.0 — 2026-11-22

- Tournament invites have a reply-by time: the host form's **Invited
  teams answer by** (2 weeks before it starts by default, or 3 days, 1
  or 3 weeks, 30 days, or no deadline). After it the invite is
  **Expired** for both sides; the host's **Invite again** sends a fresh
  one.
- A team's admins see its tournament invites on the team page, with
  **Accept** (straight to picking captains) and **Decline**.
- Organizers who also enter a team see **Your teams** (its entry, invite
  and fee) on the event page; it was hidden from the event's managers.
- **Pay online** opens Stripe's embedded Checkout inside the page
  (`@stripe/stripe-js` 10.2.1, on the host's account) when
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is set; without it, Stripe's page
  as before. `Permissions-Policy` allows `payment` for Stripe's frames
  (wallets).
- Accessibility (Lighthouse on dev): a post's author and time links are
  at least 24px tall (tap target size), and the footer's version text is
  no longer faded below 4.5:1 contrast.
- Fees: Stall 10's 3% and Stripe's card fee are always added to what the
  payer pays, so organizers get the whole fee; the form's "Teams cover
  the processing fee" checkbox is gone and the notes say what payers pay.

## 0.56.1 — 2026-11-22

- Pinned messages are their own view, from a room's ⋯: a card for each
  pin (author, date, text and files). Click one to jump to it in the
  chat, loading older messages as needed; it's tinted for a moment. The
  pinned strip is gone.
- Learn to play and the rules of ultimate are one page (`/learn`, the
  rules at `#rules`, each opening in place; `/rules` redirects there).
  On phones the lessons index is a compact list and the spacing is
  tighter. Settings and Help link Learn to play once.

- Chats: the reactions bubble on the first message (no room above it in
  the message list) opens under the message instead of behind the chat
  header, so its emoji can be picked.

- Security headers on every page: no framing (`X-Frame-Options: DENY`,
  `frame-ancestors 'none'`), `nosniff`, a strict referrer policy and a
  permissions policy; `X-Powered-By` removed (pentest P5).

## 0.56.0 — 2026-11-22

With app 0.0.47 and API 0.43.0.

- Pickup communities and schools/clubs have no division or level (create
  and settings); a team inside a school or club picks its level.
- Hosted events: **Who can enter** (Teams apply / Players sign up / Teams
  and players for leagues), `entryChoices` in shared.
- Team fee shares (`TeamShare.tsx`) on the team feed, as the app.
- Team chat rooms: ⋯ or right-click → **Mute notifications**; muted rooms
  show 🔕 and no unread dot.
- Chats: **Team chats** and **Direct messages** fold away for the browser
  session (sessionStorage).
- @mentions (`Mentions.tsx`): suggestions above the composer (arrows,
  Enter or Tab), mentions marked in messages, and "… mentioned you" on the
  team's row in Chats until the room is read (`useTeamChats`).
- **Rules of ultimate** (`/rules`, public) and Settings → **Help**
  (`/settings/help`), from `guides.ts` (`rulesGuide`, `helpTopics`,
  `officialRules`), as the app. Our own summary, linking the official
  USA Ultimate and WFDF rules.

## 0.55.1 — 2026-11-22

- Profile card: the name, then "@username · pronouns" and the badges
  (Stall 10 staff, Private profile) centered; the bio and details below a
  rule, left-aligned, one detail per line with an icon (hometown, school,
  throwing hand, playing since).
- Settings shows **Stall 10 staff: reports** (the `/staff` queue) to
  staff.
- `firebase/scripts/set-staff.mjs` read the first argument as the
  project when `--project` was left out; new `set-official.mjs` marks a
  team an official organizer.

## 0.55.0 — 2026-11-22

Works with API 0.42.0.

- **Before you start** (`AgreeTerms.tsx`, in `PersonalGate`): every
  member reads a summary of the Community Guidelines and agrees to them
  and the Terms of Service, after the name step and before About you.
  Existing members see it once. `/guidelines` is readable without it.
- Composer: a header with your picture (it opens your profile), your
  name and "Posting to" with the audience picker; the post below; the
  tools and **Send** in the footer. The empty box's hint goes round
  `postPrompts` (packages/shared).
- Inbox is now **Chats** (the tab, the page and its first view).
- The Chats tab has an unread bubble (`useUnreadChats`): conversations
  and team chats with something new, leaving out muted ones. Muted
  conversations and rooms show no unread dot (`useMutedRooms`,
  `teamChatSummary`'s `muted`).
- Notifications: messages are no longer listed or counted on the bell
  (they're in Chats); the Messages filter is gone. Opening a notification
  replaces the list in the history with the page it belongs under
  (`webParent` in packages/shared), so back goes to the team, Chats,
  the tournament or Home.
- Event and meeting editors: the Starts and Ends fields line up, with
  "(optional)" on the label's line (`.form-row`).
- Delete your account and Help: deleting works on the website (Settings
  → Account), and the legal pages give support@stall10.app.

## 0.54.0 — 2026-11-22

Works with API 0.41.0.

- Tournament chats with the organizers (`tournaments/TournamentChats.tsx`):
  a "Questions?" card on a hosted tournament's overview for captains of
  entered teams (the Captains' channel, and Message the organizers for
  each of their teams) and "Talk with captains" for organizers, who also
  get Message on each team's row (Waiting and the seeded teams). They
  open in Messages, where a tournament chat lists its people and links
  to the tournament, with no rename, add, remove or leave.
- "At a tournament" in the composer lists followed tournaments from a
  week before they start to their last day
  (`GET /v1/me/tag-tournaments`), and is hidden when none are.
- The "At …" tag on a post links to the tournament (`tournamentTagHref`:
  the hosted page, falling back to the group's tournament).
- Following: hosted tournaments open their own page; they opened the
  group-tournament page, which couldn't show them.

## 0.53.0 — 2026-11-21

Works with API 0.40.0 (online payments; shows nothing until Stripe is set
up on the API).

**Added**
- Hosts: the host's owner sees "Take payments online" on the event page
  and connects Stripe (`PayoutsCard`); `/payments/payouts` is where
  Stripe sends them back, and asks for a fresh link when one expired.
- Payers: "Pay $400 online" on each of your teams' entries (with whether
  its fee is paid) and on your own signup when the host takes payments
  (`PayOnline`); Stripe Checkout opens in the tab and comes back to
  `/payments/done`.
- Hosts see what reaches them of a fee paid online, under the price in
  the event form ("Paid online in Stall 10, you get about $94.80 of each
  $100…", `FeeBreakdownNote`) and on the payout card for the event's own
  fee. The fee section no longer says teams always pay the host directly.
- "Teams cover the processing fee" in the event form: paid online, the
  payer pays e.g. $105.41 for a $100 fee and the host gets $100; the Pay
  button shows the total and the processing fee.
- After paying: "Checking your payment…" until the API has asked Stripe
  (no second Pay button meanwhile), and "Your bank payment is
  processing…" while a bank payment clears.
- Marking a player's entry fee paid ticks at once and undoes itself if
  the save fails.
- "We'll pay another way" under the Pay button (and in its place when the
  host doesn't take payments online), with Undo; the host's lists show
  "Paying another way".
- Hosts mark teams' bid and spot fees paid on the Teams tab, as in the
  app (it wasn't possible on the website before), and add a note to any
  payment ("Check #1042"; `HostPaymentControls`), through
  `PUT /v1/tournaments/:id/payments/:payerId`.
- With online payments on, the form's "How to pay" reads "Other ways to
  pay".

## 0.52.0 — 2026-11-21

With app 0.0.43 and API 0.39.0.

**Added**
- Repeating events: new events (team, My calendar and shared calendars)
  have **Repeat**: daily, weekly on the day, every 2 weeks or monthly on
  the date, until an end date, with how many events that makes. Repeating
  events show "Repeats weekly until …". Editing or deleting one asks
  **this event** or **this and following events** (`components/Repeat.tsx`).
- **Directions** opens a menu: Apple Maps (on Apple devices), Google Maps
  or Waze (`directionsOptions` in packages/shared, `components/Directions.tsx`).

**Changed**
- Schedule, Month: the picked day's whole week (Monday to Sunday) is
  listed under the grid, and its row is tinted.
- Schedule's Calendars card is compact: the calendars on one line, one
  **Manage** button and one sentence instead of two links.

## 0.51.0 — 2026-11-20

With app 0.0.42 and API 0.38.0.

**Added**
- Word filter and photo checks, from the API: text with slurs or hate
  terms is refused with the community-guidelines message, swearing is
  saved masked, and unsafe photos are refused on upload.
- Community guidelines: "Words and photos we filter".

**Changed**
- Calendar settings: one **Subscribe** button opens the choices for this
  device (`subscribeOptions` in packages/shared): Apple Calendar on Apple
  devices, Google, Outlook and Outlook for work or school (straight to
  Outlook's subscribe page), and Copy link. The text says how often each
  calendar app checks the link.

**Fixed**
- Home's Upcoming events: an event's title opens it on its team's
  schedule, as the app's Coming up card and the sidebar already did.

## 0.50.0 — 2026-11-20

With app 0.0.41 and API 0.37.0.

**Added**
- Report on posts, comments, team posts and their comments, team chat,
  direct messages and profiles: a reason, optional details, and "Also
  block". Block and unblock from profiles and direct conversations.
- Posts, comments, message requests and group messages from people
  blocked either way are hidden; a blocked conversation says so in place
  of the composer.
- Settings › Blocked accounts; a team's Reports (Team settings, for its
  admins and moderators); `/staff`, the report queue for Stall 10's staff.
- "Stall 10 staff" badge on staff members' profiles (`staff/{uid}`).
- Community guidelines page (`/guidelines`, a draft for review), linked
  from the footer and Help; Help explains reporting and blocking.

## 0.49.0 — 2026-11-20

With app 0.0.40.

**Added**
- Schedule event editor: "New shared calendar…" in the Calendar list
  makes a calendar there (name, color, Can view / Can edit, people to
  invite) and selects it for the event.
- Add to calendar → Share…: the browser's share sheet with the .ics file
  (or the text), else copies "Title · when · where".

## 0.48.0 — 2026-11-20

With app 0.0.39. Needs API 0.36.0 for emoji beyond the old eight.

**Added**
- Chat reactions as the app: double-click a message (or React) for a
  bubble of quick reactions over it, with + for every emoji by group
  (`chatQuickReactions`, `chatReactionGroups` in `packages/shared`).
  The quick ones are now the app's ❤️ 👍 👎 😂 ‼️ ❓.

## 0.47.0 — 2026-11-20

Redesign features, second batch, with app 0.0.38. Needs API 0.35.0.
Details in `docs/product-spec.md` §8.1 items 35–44.

**Added**
- Tournaments: bracket page (`/tournaments/:id/bracket`), −/+ score
  steppers, league week stepper, Enter a team page
  (`/tournaments/:id/enter`), host form in steps with Save draft /
  Publish, Share (or copy link).
- Team videos: notes and clips pinned to moments (YouTube now plays
  through YouTube's IFrame API so notes can seek), comments, tag to an
  event; events list their tagged videos.
- "Add to calendar" menu: Google Calendar, Outlook, Apple / other
  (.ics).
- Team page: Going and New in chat tiles; roster Role column, O-line /
  D-line groups, Edit lines, Invites pending; More rows with
  descriptions, Manage team and Leave.
- Chat polls in team rooms.
- Team feed: Pin / Unpin (up to 3), comments with counts, "Post to the
  team…".
- Settings › Roles: per-person permissions with presets. Settings ›
  Visibility: Allow join requests; Request to join for outsiders.
- Discord import: Pick channels.
- Community pages: Next pickup card with RSVP, Chat rooms, Organizers.

**Changed**
- The Teams tab always opens `/teams` (`useSingleTeam` removed).

## 0.46.0 — 2026-11-20

Redesign features, with app 0.0.37. Needs API 0.34.0. Details in
`docs/product-spec.md` §8.1 items 26–34.

**Added**
- Live running scores: "Live score" dialog for captains and hosts;
  LIVE pill and score on games, the live header, tournament-day card
  and Discover's "Live now" (`useLiveScores`).
- Team Settings › Sections (new teams start with Feed, Schedule, Chat,
  Roster; `SectionGate`, `SectionsHint`) and Settings › Visibility ›
  Public team page.
- Playbook whiteboard: `/teams/:id/playbook?view=whiteboard`,
  `/teams/:id/whiteboards/new` and `/whiteboards/:playId`.
- Notes on event and meeting RSVPs (`RsvpNote`).
- Schedule List / Month switch.
- Meetings tab: Upcoming / Past, Live now, Needs RSVP.
- Team rooms: pinned messages and shared event cards (`ChatExtras`).
- Settings › Account › Download your data.
- Learn progress ("N of 12 read") and "N spots left" on tournament
  cards (`useTournamentSpots`).

## 0.45.0 — 2026-11-20

Navigation and the "Turf & Disc" redesign, with app 0.0.36. Works with
API 0.33.0. Plan: `docs/redesign-plan.md`.

**Changed**
- Navigation as the app: Home, Discover, Schedule, Teams, Inbox. Discover
  (`/explore`) takes in Find events: `/discover`, `/events` and
  `/schedule?view=find` redirect; chips All, Tournaments, Leagues,
  Pickup, Teams, Communities, Players (`?only=`). Header "Join free".
  Home feed tabs Your teams / Following / Everyone (old `?tab=` values
  still open), no composer on Everyone. The Teams tab opens your only
  team (`useSingleTeam`) and the team page links back to All teams.
- New palette and type (light by default, dark from the system or the
  toggle): turf green for actions, scoreboard navy for live and today,
  amber only for what is yours to do, red only for live games; Inter and
  Barlow Condensed (next/font) for scores, dates and the wordmark. New
  tokens in `site.css` (old names kept as aliases).
- Every page restyled: frame and public pages (W1), member pages (W2:
  home "Needs you", schedule grouped by day with "Needs RSVP", inbox,
  notifications grouped Today / Earlier, settings with an Appearance
  Light / Dark / System control, create team), team hub (W3: compact
  header with initials badge and a Message button, schedule with
  "Directions", a "Notes" card and counts on each RSVP answer, room
  access None / Read / Read & write, playbook grids, video rows, navy
  meeting room), tournaments, drafts and stats (W4: navy live header,
  live days open on Schedule, "Next steps", host chooser "What are you
  hosting?" / "Host as" in the order Tournament · League · Hat, Teams
  tab "Accept applications above", publish card with games as a stat,
  signups Accepted / To decide / Waitlist with an MMP/WMP bar).
- Delete, leave and other destructive buttons are solid ink or neutral,
  not red. The finish-sign-up intro no longer mentions USA Ultimate.

**Removed**
- `/events` page (now Discover's Coming up).

## 0.44.0 — 2026-11-19

Tournaments tab when one is ahead, with app 0.0.34. Works with API 0.33.0.

**Changed**
- A team's hub shows **Tournaments** in its tab row, after Chat, while
  the team has a tournament ahead (members; `hasTournamentAhead` in
  `@stall10/shared`, the app's rule), and drops it from More then.
- The team's Tournaments page starts with its tournament-day card when it
  has one.

## 0.43.0 — 2026-11-19

Tournament-day card, with app 0.0.33. Works with API 0.33.0.

**Added**
- On a tournament day the member home page (phones: in place of Up next;
  wider: the side column) and the team page show the team's card: the
  tournament (Live when it is), the next game (opponent, time, field;
  "Tomorrow" from 17:00 the evening before), record and pool place, and
  the last result (`useTournamentDays`, `TournamentDayCard`). One rule
  with the app: `tournamentDay` in `@stall10/shared`. Between pools and
  the bracket it says **Next game to be decided**; a next game on another
  day shows the day. Wide screens show it in the side column, phones
  above the feed.
- Captains get **Report score** / **Confirm score** on the card. It opens
  `/tournaments/{id}?division=…&game=…`: the Schedule tab with the game
  first under **This game**, its score form open when it's theirs to
  report. `?tab=schedule|results` picks a tab.

## 0.42.0 — 2026-11-19

Team chats in Messages, with app 0.0.32. Needs API 0.33.0.

**Added**
- Messages' Inbox lists the member's team and community chats above
  their conversations (`useTeamChats`): which rooms have new messages, the
  newest's time, an unread dot. A click opens the team's Chat on the only
  unread room, else the newest. Search matches team names. One rule with
  the app: `teamChatSummary` in `@stall10/shared`.
- A team's room list shows rooms with unread messages bold with a dot;
  the open room is marked read (`PUT /v1/teams/:id/chats/:room/read`) as
  messages arrive.

## 0.41.0 — 2026-11-19

Stats per team on profiles, with app 0.0.31. Works with API 0.32.0.

**Added**
- A player's page has a **Team** menu on its Career table (two or more
  teams with stats; `profileStatsChoice` in `@stall10/shared`, the app's
  rule), kept in `?team=`. It narrows the table and the season tiles.
  The Career table also ends with a Career total row, as the app's does.

**Changed**
- The sidebar's short label for a pickup community is "Pickup".

## 0.40.0 — 2026-11-19

UI review release 1, with app 0.0.30. Works with API 0.31.1.

**Changed**
- One name for communities: "Pickup community" (was "Community group")
  and "community" (was "group") in every page, dialog and placeholder,
  with the app's words. Explore's chip is **Communities** (`?only=groups`
  still works). Group messages keep "group".
- Stats: **Track a tournament** (was New tournament) and **Tournament
  stats** for the list, as in the app.
- The static About and account-deletion pages say pickup communities.

**Added**
- The invite dialog's **QR code** button shows the link as a QR code to
  scan (the `qrcode` package, rendered to an inline SVG, dark on white in
  both themes).

## 0.39.1 — 2026-11-17

List caps (security review S4).

**Changed**
- A post shows its newest 100 comments, oldest first, as the app does
  (it showed the oldest 300). The database rules now refuse a comments
  query for more than 100.

## 0.39.0 — 2026-11-17

Private profiles' posts (security review S1). Works with API 0.31.0.

**Changed**
- A player's page listens for new posts with `private == false` unless
  it's the member's own page or a private profile they're an accepted
  follower of, as the database rules now require. What the page shows is
  unchanged (it comes from the API).

## 0.38.0 — 2026-11-16

Needs API 0.30.0: deploy the API first. The site now sends an `id` with
every new comment, and older APIs turn that down (400). 0.37.0 is the
payments branch's.

**Added**
- Offline queue, as in the app: a message (direct or team chat), post,
  team post or comment sent while Stall 10 can't be reached waits in this
  browser (IndexedDB, `lib/outbox.ts`) and sends by itself, in order,
  once it can. Each keeps the id it got when sent, so nothing is posted
  twice. Photos and files are uploaded when added, so the queued item is
  the finished request. One tab sends at a time (a Web Lock); other tabs
  follow along (BroadcastChannel).
- Whether Stall 10 can be reached (`lib/online.ts`): the browser's
  offline event, a send that couldn't get through, then `GET /health`
  every 15 seconds until it answers.
- A banner at the top while offline or while anything waits: "You're
  offline. 2 items will send when you're back." It opens "Waiting to
  send", with Try again (for one the server turned down) and Discard.
- Messages still waiting show at the end of their thread, faded, with
  "Waiting to send", "Sending…" or why it wasn't sent.
- Composers say "Couldn't reach Stall 10. Your message will send by
  itself once it can." when they queue instead of send.

Likes, reactions, RSVPs and edits aren't queued; they say they couldn't
reach Stall 10, as before.

## 0.36.0 — 2026-11-16

Works with API 0.28.0 (no API change).

**Changed**
- Workout exercises are cards: "Exercise 1" with remove, the name across,
  then Sets, Reps and Weight each named above its box (placeholders alone
  disappeared once typed in, and the one-line row was cramped on a phone).
  Minutes and Distance show examples; Distance says it's optional.

## 0.35.0 — 2026-11-16

Works with API 0.28.0 (no API change).

**Changed**
- Notifications stay in the list once opened, marked read; the page no
  longer marks everything read after a moment. Unread entries are bold
  and larger, read ones lighter. A Mark all read button joins Clear.
- Follow requests moved from Settings to the top of Notifications
  (`/notifications/requests`, showing how many wait); `/settings/requests`
  redirects there, and app routes `/settings/follow-requests` and
  `/notifications/follow-requests` both open it (`webRoute`).
- Messages and team chat show each message's time beside it on hover,
  for the messages under a name (the app shows them with a swipe).

## 0.34.0 — 2026-11-16

Works with API 0.28.0 (no API change).

**Changed**
- Posts have no Link tool (Home composer) or "Add a link" field (team
  post composer), as in the app: web addresses in a post's text are
  links (`LinkedText`, `splitLinks` in `lib/text.ts`). Older posts keep
  their links, shown and removable when edited.

## 0.33.0 — 2026-11-16

Needs API 0.28.0.

**Added**
- Rankings are public: visitors see team rankings with Level (Club,
  College, League, Pickup) and Division (Mixed, Open, Women, Masters)
  filters kept in the address; old `?division=` links still work. The
  Players tab asks visitors to sign up. Youth is never shown.
- Explore points visitors to rankings and tournaments.

**Changed**
- A team's own members aren't offered Follow on its banner, and members
  see one Settings gear (beside the tabs).
- The team feed's roster card tells visitors only what they can do ("See
  who's on the team.") and is hidden where the roster is members-only.
- Get started: "Join or create a team", ticked once you're on any team,
  opens the create-or-join choice.
- The composer adds a link you typed but didn't add when you post; both
  composers check links with the app's rule (`normalizeLink`), including
  the team page's; Escape in the link field drops what was typed.
- If the team picked in "To" leaves your list before you post, the post
  isn't sent (it used to go to Everyone).

## 0.32.0 — 2026-11-15

Needs API 0.27.0.

**Added**
- "Club teams are for players 16 and over" when creating a club team,
  moving a team to club, making a community's team, and on invite links
  and club team invites. A refused join shows why where it failed.
- The community role picker notes that club teams take no one from roles.
- After signing up with email, "About you" remembers your date of birth
  even if you leave and come back later or use another device (saved
  right after the account is made; it never holds up sign-up). Settings
  → Personal details starts from it too.

## 0.31.0 — 2026-11-15

More for signed-out visitors (parents, friends, colleagues). Needs API
0.26.0.

**Added**
- Learn is open to everyone and rendered on the server.
- Events and the Upcoming events card are open to everyone (My schedule
  stays for members).
- Teams has "Find a team or group" for everyone; for visitors the top
  bar's search goes there.
- Visitors see an adult team's roster (names, numbers, positions).
  Youth teams' rosters and groups' members stay private, with a note.
- Visitors can browse Tournaments and leagues and follow a published
  event's overview, teams, schedule, scores, standings, bracket and
  news; server-rendered, live events refresh every minute. Entering,
  signing up and following ask them to sign up or log in, then return.
- Group tournaments show visitors their public listing.
- The tournament form says the location and About are public.

**Changed** (visitor routes review)
- A youth team shows visitors its card only, with "Youth teams share
  their posts and schedule with members only." Signed-in people who
  aren't on it still see its public posts and events (read live, as the
  app does).
- Signed-in people who aren't on a youth team see "Rosters of youth
  teams are private: only members see them." in place of its roster.
- Team posts and the tournament News tab show visitors the author only
  when the author's profile is public.
- A tournament page asks the API for another division only when it's
  one of the event's (an unknown `?division=` shows the first).
- Roster pages aren't indexed by search engines; avatars and post
  photos load with `referrerPolicy="no-referrer"`.
- Members see their own team's real name and address in the hub's
  banner (the public page hides a drafted league team's name and a
  youth team's address). Signed in, Find a team uses the members'
  search, so it lists every team as the app's search does.

**Changed**
- Visitor prompts and home copy say what's open without an account.
- Server-rendered tournament dates show in UTC until the page loads,
  then in the viewer's time zone.

## 0.30.1 — 2026-11-15

**Changed**
- Signing up with Google or Apple asks "Your name and username": first
  and last name (filled in from Google or Apple when they share it) are
  the name on your profile, posts and rosters; the username is suggested
  from them until you change it.
- New accounts with no name (Apple can hide it) are asked for one before
  anything else; the Home username card asks it too.
- "About you" starts your legal name from the first and last name you
  just typed.

## 0.30.0 — 2026-11-15

Home and team pages redesign. Works with API 0.25.x.

**Added**
- Home leads with a greeting and one composer: "To: Everyone" or a team
  you manage (team posts get Title, Where and Public).
- Team strip with New / Join; "+" by Your spaces creates or joins.
- The Your teams tab is a feed of your teams' posts; feeds load as you
  scroll ("Older posts" as a fallback).
- Get started checklist on an empty For you feed; a Needs you card for
  join requests; Invitations and the next event above the feed on
  phones; a floating Post button on phones.
- Feed tabs work with the arrow keys (ARIA tabs).
- Team banner: Invite (with a join-request badge), Follow, Join for
  groups, Share, a Settings gear, member count with avatars and your
  role, a two-line description with "more", and "Invite-only — have a
  code?" for signed-in outsiders.
- One invite dialog from the banner, Roster, the feed and Settings:
  a link made on open with Copy and Share, the rotating code, search
  people (every kind, groups too) and join requests.
- Feed side column: six members with roles, "All N members" and Invite.
- Shared Loading, EmptyState and ErrorNote views; a visible focus ring.

**Changed**
- Team nav: six tabs, More ▾ and the gear, sticky below the top bar.
  "Teams" shows only for organizations.
- Playbook, Videos, Stats and Tournaments have their own URLs;
  `/more?tab=…` and `/plays` redirect.

## 0.29.0 — 2026-11-15

Review checklist fixes. Needs API 0.25.0 (confirming a score sends it).

**Added**
- Messages: search conversations by name, and "More conversations".
- Team schedule: "Earlier events"; `?event=` opens past events too.
- `/teams/:id/stats`, `/plays`, `/videos` and `/tournaments` open the
  matching More tab.

**Changed**
- Confirming a reported score sends the score shown, so one changed
  meanwhile isn't confirmed.
- Dates follow your browser's language.
- Logging in returns you to the page you were on.
- Entry fees without payment instructions say paying on Stall 10 is
  coming soon.
- The pull timer, line picker and substitution card open as dialogs.
- Lists that could grow without end are capped or paged.

**Fixed**
- A meeting call hangs up when you lose access, sign out, or switch
  account.
- The post and stats game pages show errors with Try again instead of
  loading forever; "see replies in the app" shows to visitors only.
- Players with the same name are drafted in a fixed order (by uid), as in
  the app.

**Removed**
- Unused components, helpers, CSS and the `team-draft` redirect page;
  duplicated helpers merged (dates, error text, my teams, dialogs, photo
  attachments).

## 0.28.1 — 2026-11-15

**Fixed**
- Cancelling or closing the Google or Apple sign-in window (sign-in,
  sign-up, and confirming it's you before deleting the account) shows no
  error; a blocked pop-up says to allow pop-ups. As in the app.

## 0.28.0 — 2026-11-15

Needs API 0.24.0 (Remove calls `DELETE /v1/uploads/:id`).

**Fixed** (security review of the messaging batch)
- A `/messages?to=` link asks before starting a conversation ("Message
  <name>"); it opens one without asking only if it already exists.
- Remove in the composer deletes the unsent chat file.
- Message drafts are kept per member and cleared on sign-out.

## 0.27.0 — 2026-11-15

**Changed** (security review of Explore and calls)
- Voice channels re-check your access while you're in them: losing
  access to the channel or team disconnects, and losing the right to
  talk mutes you and keeps you listening.
- Leaving or losing access while joining a call (even during the
  microphone prompt) always hangs up.
- The lobby camera preview only runs when the meeting can be joined.
- Per-person volume also covers screen-share sound, and no longer fails
  above 100% in browsers without Web Audio.
- Meeting and voice settings are kept per account, with at most 200
  per-person volumes; saved devices that are unplugged fall back to the
  default.
- Explore's Search retries a failed search.

## 0.26.0 — 2026-11-15

**Added**
- My schedule shows every team's upcoming events and meetings beside your
  calendars, soonest first, with the app's All / Team / Personal filter,
  team-name tags when you're on several teams, and Delete for event
  managers.

**Changed**
- My schedule drops an entry at its end, or once it starts without one,
  as the app does (calendar entries used to have an hour's grace).

## 0.25.1 — 2026-11-15

**Fixed** (shared test vectors with the app)
- The balanced draft deals players in the app's order with the app's
  seeded shuffle, so the same seed gives the same teams on both.
- "Add to calendar" downloads the same file as the app (no calendar
  name, so it adds to an existing calendar).
- The stats roster is ordered like the app's; play animation positions
  match the app exactly.

## 0.25.0 — 2026-11-15

Needs API 0.23.0 (chat uploads send the file's `name`).

**Added**
- Accept or decline team invites on Teams and the home page.
- Send any file in team chat and messages; videos play and files
  download with their name and size.
- Load older messages in conversations, team rooms and call chat.
- A Message button on player pages, and `/messages?to=` links.
- Unsent messages are kept as drafts per conversation and room (in this
  browser).

## 0.24.1 — 2026-11-15

**Fixed**
- The team schedule counts an event or meeting as upcoming until it
  ends (or two hours after it starts, without an end), as the app does;
  this morning's practice used to stay under Upcoming all day.
- `/tournaments/:id?host=` ignores a host that isn't an id.

## 0.24.0 — 2026-11-15

**Added**
- Explore searches tournaments as well as players, teams and groups,
  with the app's All / Players / Teams / Groups / Tournaments filters.
  Below search: upcoming tournaments and leagues, recent results, a
  rankings preview and shortcuts, as in the app.
- A voice channel call stays connected as you move around the site. A
  voice bar on every page shows the channel, with mute and disconnect;
  leaving the team or losing access to the room disconnects.
- Meetings: pick your microphone, camera and speaker (where the browser
  allows), preview your camera in the lobby, set the meeting volume,
  mute audio, and turn each person up to 200%. Choices are remembered
  on this browser; the meeting volume also applies to watch together.

## 0.23.0 — 2026-11-15

Needs API 0.22.0 (sharing calendar events sends `calendarId`).

**Added**
- Notifications open the matching page for tournaments, signups, drafts,
  plays, videos, stats games, group tournaments and meetings.
- Change password in Settings → Account (email accounts), with the app's
  password rules, checklist and strength meter.
- The theme toggle has a System choice beside Light and Dark.
- The team schedule lists meetings beside events, with "New meeting".
- "Share with my followers" on new events in My schedule.

**Changed**
- Draft URLs match the app: `draft/:div` is the host's balanced draft and
  `live-draft/:div` the captains' draft; old `team-draft/` links redirect.
- `/tournaments/:id?host=` falls back to that group's tournament.
- Sign-up needs 8+ characters with a letter and a number, as in the app
  (it was 6+).

## 0.22.0 — 2026-11-14

Needs API 0.21.0.

**Added**
- Home has For you, Community and Your teams tabs (in the URL). For you
  shows your teams' posts, followed teams' public posts, followed
  tournaments' news, and tagged and shared-event posts; a Team post
  button sits under the composer.
- Hosts post news on a tournament or league's News tab.
- Import from Discord in team Settings (owners): preview roles, folders
  and rooms, and sort rooms into a community's teams.
- Posts can be tagged with a tournament you follow; a new team event can
  be shared with your followers; a group tournament's announcement is
  tagged with it.

## 0.21.0 — 2026-11-14

Needs API 0.20.0, with the LiveKit settings for calls.

**Added**
- Meetings: a team's Meetings tab (live, upcoming, past); admins schedule
  and edit them; each meeting's page with RSVPs; the room with a lobby,
  camera, mic and screen share (asked for only on joining), people and
  volumes, letting people in, the call's chat and end for everyone.
- Watch together: admins play a team video (upload or YouTube) and
  everyone's player follows, in step with the app.
- "Meeting started" pop-ups on every page; meeting notifications open the
  meeting.
- Voice channels in team chat: join, mute, leave; members who can only
  read a room listen.

## 0.20.0 — 2026-11-14

Needs API 0.19.0.

**Added**
- Tournaments and leagues: find upcoming events (from Explore too); host
  one (tournament, hat or league) with format, divisions, who can play
  and fees; edit or delete it; the host's checklist to publish, open and
  close registration.
- Teams apply, accept invites, pick captains, withdraw or reserve a
  spot; hosts accept, waitlist or decline teams, invite teams and seed
  them.
- Schedules by day and league week; report, confirm and correct scores;
  pool and league standings, brackets and final places; event news.
- Player-entry events show signups on the event's Players tab, with
  links to each division's draft board and team editor.
- A team's Tournaments tab lists what it hosts and plays in; followed
  tournaments open their page.

## 0.19.0 — 2026-11-14

Needs API 0.18.0.

**Added**
- Communities' own tournaments: the Tournaments tab lists them (New
  tournament for organizers); each has Schedule, Standings, Bracket and
  Teams, a champion banner, your team's card, and Follow for outsiders.
- Captains report and confirm (or dispute) scores; organizers set any
  score and seed the bracket.
- The editor: link a Tournament event, dates, day start times, format,
  pools and rules, schedule preview, players from RSVPs, dealt teams,
  captains, Save and Publish, and an announcement after the first publish.
- A Tournament event shows "View …" or, for organizers, "Set up
  tournament"; followed group tournaments open their page from Following.

## 0.18.0 — 2026-11-14

Needs API 0.17.0.

**Added**
- Stats tab: season record, top +/-, tournament folders and games; stat
  keepers create games and tournaments, optionally linked to a schedule
  event.
- Live game tracker: point by point and play by play, with pull timer,
  subs, timeouts, game point, end or resume, undo and keyboard shortcuts.
  Plays save every few seconds and milestones at once, as in the app.
- Game lines (build, edit, import), the point log with halftime and
  timeouts, and the box score; tournament pages (games by round, roster,
  shared lines, stats); the season stats table; the roster players page.

## 0.17.0 — 2026-11-14

Needs API 0.16.0.

**Added**
- Players for player-entry tournaments and leagues: sign up with skill
  and gender match, see your status and fee, withdraw. Hosts accept,
  waitlist, decline and mark fees paid, with an unpaid filter.
- A live captains' draft board: captains and time per pick, a pick clock,
  every team side by side, the pool with "Best first" and gender filters,
  and the host's pause, resume, undo, auto-pick, finish and cancel.
- A team draft editor: deal balanced teams, shuffle, change the count,
  move players, rename, set captains, save; leagues create their real
  teams from it.

## 0.16.0 — 2026-11-14

Needs API 0.15.0.

**Added**
- Team videos: admins add YouTube links (checked with YouTube, title
  filled in), edit, move between folders and remove videos, and create,
  rename and delete folders.
- Folder filters (All, each folder, Unsorted) with counts, and the 5 GB
  upload-space bar for admins.
- Each video has its own page; uploaded videos now play on the website.
  Uploading files from the website waits on the video transcode job.

## 0.15.1 — 2026-11-14

Needs API 0.14.1.

**Fixed**
- Deleting a team says when others are still on it and waits until
  they're removed or it's handed over, as the API now requires.

## 0.15.0 — 2026-11-14

Needs API 0.14.0.

**Added**
- Playbook editor: admins add and edit plays on a field (players,
  defenders, disc, cones, cuts and throws), add steps where dragging a
  piece records its path, add step captions, undo and redo, and play the
  animation. Members open any play to watch it. Plays in the Playbook tab
  link to their page, and the tab has a "New play" button for admins.

## 0.14.0 — 2026-11-14

Needs API 0.13.0.

**Added**
- "… is typing" in direct and group conversations, and your own typing
  shown to others (sent at most every few seconds, cleared when you stop).
- Settings → Privacy: **Read receipts**.

## 0.13.0 — 2026-11-14

Team admin on the website. Needs API 0.12.0.

**Added**
- Team Settings → **Roles** (owners): custom roles with a name, color,
  permissions and members, reordered with ↑/↓; and **Keeps stats** per
  member on teams.
- **School or club** in a team's Settings: ask a community to list the
  team, cancel the request, or leave.
- A community's **Teams** tab for its admins: add a team, accept or
  decline teams asking to join, pick which community roles join each team,
  and take teams out.
- **Manage rooms** in team chat (members who manage chats): new rooms,
  voice rooms and folders, rename, who can see and post (Everyone, roles,
  single members), move between folders, reorder and delete.
- **Delete** a team, group or community (owners, typing its name).

**Fixed**
- The event editor read a community's roles as a list; they're a map, so
  it broke for communities with roles.

## 0.12.0 — 2026-11-14

The website is becoming a full way to use Stall 10 on its own. Needs API
0.11.0.

**Added**
- Settings → Profile: change your **name, profile picture and header
  photo** (a wide banner on your profile card).
- Settings → **Notifications**: what to be notified about, for every team
  and per team, with "Use my defaults".
- **Mute** in a team chat room or conversation header.
- Profile cards show the player's header photo.

## 0.11.0 — 2026-11-14

Website parity (`docs/product-spec.md` §8.1). Needs API 0.10.0.

**Added**
- **Team posts** from the hub's Feed, for the team's admins: a title,
  words, a place, links, up to four photos (picked, dragged in or
  pasted) and whether it shows on the public page. Edit and delete in
  place.
- **Team events**: members who manage events add, edit and delete them
  from Schedule (type, when, where, notes, a poll, public or not, and
  who sees it in a school or club community).
- **RSVPs, reactions and polls**: Going, Maybe or Can't go on every
  event, then react and vote while going.
- **Send in team chat**: Enter sends (Shift+Enter for a new line),
  attach photos, reply to a message, react, and delete your own (or
  any, for moderators). Rooms you can only read say so.

- **Messages** (`/messages`): the inbox, Message requests and Archived
  beside the open conversation (`?c=`), live. Start a conversation from
  a person search (it lands as a request when they don't follow you),
  make a group of up to 10, rename it, add people who follow you, leave
  or (its creator) remove people. Send with photos, reply, react, delete
  your own, accept or delete requests, archive, and delete a
  conversation for yourself. "Seen" shows when they've read your last
  message. `j`/`k` move through the list, `Esc` closes.
- **Create** a team, group or school/club community (`/teams/new`), and
  **join with a code** from Teams, or straight from an invite link
  (`/join/<code>`) when signed in.
- A hub **Settings** tab for members: edit details (name, level, city,
  and for groups the description and approval), make invite links or a
  45-second code, approve or decline people asking to join, change
  members' roles and remove them, hand the team to another member
  (owners), and leave. Custom roles are still edited in the app.
- Notification links open the conversation, chat room or event itself
  (`webRoute`), not just its tab.

**Changed**
- Signed-out visitors see only team and community pages (and the
  community feed and posts). Explore, Events, player profiles, Learn,
  Rankings, Schedule, Messages, Notifications, Settings and the Teams
  tab ask them to sign up or log in (`JoinPrompt`), then return there.
  These pages now load in the browser with the member's token, so none
  of their data is in the page sent to visitors; Home's visitor preview
  and the right column no longer show events.

**Fixed**
- The sign-in `?next=` link only returns to a page on this site: a path
  with a tab or new line (`/%09/other.site`) could send people elsewhere
  after logging in.
- Learn's guide is a client component (`components/LearnGuide.tsx`), so its
  words are no longer in the page HTML sent to visitors.

## 0.10.1 — 2026-11-14

**Changed**
- New logo and favicon: the app's "10" disc mark with an indigo disc on
  white instead of lime on green, matching the site's palette. `public/logo.png` and `public/favicon.png` are drawn by
  `apps/mobile/tool/brand/stall10_logo.py`.

**Deploys**
- Vercel builds only `main` (production) and `development` (the dev site,
  and only when `apps/web/` or `packages/` changed). Other branches no
  longer get preview deployments. See `vercel.json` and
  `scripts/vercel-ignore.sh`.

## 0.10.0 — 2026-11-14

**Changed**
- New look: an indigo palette (light) and "Midnight" (dark), with an amber
  call-to-action colour, squarer buttons and softer cards.
- The frame has a top bar on every page: the Stall 10 wordmark, a search
  box (players, teams and events; it opens Explore) and notifications and
  your account. The sidebar gains Learn, a **Create a post** button
  (**Join Stall 10** for visitors), your teams, and an About card.
- Home for members is "Your daily huddle.": the composer, then
  **Following** and **Community** feed tabs, with a right column for
  finding pickup, what's coming up on your teams and Learn. Your profile
  card and stats stay on your profile page.
- Home for visitors, and the right column on other pages, use the same
  layout: the community preview with pickup, upcoming events and sign-up
  cards beside it.
- Upcoming events show as date badges in a list; empty states and card
  spacing are consistent across pages.
- The top bar's search sits centred between the wordmark and your account,
  with even gaps at every width.
- Sign-up is two steps, as in the app: **Account details** (first and last
  name, a username suggested from your name that you can change, with a
  live "available" check, birthday, email and password), then **About
  you** (your personal details). With email, under 13 is refused before an
  account is made. Signing up with Google or Apple (as in the app) asks
  your username, then About you, whose birthday removes an account under
  13.
- Log in and sign up have a new look to match the rest of the site;
  "Forgot your password?" sits beside the password field.
- Form fields are the same height across sign-up and settings, and button
  labels are bold everywhere.

**Added**
- A light/dark switch (sun/moon) in the top bar, for visitors and members.
  The choice is kept in that browser; until someone picks, the site follows
  the system setting.
- Events has a week strip like the app's Schedule: seven days from today,
  dots for each day's team events (indigo) and tournaments (amber), and
  previous/next week. Pick a day to see just its events.
- Team hubs on desktops show Playbook, Videos, Stats and Tournaments as
  tabs of their own; narrower screens keep them under More.
- "Your spaces" in the sidebar labels each one (Team, Community or
  School/club) with its member count (128, 1.2k), and leaves out teams a
  community of yours lists, as the Teams page does.

## 0.9.3 — 2026-11-14

**Fixed**
- Ask to follow a private player: the button says **Requested** as soon as
  the API answers, and **Ask to follow** again once a request is taken
  back, instead of waiting for the live listener, which sometimes took
  15 s or more right after the profile turned private.

## 0.9.2 — 2026-11-14

**Fixed**
- `WEB_SERVER_KEY` is trimmed when sent to the API and when checking the
  API's refresh calls (`/api/revalidate`), so stray whitespace in either
  copy can't make them differ.

## 0.9.1 — 2026-11-13

Fixes from the two-person live test, for a more real-time feel. Needs API
0.9.0 and the `notifications` functions from the same change.

**Fixed**
- **Private profiles for approved followers**: a player page showed "This
  profile is private" even to people the player had accepted. Members now
  see each player's page as the API builds it for them
  (`/v1/players/:uid`, `components/PlayerPage.tsx`), so an accepted
  follower sees the bio, stats and posts the moment the request is
  accepted.
- **Stale pages**: player and post pages were cached for a minute, so a
  profile turned private or a post edited or deleted still showed. For
  members, they're now refetched whenever the profile, the player's
  posts, their own follow, or the post changes (Firestore listeners as
  change signals, `useChangeSignal` in `lib/live.ts`); likes and reposts
  by others update the counts too, and a deleted post says "This post was
  deleted." For visitors, the API expires the cached copy at once through
  the new `POST /api/revalidate` (shared `WEB_SERVER_KEY`; cache tags in
  `lib/api.ts`). A private author's post page now asks visitors to log in
  instead of showing "not found", and members who were approved see it.
- **Notification links**: the website opened the app's route, so some
  links were 404s (a follow request opened `/settings/follow-requests`).
  Each now opens the website's page for it (`webRoute` in
  `@stall10/shared`, tested against every route the functions send);
  things only the app has open "Get the app".
- **Notification counts** (the `notifications` functions): repeats by the
  same person no longer count up, so asking to follow again, or liking,
  unliking and liking, stays "Jordan wants to follow you" / "Jordan liked
  your post". Undoing takes it back out: an unlike, a request taken back,
  declined or accepted, a deleted comment, an undone repost or an
  unfollow re-words the notification or removes it.
- The career table and recent games on a player page follow the player's
  "Show on my profile" switches, like the stat tiles.

## 0.9.0 — 2026-11-13

Core features to match the app. Needs API 0.8.0.

**Added**
- **Settings → Account**: delete your account and its data. Confirms it's
  you (password, Google or Apple), then runs `account-deleteAccount`.
- **Share** on every post: the device's share sheet, or copies the link.
- **Settings → Privacy → Who can message you** (`/v1/me/message-policy`).
- **Continue with Apple** on sign-in and sign-up. Needs Apple set up in the
  Firebase console (Services ID, return URL) and the site's domain in
  Authentication's authorized domains.
- Sign in with a **username** as well as an email (`account-signInEmail`).
- **Rankings** (`/rankings`, linked from Explore): teams by division and
  player ratings, read live like the app's Rankings screen. Members only.
- **Workout posts**: the composer's workout button adds an activity,
  minutes, distance (km or mi), effort and exercises. GPS recordings stay
  in the app. Workouts show their activity's name.
- **Your schedule** (`/schedule`, from Events), like Outlook or Apple
  Calendar: every calendar you're on in its color, shown or hidden on
  this browser; invites to accept or decline; add, edit and delete events
  on any calendar you can edit, picking which one. Viewers see title,
  time and place, never notes. **Add to calendar** on each event
  downloads an .ics file.
- **Settings → Calendars**: make calendars (name and color), invite people
  as Can view or Can edit (they see nothing until they accept), change
  roles, cancel invites, remove people, leave others' calendars, and a
  private subscription link for Apple Calendar, Outlook and Google
  Calendar (reset or turn off).
- **Add to calendar** on team and group events.

**Changed**
- Clicking **Home** while on Home scrolls to the top and reloads the feed.

**Fixed**
- Editing a post showed the old words until a reload; the card now
  shows the edit at once.
- Username sign-in errors no longer end in the HTTP status (" [401]").

## 0.8.0 — 2026-11-13

Personal details at sign-up. Needs API 0.7.0.

**Added**
- Sign-up asks the date of birth first; under 13 can't make an account.
- New accounts finish signing up with their legal name, birthday, phone,
  gender, mailing address and, under 18, a parent or guardian, before
  using the site (`PersonalGate`). The legal pages and help stay open.
  If the API can't say, nobody is held up.
- Older accounts see a **Complete your details** card they can dismiss.
- **Settings → Personal details** to see and change them.
- A birthday under 13 when finishing sign-up (Google sign-ups aren't
  asked first) removes the new account without sending the details
  (`account-deleteAccount`, or the login alone if that can't be reached).

**Changed**
- The sign-up form's name field is now **Name on your profile**, said to
  be public; the legal name is asked separately and stays private.

## 0.7.0 — 2026-11-13

Communities and their teams. Needs API 0.6.0.

**Added**
- A community's page has a **Teams** tab listing its teams. Its member
  managers invite people to each one from there.
- A team's member managers invite people by name from **Roster**.

**Changed**
- **Teams** groups like the app: your teams first, then each community
  with its teams under it, folded when it has more than three. A team
  one of your communities lists sits only under the community.
  Read live from Firestore instead of `/v1/me/home`.

## 0.6.0 — 2026-11-12

Website parity, slice W2 (`docs/product-spec.md` §8.1): team pages as a
hub. Needs API 0.5.0.

**Added**
- Team and group pages are a hub with tabs in the URL: Feed, Schedule,
  Roster (Members for a group), and for members Chat and More.
- **Feed:** members see every post live, marked "Members only" where it
  isn't public; everyone else sees the public posts. "Coming up" beside it.
- **Schedule:** events down the left, the open one beside them
  (`?event=`): when, where (a map link), notes, and for members who's
  going, maybe or out, reactions and poll results. Members also get past
  events.
- **Roster:** anyone signed in sees the roster as a table (number, name,
  position) and the members with their roles, each linking to their
  profile, with a filter. Visitors are asked to log in.
- **Chat** (members): rooms by folder beside the open room (`?room=`),
  live, with replies, photos and reactions. Read only for now.
- **More** (members): the playbook drawn on a field, videos (YouTube plays
  in place), tracked games with the record, and hosted tournaments. A
  group's More is its tournaments.
- Join an open group, or ask to join one that approves members, from its
  page; members see their role there.

**Not yet:** posting to the team, RSVPs, votes and reactions, and sending
chat messages happen in the app until their API endpoints exist.

## 0.5.0 — 2026-11-12

Website parity, slice W1 (`docs/product-spec.md` §8.1): posting,
comments, follows, notifications and settings. Needs API 0.4.0.

**Added**
- **Write posts** from Home: words, up to 4 photos (choose, drag in or
  paste; they upload while you type, through `/v1/uploads`) and up to 5
  links. Ctrl+Enter posts.
- **Edit and delete** your posts from the ⋯ menu, in place.
- **Comments** under every post, live: comment, reply (one level deep),
  like, edit and delete your own; the post's author can delete any.
  Enter sends.
- **Follow** players, teams and groups from their pages, with a bell for
  post notifications; private profiles get "Ask to follow" and
  "Requested". (Approved followers still see a private profile's page as
  private here; the app shows it.)
- **Notifications** (`/notifications`), live, with filters, an unread
  badge in the sidebar, mark-as-read as you look, follow back, and clear.
- **Settings** (`/settings`): profile details, privacy and what your
  profile shows, people you follow (a table with notification switches),
  and follow requests.
- Keyboard: `n` writes a post, `/` searches, `g` then `h`/`e`/`v`/`t`/`m`/`n`
  goes to Home, Explore, Events, Teams, Messages or Notifications.

**Changed**
- Member pages read Firestore in the browser (live), as the app does;
  every write goes through the API. `NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST`
  points them at the emulator.

**Fixed**
- This changelog's 0.4.0 heading had a stray Windows-1252 byte.

## 0.4.0 — 2026-11-12

**Changed**
- New layout with the app's five tabs: Home, Explore, Events, Teams and
  Messages, in a left sidebar (icons only on tablets) and along the bottom
  on phones. Members get a Profile link; Learn, About and Help sit under
  the tabs; the account menu is at the bottom of the sidebar.
- Wide screens show what's coming up, and a sign-up card for visitors, in
  a right column.

**Added**
- Teams (`/teams`): your teams and groups; visitors get a sign-up prompt.
- Messages (`/messages`): points to the app until messages come to the web.

## 0.3.1 — 2026-11-12

**Fixed**
- The build compiles `@stall10/shared` first, so it works on a fresh
  checkout such as Vercel's (it failed with "Can't resolve
  '@stall10/shared'").

## 0.3.0 — 2026-11-11

**Added**
- Members like and repost posts (with an optional note) on every feed,
  profile and post page; a repost's likes and reposts go to its original,
  as in the app. Replies stay in the app ("Reply in the app").
- Reposts show the original post under the reposter's note.
- Members page through the community feed ("Older posts").

**Changed**
- Navigation follows who's signed in: members get Home, Community,
  Explore, Events and Learn, and an account menu (dashboard, public
  profile, log out); visitors get Community, Explore, Events, Learn and
  About, with Log in and Sign up.
- Sign-up prompts show only to visitors.

## 0.2.0 — 2026-11-11

**Added**
- Home page for everyone at `/`. Visitors see a preview (three recent
  posts, upcoming events, locked cards for teams, schedule and stats) with
  sign-up prompts; members see their profile dashboard: profile card,
  season stats, their teams, upcoming events with their RSVP, and their
  feed (`GET /v1/me/home`).
- Pick-a-username step for accounts made on the web.
- `/learn`: the rules of ultimate for beginners.
- Profiles use the dashboard layout.
- Version in the footer.

**Changed**
- `/home` and `/profile` go to `/`; signing in lands on `/`.
- The community feed and profiles show the newest page only; signing up
  shows the rest.
- Phones show the site links as a scrollable row under the header (they
  were hidden).
- A photo that won't load shows "Photo unavailable" instead of a broken
  image.

## 0.1.0 — 2026-11-11

First version: the public site ported from the Flutter web build and
`firebase/hosting` (community, posts, profiles, teams, events, search,
About/Help/legal pages, invite-link fallbacks, sign-in and sign-up).
