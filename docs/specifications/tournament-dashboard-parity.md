# Tournament dashboards: app and web parity decisions (2026-12-03)

The orchestrator made these decisions overnight, working from QA's parity table, the mock-ups and the tournament dashboard plan (removed 2026-12-27; in git history). The product owner reviews them in the morning. Both platforms implement each point the same way. Layout may differ, because each platform keeps its own design. Labels, order, conditions and behaviour must match.

## Fixes everywhere
1. **Message organizers.**
   - The team strip offers "Message organizers". It opens the team's private thread with the organizers: `team_{teamId}` on web, the team thread on the app.
   - The strip also offers "Captains chat", but only when the viewer is in the captains channel.
   - Both platforms show both links when both apply.
   - Visitors get neither.
2. **Respond.**
   - The invite that the header answers shows no second Respond button.
   - Other invites show a strip with the status "Invited" and "Reply by …", with a Respond link. An expired invite shows "Invite expired" and has no Respond link.
   - On the app, invited entries no longer render `_MyEntryCard`.
3. **Live views scope.** The viewer's live dashboard and the host's live Manage view show the **selected division**. The existing division picker shows when there is more than one division. The app changes to match. All divisions at once is a follow-up item.
4. **Score actions on the live strip.**
   - Captains get "Report score" or "Confirm score", depending on the game.
   - The button is disabled with "This game hasn't started yet." before the start.
   - It is disabled with "Waiting for the other captain to confirm." after their own report.
   - Non-captains see no score button.
5. **Locked score.** A host's Settle or Enter on a game that a later game depends on is disabled, with the reason "A later game has been played, so this score is locked."

## Viewer registration dashboard (phone order; web may put the aside second)
- **Order.** Team strips, About (with the "who can play" line and the league season), stat tiles, Divisions, Latest from the host, the team checklist, Key dates, Where, Director. The app drops the tags row.
- **Strip.** The eyebrow reads "Your team" in sentence case, with the team name below it. The subtitle reads "{Division} · roster {n}", or "{Division} · no roster yet". For invites it reads "{Division} · Reply by …".
- **Stat tiles.**
  - "First game", or "Start time to come" when it is not set.
  - "Format", with "Games to N" or "Games N min, timed".
  - "Registration closes", showing the date, or "Closed" after it has passed.
  - "Roster": "At least N players". Show this tile only for events that take teams.
- **Divisions.** Each division shows a fill bar, "Full · waitlist" and "N on the waitlist". Events for players show "Up to N teams, rosters of M+".
- **Checklist.** The title is "{Team}'s checklist". It has two items:
  - "Roster named": "N of min players", or "N players".
  - "Captains": the captains' names, or "Name your captains".

  There is one action: "Name your roster" or "Edit roster".
- **Key dates.**
  - "Registration closes", with the note "Rosters due".
  - "Schedule posted": "Posted", or "Not posted yet".
  - "First game · goes live".

  The next upcoming date is highlighted.
- **Latest from the host.** The newest 3 posts that are not score posts, each with a short excerpt, plus "All news". It has loading and error states.
- **Empty cards.** Where, Fields & info and Director hide when they have no data.

## Viewer live dashboard
- **Order.** Team strips, Live now, Scores & posts, Up next, Standings, Fields & info.
- **Live now card.** It shows a Live pill and "Field N · Division · Pool". Tapping it opens the game.
- **Standings.** The top 4 teams, plus the viewer's own team when it is below 4th. The title is the pool name. The viewer's team is highlighted. The card links to "Full standings".
- **Up next.** Four games. An untimed game shows "Time to come". The viewer's team is in bold.
- **Scores & posts.** Score rows open the game, on both platforms.
- **Empty texts.**
  - "No games live right now"
  - "No scores or posts yet. Final scores post here automatically."
  - "No more games to play."

## Host Manage: registration
- **Opening tab.** The host lands on Manage as soon as manager status is known. On web this fixes the race where the tab was chosen before the host doc loaded. A tab the user has already chosen is kept.
- **Status pill.** The stage label, plus " · closes {Mon, Jan 4}" in the registration stage.
- **Actions.** "Reopen registration" is a primary button. "Invite teams" appears only when the event takes teams and is in the draft, registration or seeding stage.
- **No duplicate status buttons.** Inside Manage, the embedded Run your event list shows no open, close or reopen buttons. Only the Manage action row has them.
- **Tiles.** Each tile shows a value with a sub-line:
  - "Accepted" with "of {capacity}"
  - "To review" with "Waiting on you" (attention style)
  - "Waitlist"
  - "Rosters ready" with "of {n}", shown only when the event takes teams
- **Needs you.** Hidden when there is nothing to review. It shows the first 3, plus "See N more".
- **Recent activity texts.**
  - "{team} applied to {Division}"
  - "{team} named their roster ({n} players)"
  - "{team} accepted your invite"

  When empty: "New applications and roster changes show here as they come in."
- **Share registration.** "Copy link", which changes to "Link copied".

## Host Manage: live
- **Needs you.** Hidden when empty.
- **Actions per live game row.** "Edit" opens the live-score dialog or sheet.
- **Round list.** The link is "Full schedule". When empty: "No games yet."
- **Next step card.** A title, the text "Available when pools are final.", and the button.
- **Today tiles.** Final, Live, To settle, Left today.
- **"Scores & posts" card.** Text: "Final scores post automatically." Below it, "Your last update: …", or "No updates yet.". Both platforms show this card.

## Score posts
- **Host team page.** Hides every post with `kind == "score"`, whether or not its score map parses.
- **Malformed score map.** Shows the plain body text.
- **Links.** Links to the game carry `?host=` when the tournament key matches. This applies to group-hosted events.

## Fees
Existing fee surfaces stay as they are, because the plan says existing paid flows are unchanged: the owed-fee or PayOnline card under a strip, and the fee shown in the reserve dialog. Web restores the fee text in the reserve form, to match the app. The new dashboard tiles still show no fee.

## Clock
The app's Home, Discover and event page re-evaluate live state every minute, just as the web's `useNow` does. So LIVE appears at the first game's time without needing a rebuild.
