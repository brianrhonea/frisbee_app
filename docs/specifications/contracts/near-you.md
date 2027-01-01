# Near you (Discover)

Owner request, 2027-01-01: suggest communities, teams and athletes around a place: the device's location, a city or a
ZIP code. Design: swipe rows ("A"), mockups at https://claude.ai/artifact/ChckvV6aQsDSFDMdLUrQsg. Types:
`packages/shared/src/nearby.ts`. All endpoints need sign-in, answer `cache-control: private, no-store`, and use `meReadLimits`-style rate limits.

## 1. Data
- Places: GeoNames (CC BY 4.0, credit "Place data from GeoNames" linking https://www.geonames.org). Cities worldwide
  plus US postal codes, built by a script into one compact file shipped with the API. No request goes to another company.
- No new field on teams, listings or profiles. Positions come from the text already there (team `city`, profile
  `hometown`), resolved on the server: "Denver, CO", "Denver, Colorado", "Denver CO", "Denver, CO, USA", "80205", "Toronto, Canada".
  Without a state, a name resolves only if it is unique or its largest city has at least 5 times the people of the next.
  Anything unclear is left out, never guessed. A public community whose city doesn't resolve uses its public `location`'s nearest city.
- One new field, `users/{uid}.suggestNearby: true`, written only by the API; absent or anything else = off. It is
  owner-only under the existing rules and client writes to it are already refused (add a rules test; no rules change).
  It is in the member's data export and goes with account deletion.

## 2. Who is suggested (fail closed)
- Teams and communities: listing and team doc both exist and agree; not youth, not a drafted league team (`league_`), not
  a hidden official organization, not `publicPage: false`, not being deleted; not ones the caller is in or follows; the
  owner not blocked either way. Groups that approve who joins (`requiresApproval`) ARE included, with exactly what
  search already shows (name, kind, city, description, never `location`).
- Communities = kind `community` and `organization`; teams = kind `team`.
- Athletes: `suggestNearby === true` read fresh for the candidates returned (turning it off takes effect on the next
  request), profile exists and is public, confirmed adult (`AdultVisibility.notConfirmed`), not suspended or muted, not blocked either way, not the
  caller, not already followed or requested. Only uid, name, username, photo and the resolved city label. No distance.
- The caller needn't be suggested themselves to see others.

## 3. Privacy
- A device position leaves the device only in the body of `POST /v1/places/nearest`, rounded to 2 decimals by the client.
  Never logged (success, validation error or crash), stored, cached by position or returned.
- The chosen place and distance are kept on the device only, per account, and cleared at sign-out. They are sent with each `nearby` request and not stored.

## 4. Behaviour on both platforms (same wording)
- "Near you" sits right under Discover's search card (search box and chips), shown only with the All chip and no search text.
- Modes: **current location** (default when allowed; the city is worked out again when Discover opens, at most once every
  10 minutes) and **a chosen city** (stays until changed).
- App: asks for location permission once, on the first run after sign-in and onboarding, when Home first shows (not on
  top of another prompt or dialog). Denied or off: falls back to the profile's Location if it resolves, else the
  first-visit card; never asks by itself again. Website: the browser is asked the first time a signed-in member opens Discover; same fallback.
- Location bar: pin, city, "Within 25 miles", "Change". "Change" opens "Choose a location": "City or ZIP code" field
  (searches after 300 ms, results directly under it), "Use my current location", "How far" 10/25/50/100 mi, "Show what's nearby",
  "We only keep the city. Your exact location is never saved or shown to anyone.", and the GeoNames credit. On a computer the website shows the field, distances and button in the section itself.
  Permission refused when tapped: "Location is off for Hylite. Turn it on in Settings, or type a city." (app: a Settings button; website: "…in your browser…").
- Rows, each hidden when empty: "Communities to join" (Join, or "Ask to join" when it approves), "Teams to follow"
  (Follow), "Athletes to follow" (Follow). "See all" when there are more than fit: a list of the same cards. A card
  opens its page. Joining uses the existing join and request flows (club age rule, blocks, errors). After joining or following, the button becomes "Joined", "Requested" or "Following"
  and the card stays until the next load.
- Place line: "Denver, CO", with " · 24 mi" only when `miles` isn't null.
- First visit without a place: "Find ultimate near you" / "Pick a place to see communities, teams and athletes around it."
- Nothing found: "Nothing within 25 miles yet" / "Look a little farther, or start something for players in {city}.",
  "Search within 100 miles" (hidden at 100), "Start a pickup community", then "Farther away" if `farther` has any. Athletes alone still show their row.
- Loading, error with Retry, offline. If the endpoint is missing (404, an older server) the whole section is hidden.
- Visitors to the website don't see the section.
- Setting, under Privacy on both: "Suggest me to players nearby" (off at first): "Other players near your city can find
  and follow you in Discover. They see your name, photo and city, never your exact location or how far away you are."
  When on: "Shown in {profile Location}", or "Add a Location to your profile to be suggested.", or "Your profile is private, so you won't be suggested."

## 5. Settled during the build (2027-01-01)
- An unknown `place` answers 400 with code `unknown_place`, never 404. Clients forget the saved place and fall back as if none was chosen.
- The profile's Location becomes a place through `GET /v1/places?q={Location}`: clients take the answer only when there is exactly one, else show the first-visit card.
- `requested: true` on a listing the member already asked to join: the button shows "Requested".
- The 5x rule compares with the next city more than 50 miles away, so "Kansas City" resolves. Springfield and the like still don't.
- Search answers never repeat a label; the larger place is kept. `farther` stops at 500 miles.

## 6. After the security review (2027-01-01; replaces the GETs above)
- `POST /v1/places/search` `{q}` replaces `GET /v1/places?q=`; `POST /v1/me/nearby` `{place, miles}` replaces the GET. Same
  answers and errors. Places and positions are only ever in request bodies, so no platform log holds them.
- `POST /v1/me/nearby` needs a complete account whatever the account gate's mode. Search and nearest stay open to any signed-in account.
- Limits per member: nearby 20 a minute and 300 a day, search 60 a minute. The name part of a search needs 2 letters or digits.
- Teams and communities whose owner is suspended are left out.
- Every answer, refusals included, is `private, no-store`.
