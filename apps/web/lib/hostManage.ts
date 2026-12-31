// What the host's Manage tab says (tournament-dashboard H1 registration, H2 live), as plain data: who gets it, the
// stage bar's words, the status buttons, and the rows' texts. Pure (pass `now`); the numbers come from the shared
// selectors through lib/tournamentDashboard.ts. Nothing here decides who may do what: the page keeps its existing
// `manager` check and the API checks every write again. No fee anywhere (payments aren't in the beta). The app
// mirrors these labels, this order and these conditions.
import { type EngineGame, type EntryDoc, type HostedStatus, awaitingSeeds, bracketSeeds, divisionLabel, effectiveMinRoster, hasTeams, hostStage, isDone, laterGamesPlayed, skippedGame } from "@stall10/shared";
import type { GateTournament } from "./tournamentDashboard";

/** Which Manage view a manager gets: registration before the first game (draft, registration, seeding, scheduled), live from it; a finished event has none (it keeps its Overview). */
export type ManageMode = "registration" | "live";

export function manageMode(t: GateTournament & { status: string }, o: { manager: boolean; now: Date | number }): ManageMode | null {
  if (!o.manager) return null;
  const stage = hostStage(t, o.now).stage;
  return stage === "live" ? "live" : stage === "finished" ? null : "registration";
}

/** The stage bar's steps (a live event is the last; Final has no Manage view). Index = hostStage's index. */
export const hostStages = ["Draft", "Registration", "Seeding", "Schedule published", "Live at first game"];

/** The status buttons the host's Run your event and Manage share: the existing PUT /status actions. */
export const statusActions: Partial<Record<HostedStatus, Array<{ to: HostedStatus; label: string; quiet?: boolean }>>> = {
  draft: [{ to: "registration", label: "Publish and open registration" }],
  registration: [{ to: "seeding", label: "Close registration" }],
  seeding: [{ to: "registration", label: "Reopen registration" }],
};

/** Closing registration asks first (nothing else here does: they are reversible). */
export const closeRegistrationConfirm = { message: "Close registration?\n\nTeams can no longer apply until you reopen it.", confirmLabel: "Close registration" };

/** The labels of the Manage tab, in the order it shows them (the app uses the same words). */
export const manageLabels = {
  tab: "Manage",
  hosting: "You're hosting",
  invite: "Invite teams",
  post: "Post an update",
  format: "Format & divisions",
  needsYou: "Needs you",
  allEntries: "All entries",
  needsYouEmpty: "Nothing needs you right now.",
  divisions: "Divisions",
  activity: "Recent activity",
  activityEmpty: "New applications and roster changes show here as they come in.",
  chats: "Chats",
  copyLink: "Copy link",
  copied: "Link copied",
  copyFailed: "Couldn't copy the link. Select it and copy it by hand.",
  share: "Share registration",
  shareHint: "Send the link to teams you'd like to see apply.",
  messageCaptains: "Message all captains",
  messageTeamCaptains: "Message captains",
  editSchedule: "Edit schedule",
  setFinal: "Set final score",
  enterScore: "Enter score",
  scoresDiffer: "Scores differ",
  noScore: "No score yet",
  roundGames: "Games this round",
  fullSchedule: "Full schedule",
  nextStep: "Next step",
  seedBracket: "Seed bracket",
  seedBracketReason: "Available when pools are final.",
  today: "Today",
  noUpdates: "No updates yet.",
  seeMore: (n: number) => `See ${n} more`,
  locked: "A later game has been played, so this score is locked.",
} as const;

