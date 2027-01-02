# Hylite release notes

What's new in each version, for testers and players. Newest first. The
developer log with data, rules and function changes is
[CHANGELOG.md](CHANGELOG.md).

Versions stay at `0.0.x` until the first App Store release. TestFlight
builds come from the `development` branch and use the test (dev)
Firebase project; App Store builds come from `main` and use production.

---

## 0.0.127

- **Workout maps:** the app is ready for routes to be stored apart from posts, for privacy. Maps look as before; without a connection, a post whose route is stored apart shows without its map.
- **Adding exercises on a small phone:** with the keyboard up, the list no longer shrinks to a sliver, and what you just added stays in view.
- **Near you:** **Retry** without a connection keeps your results instead of loading for ever.

## 0.0.126

- **Near you:** Discover now suggests communities to join, teams and athletes to follow around your city, or any city or ZIP code you pick. The app asks for your location once; only the city is kept.
- **Suggest me to players nearby:** a new Privacy setting, off until you turn it on.
- **Workout map:** the map fills the screen while you record, with your route, mile or kilometre markers and a finish flag. Maps are sharper, with a dark version in dark mode.
- **Sharing a workout:** the type is a drop-down, and exercises are quicker to add: type a name or tap a suggestion, then **Add**, without scrolling.
- **Hide your start and finish:** everything within about 650 ft (200 m) of both is now left off the map, also where the route comes back past them. When too little is left, the post has no map. Before, a short route was posted in full.
- **Signing out while recording:** a recording you haven't shared is thrown away when you sign out, and you're asked first. The next account never sees it.
- **Editing a workout post:** the workout now shows as posted and can't be changed (before, changes looked saved but were dropped). Words, photos, links and the tournament tag can still be edited.

## 0.0.125

- **Teams tab:** bigger cards with the full name, city, member count and your role. A community's teams are inside its card: tap "3 teams" to see them.
- **Discover:** the Jump in options look like buttons.
- **Record a workout** is now in Home's + menu. While you're recording, it takes you back to it.

## 0.0.124

- **Profile photo:** a photo or name you changed on the website is no longer replaced by an older one when you open the app.
- **Signing out with no signal:** the phone stops that account's notifications as soon as it's back online.
- **Signing out while a post is sending:** you're asked first, and if you go ahead it isn't kept on the phone.

## 0.0.123

- **Signing out with something unsent:** you're asked first, "Sign out and delete unsent messages?". **Stay signed in** keeps them; **Sign out and delete** removes them from the phone.
- **Deleting your account** also removes anything still waiting to send.
- **Blocked chats:** reactions and replies are no longer offered where they'd be refused.
- **A message's long-press menu** scrolls when it doesn't fit (sideways, or very large text).
- **Notifications after signing out:** the phone stops getting that account's notifications, also when it was started offline. Before, they could keep coming.
- **Searching followers or following:** a search shows up to 50 people and tells you to type more when there may be others.

## 0.0.122

- **Followers and following:** tap the numbers on a player's profile to see who follows them and who they follow, with the people you follow first, search and Follow buttons. Private players' lists open once they accept you.
- **Followed by:** under a player's name, see the people you follow who follow them.
- **Your followers:** see who you follow back, and remove a follower.

## 0.0.121

- **Your profile:** opening your own profile from a post, comment or chat and going back no longer leaves a blank screen. Team links in chats, and people opened from a team or tournament, are fixed the same way.

## 0.0.120

- **Sending in chats:** your message appears as soon as you tap Send and the keyboard stays open. If it can't be sent, tap the red "!" to try again.
- **Ticks:** in a one-to-one chat every message has its time at the bottom of the bubble, and yours add one tick when sent, two when delivered and two blue ticks when read. You can turn read receipts off for a single chat from its menu.
- **Groups:** no ticks. Tap "Seen by" under your newest message to see who has read it. Group chats always show this.

## 0.0.119

- **Playbook:** on phones the pen colours have their own row under the tools, so all four are in reach. A play holds up to 100 arrows (a note says when it is full), and very long cuts are smoothed so they save everywhere. Play names stop at 100 characters and notes at 5,000. Drawing while a save is still going no longer marks the play as saved, and one damaged play no longer stops the playbook from loading.

## 0.0.118

- **App Store readiness:** the app now includes Apple's privacy manifest, which lists what data it collects. Nothing changes in how the app works.

## 0.0.117

- **Playbook:** plays and the whiteboard are now one tool. Open any play, or "Blank field", and draw on it with the pen in four colours, drop players, the disc and cones, and add steps to animate it. Drawings stay on the field while the play runs. Anyone on the team can sketch and play things back; only team admins can save. Saved whiteboards now appear in the playbook as plays.

## 0.0.116

- **Switching team chat rooms:** picking another room from the room panel now changes the room in place and the panel slides away to show it, instead of the old room flashing while a new page slid in.

## 0.0.115

- **Re-publishing a schedule:** when you regenerate a division's schedule, the confirmation now says if the division will switch to the new format for 6, 10 or 16 teams, in addition to warning that scores already entered are lost.

## 0.0.114

- **Tournament formats:** new tournaments with 6, 10 or 16 teams get the standard formats. 6 teams play one pool, then semifinals, a final, a 3rd place game and a 5th v 6th game. 10 teams play two pools of 5, then four crossover games; only the two pool winners wait, then the top eight play on and every team plays for a final place. 16 teams play four pools of 4, then crossovers for the quarterfinals and games for every place from 1st to 16th. 8 and 12 teams are the same as before, and tournaments already created don't change.

## 0.0.113

- **Team posts:** the text under a team post's big photo now lines up on the left, like the website.
- **Reading size:** post text is a bit larger (16) and easier to read.
- **Home feed errors:** when posts can't load you now see a clear message with a Try again button. If your phone is offline it says "You're offline. Check your connection and try again." The same message shows if the list of who reacted can't load while offline.
- **Reactions:** the reaction bar and the small reaction pill on comments have a clearer outline.
- **Large text:** the "Needs you" cards on Home no longer clip at very large text sizes.

## 0.0.112

- **Fees on Hylite's own events:** when Hylite hosts the event, paying online shows only the card processing fee (for example $1.80 on a $50 fee). There is no Hylite service fee.

