// What the viewer live dashboard says (tournament-dashboard D2), as plain data: which events and viewers get it,
// the team strip's words and the Up next list. Pure (pass `now`); the live gate is lib/tournamentDashboard.ts's
// shownStatus (shared isTournamentLive). The app mirrors these labels, this order and these conditions. No fee.
import { type EngineGame, gamesToPlay, hasTeams } from "@stall10/shared";
import { type GateTournament, shownStatus } from "./tournamentDashboard";

/**
 * Whether the first view is the live dashboard: an event that is live (its status is live AND its first game's time
 * has come) for everyone but the host's managers, who have Manage. Before the first game the registration dashboard
 * (or Manage) shows instead; a finished event keeps its page.
 */
export function showsLiveDashboard(t: GateTournament & { status: string }, o: { manager: boolean; now: Date | number }): boolean {
  return !o.manager && shownStatus(t, o.now) === "live";
}

/** The card titles and links, in the order the dashboard shows them (the app uses the same words). */
export const liveLabels = {
  liveNow: "Live now",
  liveEmpty: "No games live right now",
  allGames: "All games",
  scores: "Scores & posts",
  scoresEmpty: "No scores or posts yet. Final scores post here automatically.",
  allNews: "All news",
  upNext: "Up next",
  upNextEmpty: "No more games to play.",
  schedule: "Schedule",
  standings: "Standings",
  fullStandings: "Full standings",
  info: "Fields & info",
  ourGames: "Our games",
  captainsChat: "Captains chat",
  reportScore: "Report score",
  confirmScore: "Confirm score",
  awaitingConfirm: "Waiting for the other captain to confirm.",
  messageOrganizers: "Message organizers",
} as const;

/** "Live now · 3 games" (the title when games are on; just "Live now" when none). */
export const liveNowTitle = (n: number) => (n > 0 ? `${liveLabels.liveNow} · ${n} ${n === 1 ? "game" : "games"}` : liveLabels.liveNow);

/** The team strip's next game: "vs Sirens · 11:30 AM · Field 4" (the time part is left out for a game without one). */
export function nextGameText(o: { opponent: string; startsAt: Date | null; field: number | string | null; time: (d: Date) => string }): string {
  return [`vs ${o.opponent}`, o.startsAt ? o.time(o.startsAt) : "", o.field != null && o.field !== "" ? `Field ${o.field}` : ""].filter(Boolean).join(" · ");
}

const byTime = (a: EngineGame, b: EngineGame) => {
  const x = a.startsAt?.getTime();
  const y = b.startsAt?.getTime();
  if (x != null && y != null && x !== y) return x - y;
  if ((x == null) !== (y == null)) return x == null ? 1 : -1;
  return a.order - b.order;
};

/** The next scheduled games to show under Up next: still to play, both teams known, not being played now; by time then order. */
export function upNext(games: readonly EngineGame[], liveIds: ReadonlySet<string>, limit = 4): EngineGame[] {
  return gamesToPlay([...games])
    .filter((g) => hasTeams(g) && !liveIds.has(g.id))
    .sort(byTime)
    .slice(0, limit);
}

/** How many score and host posts the Scores & posts card shows. */
export const scoresPostsLimit = 4;
