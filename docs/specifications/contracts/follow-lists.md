# Followers and following lists

Owner-approved 2026-12-31 ("let's work on this feature with those mockups and let's get it built today"), with both recommended choices: "Followed by" also shows on private profiles, and private people appear in other people's lists with a lock. Design: https://claude.ai/artifact/ApezLtjDYzou9kNgsAgh2J (ten screens).

## Who sees what

| Viewer | Counts | "Followed by" | Lists |
|---|---|---|---|
| Public profile, any member with a complete account | shown | shown, opens Followers | open |
| Private, not an approved follower (including a pending request) | shown with Posts, plain text | shown, plain text | refused by the server |
| Private, approved follower | shown | shown, opens Followers | open |
| The player themselves | shown | not shown | open |
| A block either way | as the profile page today (it hides posts, not the page) | none (404) | 404 |
| Signed out | unchanged: no lists, no "Followed by" | | |

The server decides; a client hiding a link is not the check. Firestore rules don't change: `users/{uid}/follows` stays readable by its owner only.

## API (0.69.0)

All three need a signed-in caller with a complete account (verified email, confirmed adult, current Terms: `403 account_incomplete`, only logged where the account gate is in report mode), answer `cache-control: private, no-store`, and are limited per member per instance: lists 60 a minute, searches 20 a minute, `followed-by` 120 a minute.

### `GET /v1/players/:uid/followers` and `GET /v1/players/:uid/following`
Query: `after` (the cursor from `next`), `q` (search, 2-50 characters after trimming). Answers `FollowListPage`:

- `mutual`: first page only (empty on later pages). The listed people the viewer also follows, by name. On the viewer's own Followers: people who follow each other. On the viewer's own Following: empty, since every row would be one.
- `mutualCount`: how many are in `mutual`.
- `people`: everyone else, 50 a page. Never repeats a `mutual` person.
- `next`: cursor, or null at the end. **It is always the uid of the last person shown**, never of someone left out, so it can't reveal that a blocked or hidden person is in the list. The server reads on (up to 500 follows a call) until the page is full. A page with nobody to show has `next: null`. When the reading limit is hit, `next` can lead to an empty last page: that is the end, not an error.
- `following` lists people only (`type == "user"`); teams and tournaments followed are not shown to others.

`FollowPerson`: `uid`, `name`, `username` or null, `photoUrl` or null, `private`, `relation`: `self`, `following`, `requested` or `none` (the viewer's relation to them).

Errors: `404 not_found` "No such player." when there is no profile, the account is hidden by the adult-only gate (enforce mode; not from itself), or a block exists either way; `403 permission_denied` "This profile is private." when private and the viewer is neither the player nor an accepted follower (never with counts or names); `400 invalid_argument` for a bad cursor or search.

### `GET /v1/players/:uid/followed-by`
`FollowedBy`: `people` (up to 3 `FollowPerson`), `count` (all of them, including those 3) and `posts` (a private profile's number of posts, counted up to 50 and shown as "50+" from there; null on a public profile, whose posts the viewer can count). Clients show `posts` only while the profile is locked, and leave the number out when it's missing. People the viewer follows who follow this player. Also answered for a private profile the viewer can't open. 404 as above; the viewer's own uid answers `{ people: [], count: 0, posts: null }`.

### Rules for every answer
- Left out, and never counted: anyone in a block with the viewer either way, accounts with no profile, and accounts not confirmed as adults (`AdultVisibility.notConfirmed`, which fails closed in report mode too: these are people the member didn't ask for by name, as in suggested posts).
- Names, usernames and photos come from the live profile (photo through `trustedProfilePhoto`), not from the copy on the follow. No other profile field is returned.
- The headline numbers stay `followCounts`, so they can be a little higher than the rows.

### How it reads
- Access goes through the same check as `GET /v1/players/:uid` (`MeService`'s `visibility`/`sees`), shared rather than copied, plus the block check, so a list can't be open where the page isn't.
- Mutuals start from the viewer's own follows (`type == "user"`, at most `followReadLimit`, 300, in id order; anyone past that shows under Everyone else with relation `following`) and check each one with a batched `getAll`: `users/{v}/follows/user_{uid}` for followers, `users/{uid}/follows/user_{v}` for following. Cost depends on the viewer, not on how popular the player is.
- Followers page: collection group `follows` where `key == user_{uid}`, document-id order. The collection-group index on `follows.key` already exists; no index or rules change.
- Following page: `users/{uid}/follows` where `type == "user"`, document-id order.
- `relation` is read fresh for the rows returned.
- `followed-by` may reuse the viewer's follow ids and the matching uids for a minute; the lists reuse nothing.
- Search answers at most 50 people (type more to narrow it) from at most 500 follows, includes people the viewer follows, and matches name or username (contains, case and accents ignored), in one page in `people` (`after` is ignored) with `mutual: []` and `next: null`.
- The privacy and block checks run on every call and are never served from a cached answer. Block answers may be a minute old, as elsewhere (`BlockLookup`).

## Clients (app and website, same behaviour)
- Profile: Followers and Following are links when the viewer may open the lists, plain text otherwise. A "Followed by" line under the name: up to 3 photos, up to 2 usernames (name when there's no username) and "and N others you follow". Hidden when empty, on your own profile, and on any error.
- List page: title is the player's name and @username; tabs "N Followers" and "N Following"; search (sent 400 ms after typing stops, from 2 characters); section "People you follow" (followers) or "You both follow" (following) with its count, then "Everyone else". Only one group: no headings. Loading, empty, error with retry, offline, no-match and private states.
- Row: photo, name, lock when private, @username, and Follow, Following or Requested; none on yourself. Tapping the row opens the profile. Follow on a private person becomes Requested. A failed action puts the button back and says so.
- Your own Followers: "You follow each other" and "You don't follow them yet". Every follower can be removed: Remove on the ones you follow, a row menu on the others, always with a confirmation. Your own Following keeps today's list (teams, tournaments, bells).
- Website: a dialog over the profile on wide screens, a full page on phone widths, both at addressable URLs so back works.
- Copy says "People you follow". Not "mutual" or "friends".