## 0.0.111

- **Large text:** on Home at big text sizes, "Posting to" and the "Get started" steps now wrap instead of running off the edge of the screen.

## 0.0.110

- **Reactions:** press and hold Like, slide your finger to the reaction you want and let go. The one under your finger grows. Let go anywhere else after sliding and nothing changes; let go without sliding and the bar stays open so you can tap one. A quick tap still gives a 👍.
- **Comments on Home:** tap Comment (or "3 comments") on a post and the comments open in a sheet over your feed. Read, reply, react, edit or delete yours, and write a new comment without leaving Home. A comment you haven't sent is kept if you close the sheet. Tap anywhere else on the post to open it as before.

## 0.0.109

- **Repost:** the Repost button no longer appears on your own posts or on posts from private profiles, where it could not be used. If you already reposted a private post, you can still take it back.

## 0.0.108

- **Large text:** at big text sizes, post counts, team names and team cover lines now wrap instead of being cut off.
- **Easier to read:** "Tap to retry" on a photo that didn't load is clearer in dark mode.
- **Reactions:** on some team posts the reaction count shows but can't be opened to see who reacted, if you aren't allowed to.

## 0.0.107

- **One Home feed:** posts from people you follow, your teams and teams you follow are in one list, with a few popular posts marked "Suggested".
- **Reactions:** tap to 👍, or press and hold to choose ❤️ 🔥 👏 😂 😮, on posts, team posts and comments. Tap the reaction count to see who reacted (on youth and private teams, members only).
- **New post cards:** player posts float as rounded cards; team posts lead with a big photo and headline; members-only team posts show a lock chip. Photos open in a swipeable gallery.
- **Cover cards:** people and teams in Discover, search and your Teams list show their cover design.

## 0.0.106

- **Two apps, new names:** the app is now "Hylite", and test builds install separately as
  "Hylite Dev" with a DEV badge, so both can sit side by side on one phone.

## 0.0.105

- **Safer cover changes:** changing a cover design now sends only the design to the server, so it can't touch anything else on the team, group or club.
- **Saved data and sign-in:** data the app keeps for faster loading is now cleared for any other account the first time the app opens, not only when you switch accounts while it is open.

## 0.0.104

- **Cover designs:** pick a ready-made cover for your profile, or for a team, group or club you manage. Tap Change cover, then Choose a design, and pick from scenes, sport and colors. Remove cover goes back to the default design.
- **Every page has a cover:** profiles, teams, groups and clubs without a photo now show a design instead of a plain band.

## 0.0.103

- **Faster Discover:** public events and open tournament spots show right away from the last time you opened the app, then update by themselves.
- **Quicker first load:** the app wakes the server as it starts, and again when you come back after a while away.

## 0.0.102

- **Host an event, simpler:** pick what you are hosting from three big cards (Tournament, League, Hat tournament), then see one "Host as" row. Tap Change to pick a different team, school or club, community or Hylite staff host, then Continue. The app remembers your last choice.
- **Hylite events hide their host page:** an event run by the Hylite organization shows its name and the verified badge, but there is no page to open.
- **Hylite staff stay private:** the Hylite organization no longer shows on a staff member's public profile.
- **Hylite everywhere:** the app now calls itself Hylite in the guides, payment screens, calendar subscriptions and messages.

## 0.0.101

- **Swipe the Schedule:** swipe left or right on the week, the month or the list to move to the next or previous week or month. The arrows are still there.
- **Weeks start on Sunday:** the Schedule's week and month views now run Sunday to Saturday, and the week always shows the full week that holds the day you picked.
- **Tidier week row:** the seven days line up with the Week / Month / List buttons above them.
- **Coming up on Home:** shows your three nearest events by date, whether team, personal or on a shared calendar. A game far away no longer sits above things happening sooner.
- **Opening animation stays a little longer:** the logo and tagline hold for about a second more so you can read them, then fade out gently.

## 0.0.100

- **Light or Dark, nothing else:** the theme choice in Settings now has just Light and Dark. The "System" option is gone. The first time you open this version the app picks Light or Dark to match your phone and remembers it; after that it only changes when you change it.

## 0.0.99

- **A bigger profile photo and one stats card:** your profile photo is larger (120) and sits on the cover's edge. The three big Posts / Followers / Following tiles are now one compact card beside your name (it drops below the name on narrow screens or large text).
- **Edit your profile right on the page:** Edit profile no longer opens a pop-up. Name, bio and location become fields in place, with Cancel and Save at the top, "More details" for pronouns, school, playing since and throwing hand, and a warning before you leave with unsaved changes. Usernames still can't be changed.
- **Crop your cover photo:** pick a cover and a full-screen cropper opens (drag, pinch or use the slider; the shaded strip shows what the website trims). Covers are saved at a standard 3:1 shape.
- **Look at a profile photo full screen:** tap anyone's photo to view it large; pinch or double-tap to zoom, swipe down to close.

## 0.0.98