/** "just now", "5 min ago", "2 h ago", "yesterday", "3 days ago". */
export function agoText(iso: string | null | undefined, now: Date | number): string {
  const at = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(at)) return "";
  const nowMs = typeof now === "number" ? now : now.getTime();
  const mins = Math.max(0, Math.floor((nowMs - at) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

type EntryLike = Pick<EntryDoc, "roster" | "updatedAt">;

/** An application's line: "Club Women · roster 16 · applied 2 h ago" (a part with no data is left out). */
export function applicationDetail(o: { divisionLabel: string; entry: EntryLike | undefined; now: Date | number }): string {
  const n = o.entry?.roster?.length ?? 0;
  const when = agoText(o.entry?.updatedAt as string | undefined, o.now);
  return [o.divisionLabel, n > 0 ? `roster ${n}` : "", when ? `applied ${when}` : ""].filter(Boolean).join(" · ");
}

/** One Recent activity row's words ("applied to Club Women", "named their roster (15 players)"). */
export function activityText(kind: "applied" | "accepted" | "waitlisted" | "rosterNamed" | "inviteAccepted", o: { divisionLabel: string; players: number }): string {
  switch (kind) {
    case "applied":
      return `applied to ${o.divisionLabel}`;
    case "accepted":
      return "was accepted";
    case "waitlisted":
      return "was waitlisted";
    case "rosterNamed":
      return `named their roster (${o.players} ${o.players === 1 ? "player" : "players"})`;
    case "inviteAccepted":
      return "accepted your invite";
  }
}

/** A division's row for the table: places, applications, waitlist, and the accepted teams still short of a roster. */
export function divisionRow(d: { id: string; division: string; level: string; minRoster?: number | null }, entries: ReadonlyArray<Pick<EntryDoc, "divisionId" | "status" | "roster">>, fill: { accepted: number; capacity: number; applied: number; waitlist: number }) {
  const min = effectiveMinRoster(d);
  return {
    name: divisionLabel(d as Parameters<typeof divisionLabel>[0]),
    accepted: fill.accepted,
    capacity: fill.capacity,
    applied: fill.applied,
    waitlist: fill.waitlist,
    rostersShort: entries.filter((e) => e.divisionId === d.id && e.status === "accepted" && (e.roster?.length ?? 0) < min).length,
  };
}

// ---- Live ---------------------------------------------------------------------

/** The games of the round being played: the first unfinished game's stage and round (as roundProgress reads it), else the last round; if-needed games that aren't needed are left out. */
export function currentRoundGames(games: readonly EngineGame[]): EngineGame[] {
  const counted = games.filter((g) => !skippedGame(g, games as EngineGame[])).sort((a, b) => a.order - b.order);
  const current = counted.find((g) => !isDone(g)) ?? counted[counted.length - 1];
  return current ? counted.filter((g) => g.stage === current.stage && g.round === current.round) : [];
}

/** "Round 3 of 5" (the round's number within its stage, and the stage's last round). */
export const roundText = (p: { round: number; rounds: number }) => `Round ${p.round} of ${p.rounds}`;

/** What a game's status cell says in the round table. */
export type RoundGameState = "live" | "final" | "scoresDiffer" | "noScore" | "scheduled";

export function roundGameState(o: { g: EngineGame; live: boolean; needs: "scoresDiffer" | "noScore" | null }): RoundGameState {
  if (isDone(o.g)) return "final";
  if (o.needs) return o.needs;
  if (o.live) return "live";
  return "scheduled";
}

export const roundGameStateLabel: Record<RoundGameState, string> = { live: "Live", final: "Final", scoresDiffer: "Scores differ", noScore: "No score", scheduled: "Scheduled" };

/** Which score action a game's row offers (the existing score dialogs), or null: the host's existing rule (both teams known, no later game played from it). */
export function roundGameAction(o: { g: EngineGame; state: RoundGameState; games: readonly EngineGame[] }): { kind: "settle" | "enter" | "edit" | "live"; label: string; locked: boolean } | null {
  const { g } = o;
  if (!hasTeams(g)) return null;
  if (o.state === "live") return { kind: "live", label: "Edit", locked: false };
  const later = laterGamesPlayed(g, o.games as EngineGame[]);
  if (o.state === "final") return later ? null : { kind: "edit", label: "Edit", locked: false };
  // Settle and Enter on a game a later game depends on stay in the row, disabled with the reason (locked).
  if (o.state === "scoresDiffer") return { kind: "settle", label: "Settle", locked: later };
  return { kind: "enter", label: "Enter", locked: later };
}

/** "Ended about 20 min ago": how long past its scheduled end (start plus the game length) a game with no score is. */
export function endedAgoText(g: { startsAt: Date | null }, gameMinutes: number, now: Date | number): string {
  if (!g.startsAt) return "";
  const nowMs = typeof now === "number" ? now : now.getTime();
  const mins = Math.max(0, Math.round((nowMs - (g.startsAt.getTime() + gameMinutes * 60_000)) / 60_000));
  return `Ended about ${mins} min ago`;
}

/**
 * The Next step card: seed the bracket when the division has a bracket still waiting on its pools (the existing
 * Schedule tab's rule: pools are final when bracketSeeds has teams to place), else nothing. A card with a step
 * that cannot be taken yet is shown disabled with the reason.
 */
export function nextStep(games: readonly EngineGame[]): { text: string; enabled: boolean; reason: string | null } | null {
  if (!awaitingSeeds(games as EngineGame[])) return null;
  const ready = bracketSeeds(games as EngineGame[]).length > 0;
  return { text: "Pool play ends after the last pool game. Then the bracket fills from the pool standings.", enabled: ready, reason: ready ? null : manageLabels.seedBracketReason };
}