- **One Respond, clearer team strip:** an invite shows once (as a strip with "Reply by …"), your team strip has Captains chat and Message organizers, and captains see Report or Confirm score on a live game.
- **Overview and Manage polish:** a tidier registration overview (who can play, key details, waitlists, your team's checklist, the next key date), and the host's Manage tab gets clearer activity, a Scores & posts card and "Full schedule".
- **Live appears on time:** Discover and the event page switch to Live at the first game's time without reopening.
- **Notification taps keep a way back:** opening a calendar invite (or a film, follow requests) from a notification now lands inside the app, and Back returns to Schedule (or Home) with the tab bar, instead of a page with no way out.

## 0.0.97

- **Live events, a new first view:** once an event is live, its first tab ("Live") shows your team's next game, games being played now, final scores and host posts, what's up next, the standings and where to go.
- **Host: a Manage tab:** organizers get a Manage tab first. Before the event it shows your stage, quick actions, how many teams are in, the applications waiting on you (Accept, Waitlist or Decline), the divisions, recent activity and your checklist. Once games start it shows the round's progress, scores that need you, this round's games, seeding the bracket and today's counts.

## 0.0.96

- **Scores wait for the game:** a game takes no score (report, confirm or host-set) before it starts; the button is greyed with "This game hasn't started yet."
- **Final scores as posts:** each finished game posts its final score to the tournament's News and your Home feed. Tap one to open the game.
- **New event overview:** before an event goes live, its Overview shows your team's status (with Captains chat, Roster and Withdraw), key details, how full each division is, key dates, the latest from the host, where it is and the director.

## 0.0.95

- **One action on every event tab:** under the event info, the event page now shows the one thing you can do: Apply with a team, Reserve a spot, Sign up to play or Respond to invite. If none of your teams fits, it says so and why. The other apply and sign-up buttons lower on the page are gone.
- **Nothing is live before the first game:** an event shows its date until its first game starts. Home, Discover, lists and the event page show Live only from then on.

## 0.0.91

- **Sign in:** big rotating lines show what you can do in Hylite (your community, team, events and pickup games). Tap the bars to jump between them.

## 0.0.90

- **Sign in and Sign up:** a calmer, simpler look. A small Hylite logo replaces the big dark panel. Sign in asks for your email or username first, then your password; Google and Apple are small round buttons. First and Last name are stacked on Sign up. Everything works as before.

## 0.0.89

- **No duplicates:** a double tap, a slow or lost connection or a second tap just after saving no longer makes a second tournament, meeting, message, video, comment, chat room, team or calendar. Saving again after an error updates what was already made.

## 0.0.88

- **Hylite:** the app has a new name, logo and icon. A short intro plays when the app starts (tap to skip). Sign in and Sign up have a new look; the forms work as before.

## 0.0.87

- **Chats:** team chats open over the Chats tab and slide back step by step.
- **Profile:** new look, Posts and Media, a "…" menu, and your team history with past teams and season stats.
- **Discover:** Athletes and Events filters.
- **Reliability:** no more false "You're offline"; smoother pull-to-refresh on Home.
- **Payments:** Apple Pay and Google Pay; bank payments are no longer offered.

## 0.0.86

- **Teams:** Message on a team page lists the owner, coaches and captains. Admins who manage the roster can add members.
- **Schedule:** Month view highlights the next day with events.
- **Reliability:** safer handling of recorded-run routes.

## 0.0.85

- **Schedule:** Month view shows the whole month as a list again; tap a day to jump to it.
- **Teams:** a Roles view and an Add member button on the roster; admins can link a player to a member when adding them. Join right from search results.
- **Profile:** you no longer link yourself to a roster spot; a team admin does it when adding you. You can still unlink yourself.
- **Events:** a warning if a new event overlaps something already on your schedule.
- **Message on a team page** reaches the team's owner, coaches or captains.
- **Reliability:** calendar events and recorded runs can't be duplicated by a retry; runs now save through the server.

## 0.0.84

- **Fixes:** photos on a recorded run post are kept again; retrying a new event, roster spot or group chat after a bad connection no longer makes a duplicate.

## 0.0.83

- **Settings:** a lighter, simpler look.

## 0.0.82

- **Internal:** no visible change.

## 0.0.81

- **Home:** the + button no longer covers the last item.

## 0.0.80

- **Teams:** each team row is one tidy line plus your role.

## 0.0.79

- **Navigation:** the breadcrumb at the top of wide screens reads correctly.

## 0.0.78

- **Chats:** the filter row shows when there are more filters.

## 0.0.77

- **Events:** a simpler event header.

## 0.0.76

- **Under the hood:** posting, commenting, following, chatting, events, roster and team posts now go through Stall 10's server. Things you send while offline still send when you're back online. Please test sending a message, a post and a comment with and without a photo, in airplane mode and back.

## 0.0.75

- **Sign in:** the same sign-in and sign-up with the new buttons.

## 0.0.74

- **Settings:** the same settings with consistent type.

## 0.0.73

- **Notifications:** quick All and Unread filters and a cleaner list.

## 0.0.72

- **Teams:** a cleaner list of your teams with your role on each.

## 0.0.71

- **Roster:** tidier member and role lists.

## 0.0.70

- **Teams:** a cleaner team page with a cover, event cards and a face stack of members.

## 0.0.69

- **Events:** a cleaner event page with a cover, who is going and your answer.

## 0.0.68

- **Chats:** quick filters for team chats and direct messages, with counts, and cleaner rows.

## 0.0.67

- **Schedule:** a new List view next to Week and Month, and the events are easier to read.

## 0.0.66

- **Home, simpler:** a greeting, three quick numbers, your next events with whether you have replied, and a + button to post, add an event or find a team.

## 0.0.65

- **Easier to use and read:** form fields have a clearer outline, the side bar fits on a phone turned sideways, small text is a little bigger, and pages move at one steady speed (and not at all with Reduce Motion).

## 0.0.64

- **Smoother, consistent motion:** pages, sheets and dialogs now open and close at the same speed everywhere, and don't animate if you have Reduce Motion on.

## 0.0.63

- **Tidier building blocks** under the hood (headers, rows, event cards, empty and error screens, dialogs) so every screen matches. Confirm dialogs for deleting now use the red destructive button.

## 0.0.62

- **Wider windows:** the side navigation now switches at the same widths as the website (600 and 900 px).

## 0.0.61

- **Crash reports:** if the app crashes, a report is sent to the team so we can fix it. Nothing about you is added beyond the crash details.

## 0.0.60

- **New tab order:** Home, Discover, Teams, Schedule, Chats. Your picture is now at the top right and opens your profile and settings.

## 0.0.59

- **Tidier rows on small phones:** the Schedule title is no longer cut off
  (Today and New event are icons on phones), and names in join requests and organization
  teams stay on one line.

## 0.0.58

- **Joining meetings, voice rooms and league drafts** now guides you to the
  missing step (verify email, birth date, Terms) instead of just failing.

## 0.0.55

- **Notification bubbles show what happened:** a heart for a like,
  arrows for a repost, a speech bubble for a message, and so on.
- **Tapping a bubble opens it the same way as a phone notification,**
  with Back to where you were.
- **No bubble for the chat you're reading.** Messages and @mentions in
  the chat on screen just appear there.
- **New colours:** a red disc with a green trail on the app icon, and a
  red disc on the sign-in screen.

## 0.0.54

- **"Go to the event" no longer strands you.** After responding or
  paying, the event page opens with Back and the tabs still there.
- **Pay from the Done screen.** Once your team is in, the Pay button
  opens the payment straight away.
- **Paying confirms your spot.** Set your roster to the division's
  minimum, then pay: your team is in. The Pay button says what's
  missing until then.
- **Host with your own team.** The form starts with your team's division
  and level, and "Enter <team> in this event" (on by default) puts your
  team in, with no fee.
- **Spots left per division** on tournament cards.
- **Your team shows on the Teams tab** while it waits on the host, with
  its status, roster and fee.
- **The Captains' channel is for captains:** organizers and the captains
  picked with each roster. Other team admins message the organizers
  about their team.

## 0.0.53

- **When a fee can't be paid online, you're told why**, for example the
  host hasn't set up payouts, or you're an organizer of the event (mark
  your own fee paid instead).

## 0.0.52

- **Setting up payments asks you to confirm it's you.** If you signed in
  a while ago, enter your password (or continue with Google or Apple)
  and Stripe's form opens, instead of an "auth failed" message.
- **"Set up payouts"** explains that Stall 10 pays you through Stripe, its
  payment processor: you're not opening a Stripe account, and Stall 10
  never sees your bank or ID details.

## 0.0.51

- **Stall 10 now takes fee payments and pays hosts.** Teams and players
  pay Stall 10, and the host gets the whole fee once the event is over.
  Hosts add their bank details in Stall 10 and don't need a Stripe
  account; if you set up payments before, set them up again.
- **Refunds in the app.** Organizers can refund a fee paid online from
  the event's Teams tab or the hat signups. The fee comes back; the
  service and processing fees don't.
- **See what you've been paid.** The payments card shows what's held,
  sent and refunded, with your bank account and payouts.

## 0.0.50

**Tournaments**
- Answer a tournament invite with one **Respond** button: accept or
  decline first, then pick who's playing (or later), then pay the fee
  (or later). You get **Request confirmed!** with what's still to do.
- Your team page lists entries that still need a roster or the fee,
  with **Finish entry**.
- Organizers set one deadline for rosters and fees, see which teams
  are missing either, confirm each division's seeds, and publish every
  schedule at once.
- Events can name a tournament director: a Stall 10 member you can
  message, or anyone with an email and phone.
- After signing up for a paid hat tournament you can pay right away or
  later.

**Payments**
- Setting up payments happens inside the app, and every organizer can
  see whether payments are on.

---

## 0.0.49

**Tournaments**
- Organizers choose when invited teams must answer by (2 weeks before
  the event by default). After that the invite expires: the team can't
  accept it any more, and the organizers can **Invite again**.
- Team admins see their team's tournament invites at the top of the
  team page, with **Accept** and **Decline**.
- Organizers who also run a team that plays see their own team's entry
  and fee on the event page (the website hid them).

**Payments**
- **Pay online** opens a secure Stripe checkout right in the app (and
  inside the page on the website) instead of sending you to a browser.
- Organizers now get their whole fee. Paying online adds Stall 10's 3%
  and Stripe's card fee on top (a $400 bid fee is $424.61 by card). The
  "Teams cover the processing fee" switch is gone.

---

## 0.0.47

**Teams and communities**
- Pickup communities and schools/clubs no longer have a division or
  level. A team made inside a school or club picks its own level.
- Split a team fee: if you paid the whole team fee, set each teammate's
  share and how to pay you (Venmo, cash…) on the team's page, then mark
  people paid as they do. Payment happens outside Stall 10.

**Leagues**
- Choose who can sign up: **Teams apply**, **Players sign up**, or
  **Teams and players**. Players who sign up alone are drafted onto
  teams.

**Chats**
- Press and hold a room in a team's chat to mute or unmute it.
- In Chats, tap **Team chats** or **Direct messages** to fold that list
  away. It stays folded until you close the app.
- Mention people with **@**: type @ and pick a teammate, a role or
  @everyone (owners, coaches, captains and chat managers can use roles
  and @everyone). Mentioned people get a notification even if they
  muted the room, and Chats shows "… mentioned you" until they read it.

**Help and rules**
- Settings has a **Help** section with answers to common questions and a
  way to contact support.
- **Rules of ultimate**: a guide to how the game is played, with links to
  the official USA Ultimate and WFDF rules.

---

## 0.0.46

**Before you start**
- Everyone now reads a short summary of the Community Guidelines and
  agrees to them and the Terms of Service. New members see it when they
  sign up; everyone else once, the next time they open Stall 10.

**Posting**
- The post box has a header: your picture (tap it for your profile), your
  name and who you're posting to. Write below it, then tap **Send**. The
  empty box suggests something to post about.

**Chats**
- The Inbox tab is now called **Chats**.
- Messages no longer show in Notifications: they're in Chats, with a
  bubble on the tab. You still get a push for each one.
- Muting a chat now also hides its unread bubble.

**Notifications**
- Going back from a notification takes you to the page it belongs to
  (the team for a team chat, Chats for a message), not back to the list.

**Settings**
- Legal and your data now links the Community Guidelines (the Cookie
  Policy is about the website).

**Your profile**
- Under Posts, New post, Log a workout and Record are smaller chips, and
  posts have room between them.

## 0.0.45

**Talk with the organizers**
- Captains of teams in a tournament now have a **Captains' channel** with
  the organizers, so a question asked once is answered for everyone. It's
  in Messages, and on the tournament's overview.
- **Message the organizers** sends a private message about your own team
  (payments, rosters, anything just for you).
- Organizers see **Talk with captains** on the overview, and a message
  button on each team's row. Teams that withdraw or are declined leave the
  chats on their own.

**Posting from a tournament**
- "At a tournament" now lists only tournaments you follow that start
  within a week or are happening now.
- Tap "At …" on a post to go straight to that tournament.

## 0.0.44

**Paying for tournaments**
- When a tournament's host takes payments through Stall 10, your team's
  bid fee and your own entry fee have a "Pay online" button. It opens a
  secure Stripe checkout; the fee shows as paid once Stripe confirms it.
  Hosts who don't take payments online still give their own instructions.
- Hosting? The owner of the hosting team sees "Take payments online" on
  the event page to connect a Stripe account. Refunds happen in Stripe.
  (Not switched on in test builds yet.)
- Setting a fee, hosts see what they'd get when it's paid online: on a
  $100 fee, about $94.80 after Stall 10's $2 and Stripe's card fee of
  about $3.20. Or switch on "Teams cover the processing fee": they pay
  $105.41 online and you get the whole $100.
- Pay by card or, where the host allows it, from a bank account (takes a
  few days to clear; it shows as processing meanwhile).
- Coming back from paying, the app checks with Stripe straight away, so
  the fee shows as paid without a second Pay button.
- Paying by check or purchase order? Tap "We'll pay another way" so the
  host knows it's coming. Hosts see "Paying another way" and can add a
  note when they mark it paid ("Check #1042").

## 0.0.43

**Schedule**
- Repeating events: when you add an event, pick **Repeat** (daily, weekly,
  every 2 weeks or monthly) and an end date. Works for team events, your
  own calendar and shared calendars.
- Changing or deleting one asks whether it's just this event or this and
  every later one. RSVPs stay put.
- Month view now lists the whole week of the day you tap.
- The Calendars box under the schedule is smaller, with one Manage button.

**Directions**
- Tap Directions and pick Apple Maps, Google Maps or Waze.

## 0.0.42

**Safety**
- Slurs, hate speech and telling someone to hurt themselves can't be
  posted anywhere: you'll be asked to change the words.
- Swearing still posts, but shows masked (f***).
- Photos are checked as they upload. Nude, sexual or graphic violent
  photos are refused.

**Calendars**
- One Subscribe button: pick Apple Calendar, Google, Outlook (personal or
  work) or copy the link. Outlook now opens straight to its subscribe
  page.
- Shared calendars now send a reminder the day before each event, to
  everyone on the calendar.

## 0.0.41

**Safety**
- Report any post, comment, message or profile: tap ⋯ (or press and hold
  a message), pick a reason, and send. You can block the person at the
  same time. Nobody is told who reported them.
- Block someone from their profile or your conversation with them. You
  won't see each other's posts, comments or messages, and neither of you
  can follow or message the other. Teams you share still work.
- Settings › Blocked accounts lists who you blocked, with Unblock.
- Team admins see reports on their team's chat and posts in Team
  settings › Reports, and can remove what was reported.
- Stall 10's own team has a "Stall 10 staff" badge on their profiles, so
  you know who's official.

**Fixed**
- Features this version can't reach the server for now say so plainly,
  instead of "needs a connection".

---

## 0.0.40

**Schedule**
- Times open ready to type the hour and minutes; tap the clock to pick
  on the dial instead.
- Share any event in a message or email, right from the event.
- Make a shared calendar while adding an event: name it, pick people,
  done. No trip to Settings first.
- The Schedule tab has a Calendars button and a Calendars card for
  sharing, new calendars and Outlook, Apple or Google Calendar.

**Teams**
- Creating a club team explains what's wrong when it can't be created,
  instead of a permissions error.

---

## 0.0.39

**Chat**
- Double-tap a message to react: a bubble of reactions pops up above
  it. Tap + for any other emoji.

**Events**
- Changing your RSVP (Going, Maybe, Can't go) works straight away; no
  need to close the event and open it again.
- The RSVP choices look like buttons now.

---

## 0.0.38

**Teams**
- The Teams tab always shows your list of teams.
- Team pages show how many are going to the next event and how many
  chat rooms have new messages.
- The roster shows everyone's role and can be grouped into O-line and
  D-line. Admins see pending invites and can withdraw them.
- Pin up to 3 posts to the top of the team feed, and comment on team
  posts.
- Give someone a role in one tap (Captain, Coach, Admin…) or switch
  each permission on or off.
- Teams can let people ask to join; admins approve or decline.
- Community pages start with the next pickup: RSVP right on the card.

**Chat**
- Post a poll in a team chat room.

**Videos**
- Pin notes to a moment in a team video, clip a range, comment, and tag
  the video to a game.

**Tournaments**
- A bracket page of its own, bigger score buttons (− / +), leagues a
  week at a time, and a step-by-step host form with Save draft and
  Publish. Share a tournament's link.

**Calendar**
- "Add to calendar" opens your phone's calendar so you pick which
  calendar it goes in.

**Discord**
- When importing from Discord, pick which channels to bring.

## 0.0.37

**Live scores**
- Captains can keep a game's score as it's played. Everyone following
  the tournament sees it live on the game, the schedule and Discover.
  It's never the final score: that's still reported as before.

**Teams**
- New teams start simple: Feed, Schedule, Chat and Roster. The owner
  can turn on Playbook, Videos, Stats and Meetings in Settings ›
  Sections. Existing teams keep everything.
- Admins can make the team page private to outsiders with the "Public
  team page" switch in Settings › Visibility.
- Chat: pin important messages to the top of a room, and share an
  event into chat so people can RSVP right there.
- A team's Meetings page lists upcoming and past meetings.

**Playbook**
- New Whiteboard: sketch on a blank field with a pen, players, disc and
  cones, then save it or throw it away.

**Schedule**
- Add a short note to your RSVP, like "Late 15 min".
- A month view, with dots on days that have something on.

**Discover and more**
- Pickup games and public team events are listed in Discover.
- Tournaments show how many spots are left.
- The Learn guide shows how many lessons you've read.
- Download a copy of your data from Settings › Account.

## 0.0.36

**Find your way faster**
- The tabs are now Home, Discover, Schedule, Teams and Inbox.
  **Discover** is one place to find tournaments, leagues, pickup,
  teams, communities and players.
- If you're on one team, the Teams tab opens it straight away.
- Your feed has three tabs: Your teams, Following and Everyone.

**Every screen in the new look**
- Team pages have a compact header with the team's initials, and
  Invite and Message buttons up top.
- RSVP shows how many are going on each answer; events you haven't
  answered say "Needs RSVP".
- Tournament days open on the schedule, with live games in navy.
- Inbox shows team chats above direct messages.
- Settings are grouped into cards, with a Light / Dark / System switch.
- Delete and leave buttons are no longer red; red now only means a
  live game.

## 0.0.35

**A new look**
- New colours across the app, in light and dark mode: green for
  buttons and links, navy for anything live or happening today, and
  amber only for things that need you (report a score, RSVP, unread).
- Scores, dates and big numbers use a bold sports typeface.

## 0.0.34

**Tournaments up front**
- While your team has a tournament coming up, **Tournaments** gets its
  own tab on the team page, right after Chat, instead of sitting under
  More. On the day, it opens with your team's next game.

## 0.0.33

**Tournament day**
- When your team is playing a tournament, Home and the team page show
  its day at a glance: who you play next, when and on which field, your
  record and place in your pool, and your last result. The evening
  before, it shows tomorrow's first game.
- Captains get a **Report score** button there when a game has started
  without a score (or **Confirm score** when the other captain has
  reported). It opens that game on the tournament page, ready to enter.

## 0.0.32

**Every chat in Messages**
- Your teams' and communities' chats are now in the **Messages** tab,
  above your private messages. Each shows which rooms have something new
  ("New in #general") with a dot; tap it to jump straight into that room.
- The Messages badge counts team chats with something new, and a team's
  room list shows new rooms in bold with a dot.
- Rooms start showing as new from their next message.

## 0.0.31

**Stats by team**
- On a team or two with stats? Your profile's stats have a **Team** menu
  beside the season menu: pick one team to see just your numbers and
  seasons for it, or **All teams**. It works on other players' profiles
  too, and on the website.
- Per-team stats show only when you share both your stats and your teams
  (Settings → Privacy).

---

## 0.0.30

**Clearer names**
- Community groups are now called **pickup communities**, and the app
  says "community" for them and for schools and clubs everywhere. Group
  messages are still group messages.
- In a team's Stats, **Track a tournament** keeps stats for every game
  you play at one tournament (it used to say "New tournament", which was
  easy to mix up with hosting one).

**Inviting**
- The invite dialog has a **QR code** button: show it and people next to
  you join by pointing their phone's camera at it.

**Messages**
- Press and hold a message to see when it was sent.

---

## 0.0.29

**Privacy**
- If your profile is private, the photos on your posts, single posts and
  their comments are now locked down on the server, not only hidden in
  the app: only you and the people you've accepted can open them, like
  them or comment. (Feeds get the same lock in a later update.)
- Posts from private profiles can't be reposted.

---

## 0.0.28

**Works offline**
- Send a message, post or comment with no signal and it waits on your
  phone, then sends by itself as soon as you're back online, even if you
  closed the app in between. Nothing gets posted twice.
- A strip at the top says when you're offline and how many things are
  waiting. Tap it to see them, try one again or discard it.
- Messages that haven't gone out yet show in the chat as "Waiting to
  send". If the server turns one down (say you left the chat), it says
  "Not sent" and the rest still go.
- Likes, reactions, RSVPs and edits still need a connection.

**Posts**
- One "Photos +" button: tap it, then Take photo or Upload photos. Up
  to 4 photos a post, as before.

---

## 0.0.26

**Workouts**
- Every box in a workout now says what it's for above it (Minutes,
  Distance, Sets, Reps, Weight), with an example inside. Each exercise
  gets its own card.

**Messages**
- You can keep scrolling while you drag left to see message times.

**Notifications**
- Opening a notification from outside the app, then going back, now
  takes you to where that page belongs (a message → Messages, a post →
  Home), not to whatever you had open before.

---

## 0.0.25

**Messages**
- Swipe a message bubble to the right to reply. Swiping beside it no
  longer starts a reply.
- Drag the conversation to the left to see every message's time, like
  on iMessage. Let go and they slide away.

**Profiles**
- Opening someone's profile from Following, follow requests or a
  notification now has a back button that returns you there.

**Notifications**
- Notifications stay in the list after you open them. New ones are bold
  and larger; ones you've opened are lighter. Clear removes them.
- Follow requests are now at the top of Notifications, not in Settings.

---

## 0.0.24

**Keyboard**
- Tap anywhere outside a text box to close the keyboard. Send buttons in
  chats and comments still keep it open while you type.
- Closing the Send or Repost popup no longer opens the keyboard again.

**Sending posts**
- People who deleted their account no longer show up under Recent.

**Links**
- There's no Link button on posts any more: paste a link into your text
  and it shows as a link people can tap.

**Workouts**
- Adding a workout takes less room, and workouts in the feed are
  cleaner: the numbers stand out, with less clutter around them.

**Deleting your account**
- Your profile and header photos are deleted with it.

---

## 0.0.23

**The website, signed out**
- Without an account the website shows team and community pages and the
  community feed. Other tabs ask you to sign up or log in, then bring
  you back.

**Your birthday is remembered**
- After signing up with email, "About you" remembers your date of birth
  after the app restarts or on another device.

**Posting from Home**
- Tap the post box and type: Post sends it. Photo, Link and Workout open
  inside the same box instead of a popup, and "To" lets you post to a
  team you manage.

**Explore**
- The filters sit on one row that scrolls sideways.

**Rankings**
- Rankings have Level and Division filters, as on the website. Youth
  teams aren't ranked and players on youth teams aren't rated.

**Club teams are 16 and over**
- Club teams are now for players 16 and over. Add your date of birth in
  About you to join one. Anyone already on a club team stays on it.

**Youth teams**
- A youth team's roster is only for its members (and its school or
  club's admins). Others see "Rosters of youth teams are private: only
  members see them."
- The tournament form says the location and About are public.

**Signing up with Google or Apple**
- We now ask your first and last name along with your username, so your
  profile, posts and rosters show the name you choose, even if Apple hid
  it. "About you" starts from that name.

**The top bar**
- On phones the top bar shows just "Stall 10", as the website does,
  and notifications are a bell instead of the flying disc.

**Home**
- The Your teams tab shows your teams' posts.
- A strip of your teams sits under the composer, with New / Join.
- An empty feed shows a Get started checklist.
- A Needs you card lists join requests waiting for you.

**Inviting people**
- The invite dialog makes a link as soon as it opens, and again when
  you pick another length. It also lists join requests to approve or
  decline, and the people you've just invited.
- The Invite button shows how many join requests are waiting.

## 0.0.22

**A new icon**
- The app icon is now white with an indigo disc, matching the app's new
  colours. Same "10" with the flying disc.

## 0.0.21

**A new look, matching the website**
- The app uses the website's colours: indigo on a cool off-white, and
  "Midnight" in dark mode. The sidebar and top bar are light (or Midnight),
  the selected tab is indigo, and calls to action on indigo cards are amber.
- The sign-in screen's field and disc are in the new colours too.

**Tidier layouts**
- Photos in posts fill the width of the post (one photo at 4:3, more in
  two columns), so they no longer overflow narrow screens or leave a gap.
- Home's post buttons (Photo, Workout, Record, Team post) line up on the
  left when they wrap onto a second row.
- Settings → Account shows a long email under its label instead of
  squeezing the label.

## 0.0.20

**Fresh Home feed**
- Pull down on Home, or tap Home again, to load the newest posts.

**Calendars, like Outlook or Apple Calendar**
- In **Settings → Calendars**, make calendars (Training, Family…) with
  their own color, and invite friends, a coach or family as **Can view**
  or **Can edit**. They get an invite and see nothing until they accept.
  Change what someone can do, or remove them, any time.
- Invites show on your Schedule with **Accept** and **Decline**.
  Calendars you're on show there in their colors; pull down to refresh.
- **New event** lets you pick which calendar it goes on.
- **Add to calendar** on any event puts it in your phone's calendar app.
- Or subscribe: **Settings → Calendars → Subscribe in Apple Calendar or
  Outlook** (or Google Calendar) keeps every calendar you're on there,
  updated about once an hour. Viewers never see notes.

## 0.0.19

**Your details, kept private**
- Signing up now asks your date of birth. You need to be 13 or older.
- New players add their legal name, phone, gender and mailing address
  (and, under 18, a parent or guardian) to finish signing up, like a USA
  Ultimate membership.
- Only you can see these. They're encrypted and never shown on your
  profile or to teams. Change them in **Settings → Personal details**.
- Already have an account? You'll see a card on Home asking you to add
  them; you can skip it for now.

## 0.0.18 (in TestFlight from `development`)

**A tidier Teams tab**
- Your own teams come first. Schools, clubs and other communities come
  next, each with its teams tucked under it, so being in one doesn't fill
  the tab.
- One **+** button to join with a code, find a team, or start one.

**Team pages**
- Tabs, including **More**, now open right on the team page. The
  header folds up into a slim bar with the team's name, and the tabs stay
  just under it. Back takes you out of the team, not between tabs.
- Coaches and captains who also play can **Add yourself** to the roster
  in one tap (Roster → Players).

**Communities**
- A school or club's page has a **Teams** tab with all of its teams.
- Admins can invite people straight to any of its teams from there.

## 0.0.17

**Learn to play**
- New to ultimate? **Learn to play** walks through the rules in five
  minutes: the field, the stall count, turnovers, spirit of the game and
  the words you'll hear. Find it in **Explore** and in **Settings**.

## 0.0.16

**A simpler layout**
- Five tabs at the bottom: **Home**, **Explore**, **Events**, **Teams**
  and **Messages**.
- **Events** has your schedule and, under **Find events**, tournaments
  and leagues to join.
- Your **profile and settings** open from your picture at the top left.
- Every team and group page has the same five tabs: **Feed**,
  **Schedule**, **Chat**, **Roster** and **More**. Roster has the members
  and, on teams, the players; More has the playbook, videos, stats and
  tournaments.

## 0.0.15

**Leagues and hat tournaments**
- Teams, groups and schools/clubs can host a **league** or a **hat
  tournament** from **Host an event**: set the weeks, and let teams enter
  or players sign up on their own.
- Player sign-ups are split into teams by a **balanced draft** (from
  everyone's self-rating) or a **captains' live draft** you run together
  on your phones.
- Find leagues and tournaments in one place, filtered by type.
- Official events show a verified badge.

## 0.0.14

**Host a tournament**
- Any team, pickup group or school/club can host a tournament from its
  **Tournaments** section: dates, place, public or invite only, and an
  optional **bid fee** (teams pay you directly; you mark them paid).
- Add **divisions** (say Club Mixed and Club Open), each with its own
  team cap, format and game rules. **Suggest** picks a format for the
  number of teams.
- Team admins **apply** with their team and pick captains; hosts
  **invite** teams, then accept, waitlist or decline.
- **Seed** teams by dragging, **publish the schedule**, and captains
  report scores like in hat tournaments. The new **pool play + placement
  bracket** format gives every team a final place.
- Everyone can follow a tournament for its schedule, results and news.
  Find tournaments from **Explore → Find a tournament**.

**Removed**
- USA Ultimate events and rankings.

---

## 0.0.13 (in TestFlight from `development`)

**Notifications on iPhone**
- Fixed: notifications could fail to reach iPhones while the app was
  closed. Open **Notification settings** once after updating. If your
  phone still can't get notifications, that page now says why, with
  **Try again**.
- The notifications list is more compact, and its button is now a
  flying disc.

**Chat**
- The green **Send** button now shows on tablets and wide windows too.
- Older messages load as you scroll up.
- Sending lots of messages very fast pauses you for 10 minutes ("You're
  going too fast"). Normal chatting is never affected.

**Photos**
- Photos are shrunk before uploading, so they send faster and use less
  data. You can pick photos up to 50 MB.

**Home**
- Older posts load as you scroll, a page at a time.

---

## 0.0.12

**Schools and clubs**
- Make a **School or club** community (Teams → New → School or club) and
  put several teams in it, like a men's and a women's team.
- The community decides which roles get onto each team. Give someone
  "Woof Captain" and they're on Woof; take it away and they're off.
- Teams can ask to join a community, or the community can make a new
  team inside itself.
- Community events can be shown to just some roles (**Who sees it**).

**Discord import sorts rooms into teams**
- Importing a Discord server into a community puts each team's channels
  in that team's chat, and keeps shared channels in the community chat.
  You can change where any room goes before importing.
- Team versions of roles like Woof Captain follow the community, so
  captains-only rooms stay captains-only.
- If you imported before, those rooms move to their team (you're asked
  first, and their old messages go with the old room).

**Sign-in and privacy**
- Sign in with your **@username** or your email.
- **Private profile** (Settings → Privacy): people must ask to follow you,
  and only people you accept see your stats, teams and games. Answer in
  Settings → **Follow requests**.
- **Change password** in Settings → Account.

**Notifications**
- While the app is open, new messages and activity show as a small bubble
  at the top.
- If notifications are off on your phone, Settings tells you and offers
  to turn them on.

**Playbook**
- Players and the disc are easier to grab and drag with a finger.

---

## 0.0.11

**Usernames and a better sign-up**
- Everyone has a unique **@username**. Sign-up asks for your first and
  last name, a username (it tells you right away if it's taken), your
  email, and your password twice.
- If you sign up with Google or Apple, or had an account before
  usernames, the app asks you to pick one before you go any further.
- Your @username shows under your name on your profile, and people can
  find you by it in search and New message.
- Passwords need 8 or more characters with a letter and a number, and
  can't be a common password. A strength bar and checklist show as you
  type, and the eye button shows or hides what you typed.
- Sign-in and sign-up fit on the screen without scrolling.

**Settings**
- Settings is its own page now. Tap the **gear** at the top right of
  your profile and it slides in from the right (a side panel on wide
  screens).
- It's organised into **General** (light or dark theme), **Notifications**,
  **Privacy** (read receipts), **People you follow** and **Account**
  (display name, username, email, delete account), plus **Sign out**.

**Messages**
- **Read receipts**: your own message shows **Seen** once the other
  person has read it. Turn it off in Settings → Privacy; then you won't
  see theirs either.
- On phones, a conversation has a normal **back arrow** to Messages, and
  going back is one smooth slide.

**Notifications**
- The app asks once whether you want notifications, and again when you
  join a team ("Get notified about this team?") or follow someone
  ("Get notified when they post?").
- Fewer buttons: muting a chat room moved into the room's **⋮** menu,
  and a person's post notifications are in the **Following ▾** menu on
  their profile.

**Search**
- One search box on Home (phones) and at the top of every page (tablet
  and desktop) searches players, teams, groups and upcoming USA Ultimate
  events. Filter the results with chips.
- Every search box in the app looks and works the same, with a clear
  button.
- On a computer, **Ctrl K** (⌘K on a Mac) opens a command menu from
  anywhere: jump to a section or team, start a post or message, or search.
  **Ctrl 1–5** switch tabs.

**Roles**
- Teams have just **Owner** and **Player** built in. The owner creates
  any other roles (Coach, Captain, Stats…) and picks what each can do.
  Existing coaches and captains become custom roles automatically when
  the owner next opens the team, keeping what they could do.

**Polish**
- Deleting a post, comment or chat message happens right away with an
  **Undo** toast, instead of an "Are you sure?" pop-up.
- Grey placeholder rows show while pages load, instead of spinners, and
  photos fade in.
- Smoother page transitions, smooth rounded corners, drag handles on
  sheets you can swipe down, and numbers that don't jiggle as they change.
- Headlines wrap evenly, with no single word left on the last line.
- Phones stay in portrait, and the bottom bar shows every tab.

**Fixed**
- Messages from someone with the same name as another account could seem
  to go missing; usernames now tell people apart.

---

## 0.0.10

- **Comments** on posts, with notifications for the post's author.
- **Send** a post to someone as a direct message, copy its link or share
  it to other apps. Post links open in the app.
- **Custom roles** with permissions, Discord-style, and chat rooms that
  use them. Rooms live in folders you can drag to rearrange.
- **Import roles and channels from a Discord server template** link.
- **Voice channels** in team chat; members who can read but not post
  listen only.
- Discord-style message rows and composer.
- Faster back navigation, and swipe back on iPhone.
- TestFlight builds now use a separate test environment, so testing
  never touches real data.

## 0.0.9

- **Record runs, rides, walks and hikes with GPS**: a live map, time,
  distance and pace; keeps recording with the screen locked. The post
  shows the route and your splits, and hides your start and finish.
- New sign-in and sign-up screens with the thrown-disc animation.
- **Likes and reposts**, with notifications for likes, reposts and new
  followers (with **Follow back**).
- Share a team or personal event with your followers.
- Distances in miles or kilometres depending on where you are.

## 0.0.8

- **Follow** people, teams, groups and tournaments, with a bell for post
  notifications.
- The **Home feed**: your posts, your teams' and groups' posts, and
  everything you follow.
- Post updates with photos and links, or **workouts** with time,
  distance, effort and exercises.
- **Profiles** for every player.
- **Invite links** you can share anywhere, and invite codes that change
  every 30 seconds.
- The app is now called **Stall 10**, with a new logo. Team pages have
  tabs.

## 0.0.7

- **Community groups** for pickup: open or approval-only joining, a
  description and a map.
- **Pickup tournaments**: teams from RSVPs, round robin, pools and
  brackets over one or more days, with captain-reported scores.

## 0.0.6

- Team **Videos**: YouTube links or uploaded files, in folders.
- **Watch together** in meetings, in sync for everyone.

## 0.0.5

- Team **meetings** with video calls, screen share, in-call chat and
  per-person volume.
- Also: USA Ultimate schedules and brackets, team chat and direct
  messages, notifications, team home pages and posts, and stat undo.

## 0.0.4

- A new Home, your own personal schedule, and a Schedule tab with
  swipe-to-delete and Undo.
- Search USA Ultimate teams; light, dark or system theme.
- Paid and USA Ultimate status and the invite code are visible to team
  admins only.

## 0.0.3

- Import and sync your roster from your team's USA Ultimate page.

## 0.0.2

- Live **stats**: lines, O/D, pull timer, subs, timeouts and stat sheets.
- Team roles: owner, coach, captain and player.

## 0.0.1

- Team calendar with RSVPs, reactions and polls.
- Animated plays in the playbook.

## 0.0.0

- Sign in with email, Google or Apple; teams, roster and invite codes;
  the playbook; USA Ultimate tournaments and rankings.
