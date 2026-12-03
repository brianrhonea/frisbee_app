// Tournament dashboards (tournament-dashboard S3): the pure selectors the
// event page's header action and the viewer and host dashboards read, so the
// app (Dart ports, F0) and the website (adapters, W0) agree. No I/O, no
// clock (pass `now`), no fee fields (payments aren't in the beta).
// Checked on fixtures/tournament_dashboard/*.json, which the Dart ports test
// against too. Times in the fixtures are local wall-clock ISO strings (no
// offset, as localIso in the tests writes them) wherever a function reads
// the local day; UTC "Z" strings elsewhere.
import {
  type EngineGame,
  type GameLike,
  gamesToPlay,
  isDone,
  poolTeams,
  skippedGame,
} from "./tournament_engine.js";
import {
  divisionLabel,
  effectiveDeadline,
  effectiveFirstGameAt,
  effectiveMinRoster,
  type EntryStatus,
  eventFitProblem,
  hostedStatusLabels,
  type HostedStatus,
  hostedStatuses,
  isLiveGame,
  type LiveGateTournament,
  mixedEntry,
  statusIndex,
  takesPlayers,
  takesTeams,
  inviteExpired,
  type TournamentEntryType,
  type TournamentVisibility,
} from "./tournaments.js";
import type { CompetitionLevel, Division } from "./team.js";

const toDate = (v: unknown): Date | null => {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "string") {
    const ms = Date.parse(v);
    return Number.isNaN(ms) ? null : new Date(ms);
  }
  return null;
};

// ---- primaryAction -----------------------------------------------------------

/** A division as the dashboard reads it. */
export interface DashDivision {
  id: string;
  division: Division;
  level: CompetitionLevel;
  maxTeams?: number;
  minRoster?: number | null;
}

/** A team the viewer manages (manageTeam), for entry fit. */
export interface DashTeam {
  id: string;
  name: string;
  division?: string | null;
  level?: string | null;
}

/** An entry as the dashboard reads it (EntryDoc with its id as `teamId`). */
export interface DashEntry {
  teamId: string;
  teamName: string;
  divisionId: string;
  status: EntryStatus;
  captainIds?: string[];
  /** Invite answer-by time (ISO or Date). */
  replyBy?: string | Date | null;
  roster?: string[] | null;
  rosterSetAt?: string | Date | null;
  updatedAt?: string | Date | null;
}

export interface PrimaryActionInput {
  tournament: {
    status: HostedStatus | string;
    visibility: TournamentVisibility | string;
    entryType: TournamentEntryType | string;
    teamEntry?: boolean;
    kind?: string;
  };
  divisions: readonly DashDivision[];
  signedIn: boolean;
  /** Teams the viewer can manage (web myAdminTeams, app myAdminTeams). */
  myAdminTeams: readonly DashTeam[];
  /** Every team the viewer is on, in any role (default: myAdminTeams). */
  myTeamIds?: readonly string[];
  /** All of the event's entries the viewer can read (their teams' are what matter). */
  entries: readonly DashEntry[];
  /** The viewer's own player signup status (events that take players), or null. */
  signup: string | null;
  now: Date | string;
}

/** The options besides the primary one that are open to the viewer, in precedence order. */
export type OtherAction = "apply" | "reserve" | "signUp";

export type PrimaryAction =
  | { kind: "logIn"; others: OtherAction[] }
  | { kind: "respond"; teamId: string; teamName: string; replyBy: string | null; others: OtherAction[] }
  | { kind: "apply"; teamIds: string[]; others: OtherAction[] }
  | { kind: "notEligible"; reasons: string[]; others: OtherAction[] }
  | { kind: "reserve"; others: OtherAction[] }
  | { kind: "signUp"; others: OtherAction[] }
  | { kind: "none"; reason: "closed" | "inviteOnly" | "entered" | "signedUp" | "inviteExpired" | "noDivisions" | "draft" | "nothingToDo"; others: OtherAction[] };

const activeStatuses: readonly string[] = ["applied", "accepted", "waitlisted"];

/**
 * The reasons teams can't register, one per line; with several teams each
 * leads with its team's name (notEligibleReasons on the website, the same
 * lines in the app).
 */
export function notEligibleReasonsOf(teams: readonly DashTeam[], divisions: readonly DashDivision[], kind: string): string[] {
  return teams.flatMap((m) => {
    const r = eventFitProblem({ name: m.name, division: m.division, level: m.level }, divisions, kind);
    return r ? [teams.length > 1 ? `${m.name}: ${r}` : r] : [];
  });
}

/**
 * The one action under the event info, on every tab, for a viewer or an
 * organiser (an organiser gets what any viewer in their position would:
 * nothing here reads manager). Reproduces today's conditions:
 *  - website: TournamentPage YourTeams / ReserveSpot / NotEligible, the Players tab's PlayerSignups, useTournament's teamsToEnter and myActiveEntry;
 *  - app: HostedTournamentViewModel canApply / cannotRegister / canReserve / myActiveEntry and event_guide.dart.
 * `open` is what all of those share: registration open, a public event, with
 * divisions.
 *
 * Precedence (first that applies):
 *  1. signed out: logIn when open, else none.
 *  2. respond: one of the viewer's teams has an invite while registration is open (an expired invite: none/inviteExpired; the website shows "Expired" and no button).
 *  3. one of the viewer's teams is entered (applied, accepted, waitlisted): none/entered. A player signup already made: none/signedUp.
 *  4. apply (a team to enter that fits a division) or notEligible (teams to enter, none fits), in an event that takes teams.
 *  5. signUp, then reserve. The owner's list reads reserve before signUp; today's app guide leads with "Sign up to play" and offers the team spot as its secondary option on an event that takes both, so the first pass keeps that. Where only reserve is open (a player signup already made, in a mixed event), reserve.
 *  6. none.
 * `others` lists the other open options in the same order (the app's secondary button, the website's other cards).
 */
export function primaryAction(input: PrimaryActionInput): PrimaryAction {
  const t = input.tournament;
  const now = toDate(input.now) ?? new Date(0);
  const divisions = input.divisions;
  const kind = t.kind ?? "tournament";
  const entryTeams = takesTeams({ entryType: t.entryType as TournamentEntryType, teamEntry: t.teamEntry });
  const players = takesPlayers({ entryType: t.entryType as TournamentEntryType });
  const mixed = mixedEntry({ entryType: t.entryType as TournamentEntryType, teamEntry: t.teamEntry });
  const registration = t.status === "registration";
  const open = registration && t.visibility === "public" && divisions.length > 0;

  const myTeamIds = new Set(input.myTeamIds ?? input.myAdminTeams.map((m) => m.id));
  const adminIds = new Set(input.myAdminTeams.map((m) => m.id));
  const myEntries = input.entries.filter((e) => adminIds.has(e.teamId));
  const teamsToEnter = input.myAdminTeams.filter((m) => !input.entries.some((e) => e.teamId === m.id && e.status !== "withdrawn"));
  const myActiveEntry = input.entries.find((e) => myTeamIds.has(e.teamId) && activeStatuses.includes(e.status)) ?? null;
  const signupIn = input.signup != null && input.signup !== "withdrawn";

  const canApply = entryTeams && open && teamsToEnter.length > 0 && myActiveEntry == null;
  const fits = teamsToEnter.filter((m) => eventFitProblem({ name: m.name, division: m.division, level: m.level }, divisions, kind) == null);
  const canReserve = mixed && open && myActiveEntry == null;
  const canSignUp = players && open && !signupIn && !(mixed && myActiveEntry != null);

  const options: OtherAction[] = [];
  if (canApply && fits.length > 0) options.push("apply");
  if (canSignUp) options.push("signUp");
  if (canReserve) options.push("reserve");
  const without = (a: OtherAction | "notEligible" | "logIn" | "respond") => options.filter((o) => o !== a);

  if (!input.signedIn) return open ? { kind: "logIn", others: [] } : { kind: "none", reason: noneReason(t, divisions), others: [] };

  if (entryTeams && registration) {
    const invite = myEntries.find((e) => e.status === "invited");
    if (invite) {
      if (inviteExpired({ status: invite.status, replyBy: invite.replyBy ?? null }, now)) return { kind: "none", reason: "inviteExpired", others: [] };
      return { kind: "respond", teamId: invite.teamId, teamName: invite.teamName, replyBy: toDate(invite.replyBy)?.toISOString() ?? null, others: [] };
    }
  }
  if (myActiveEntry) return { kind: "none", reason: "entered", others: [] };
  if (players && signupIn && !mixed) return { kind: "none", reason: "signedUp", others: [] };

  if (canApply) {
    if (fits.length > 0) return { kind: "apply", teamIds: fits.map((m) => m.id), others: without("apply") };
    return { kind: "notEligible", reasons: notEligibleReasonsOf(teamsToEnter, divisions, kind), others: options };
  }
  if (canSignUp) return { kind: "signUp", others: without("signUp") };
  if (canReserve) return { kind: "reserve", others: without("reserve") };
  if (players && signupIn) return { kind: "none", reason: "signedUp", others: [] };
  return { kind: "none", reason: noneReason(t, divisions), others: [] };
}

function noneReason(t: PrimaryActionInput["tournament"], divisions: readonly DashDivision[]): Extract<PrimaryAction, { kind: "none" }>["reason"] {
  if (t.status === "draft") return "draft";
  if (t.visibility !== "public") return "inviteOnly";
  if (t.status !== "registration") return "closed";
  if (divisions.length === 0) return "noDivisions";
  return "nothingToDo";
}

// ---- Host: stage and key dates ----------------------------------------------

export interface HostStage {
  stage: HostedStatus;
  /** hostedStatusLabels (Draft, Registration open, Seeding, Scheduled, Live, Final). */
  label: string;
  /** 0 to 5, in hostedStatuses order. */
  index: number;
}

/** Where the event stands for its host. An event whose status is live shows as scheduled until its first game's time (isTournamentLive). */
export function hostStage(t: LiveGateTournament, now: Date | number): HostStage {
  const status = (hostedStatuses as readonly string[]).includes(t.status ?? "") ? (t.status as HostedStatus) : "draft";
  const first = effectiveFirstGameAt(t);
  const nowMs = typeof now === "number" ? now : now.getTime();
  const stage: HostedStatus = status === "live" && (!first || first.getTime() > nowMs) ? "scheduled" : status;
  return { stage, label: hostedStatusLabels[stage], index: statusIndex(stage) };
}

export interface KeyDates {
  /** The entry deadline (effectiveDeadline); null without one. */
  registrationCloses: Date | null;
  /** The schedule is published (the event is scheduled or beyond, or a division has games). */
  schedulePosted: boolean;
  /** The first game, when the event goes live (effectiveFirstGameAt). */
  firstGame: Date | null;
}

/** The dates an event page lists. */
export function keyDates(
  t: Parameters<typeof effectiveDeadline>[0] & LiveGateTournament,
  divisions: ReadonlyArray<{ gameCount?: number | null }> = [],
): KeyDates {
  const status = (hostedStatuses as readonly string[]).includes(t.status ?? "") ? (t.status as HostedStatus) : "draft";
  return {
    registrationCloses: effectiveDeadline(t),
    schedulePosted: statusIndex(status) >= statusIndex("scheduled") || divisions.some((d) => (d.gameCount ?? 0) > 0),
    firstGame: effectiveFirstGameAt(t),
  };
}

// ---- Registration counts -----------------------------------------------------

const countOf = (entries: readonly DashEntry[], status: EntryStatus, divisionId?: string) =>
  entries.filter((e) => e.status === status && (divisionId === undefined || e.divisionId === divisionId)).length;

export interface DivisionFill {
  accepted: number;
  capacity: number;
  applied: number;
  waitlist: number;
  /** accepted has reached capacity. */
  full: boolean;
}

/** A division's places: accepted of capacity, with the applications and waitlist behind. */
export function divisionFill(division: Pick<DashDivision, "id" | "maxTeams">, entries: readonly DashEntry[]): DivisionFill {
  const accepted = countOf(entries, "accepted", division.id);
  const capacity = division.maxTeams ?? 0;
  return { accepted, capacity, applied: countOf(entries, "applied", division.id), waitlist: countOf(entries, "waitlisted", division.id), full: accepted >= capacity };
}

export interface TeamChecklist {
  rosterCount: number;
  rosterMin: number;
  rosterReady: boolean;
  captains: number;
}

/** What a team still has to do: name its roster (at least the division's minimum) and its captains. No fees. */
export function teamChecklist(entry: Pick<DashEntry, "roster" | "captainIds">, division: Pick<DashDivision, "minRoster">): TeamChecklist {
  const rosterCount = entry.roster?.length ?? 0;
  const rosterMin = effectiveMinRoster(division);
  return { rosterCount, rosterMin, rosterReady: rosterCount >= rosterMin, captains: entry.captainIds?.length ?? 0 };
}

export interface HostCounts {
  accepted: number;
  /** Sum of the divisions' maxTeams. */
  capacity: number;
  /** Applications waiting on the host. */
  toReview: number;
  waitlist: number;
  /** Accepted teams whose roster is at the division's minimum. */
  rostersReady: number;
  /** Accepted teams. */
  rostersTotal: number;
}

/** The host registration dashboard's numbers across all divisions. */
export function hostCounts(divisions: readonly DashDivision[], entries: readonly DashEntry[]): HostCounts {
  const byId = new Map(divisions.map((d) => [d.id, d]));
  const accepted = entries.filter((e) => e.status === "accepted" && byId.has(e.divisionId));
  return {
    accepted: accepted.length,
    capacity: divisions.reduce((n, d) => n + (d.maxTeams ?? 0), 0),
    toReview: entries.filter((e) => e.status === "applied" && byId.has(e.divisionId)).length,
    waitlist: entries.filter((e) => e.status === "waitlisted" && byId.has(e.divisionId)).length,
    rostersReady: accepted.filter((e) => teamChecklist(e, byId.get(e.divisionId)!).rosterReady).length,
    rostersTotal: accepted.length,
  };
}

export interface RegistrationNeedsYou {
  teamId: string;
  teamName: string;
  divisionId: string;
  divisionLabel: string;
  /** False when the division is full: the host waitlists, or makes room, first. */
  canAccept: boolean;
  /** Why it can't be accepted (the division is full), or null. */
  reason: string | null;
}

/** The applications waiting on the host (input order), each with whether it can be accepted now. */
export function needsYouRegistration(entries: readonly DashEntry[], divisions: readonly DashDivision[]): RegistrationNeedsYou[] {
  const byId = new Map(divisions.map((d) => [d.id, d]));
  const rows: RegistrationNeedsYou[] = [];
  for (const e of entries) {
    const d = byId.get(e.divisionId);
    if (e.status !== "applied" || !d) continue;
    const fill = divisionFill(d, entries);
    const label = divisionLabel(d);
    rows.push({
      teamId: e.teamId,
      teamName: e.teamName,
      divisionId: d.id,
      divisionLabel: label,
      canAccept: !fill.full,
      reason: fill.full ? `${label} is full (${fill.accepted} of ${fill.capacity}).` : null,
    });
  }
  return rows;
}

// ---- Live: games -------------------------------------------------------------

/** A game with its running score (as stored). */
export type DashGame = EngineGame & { live?: unknown };

/** How long after a game's scheduled end a missing score is flagged to the host. */
export const noScoreAfterMs = 20 * 60_000;
/** The game length when a division has none (engineSettings' default gameMinutes). */
export const defaultGameMinutes = 40;

export type LiveNeedsYouKind = "scoresDiffer" | "noScore";

export interface LiveNeedsYou {
  kind: LiveNeedsYouKind;
  gameId: string;
  teamA: string | null;
  teamB: string | null;
}

/**
 * Games that need the host. The scheduled end is startsAt plus the game's
 * length ([gameMinutes], the division's settings.gameMinutes; 40 if unknown;
 * breaks aren't counted).
 *  - noScore: still scheduled (no running-score-only final, no report), both teams known, and its scheduled end plus 20 minutes ([noScoreAfterMs]) is past. A game without a time is never flagged.
 *  - scoresDiffer: reported, and the report disagrees with another score for the game: its running score (the scorekeeper's live count), or another report in a `reports` list. Today a game keeps one report and one running score, so this reads those; a second captain's differing report would show once the server keeps it.
 * Rows come in game order.
 */
export function needsYouLive(games: ReadonlyArray<DashGame & { reports?: ReadonlyArray<{ scoreA: number; scoreB: number }> | null }>, now: Date | number, gameMinutes: number = defaultGameMinutes): LiveNeedsYou[] {
  const nowMs = typeof now === "number" ? now : now.getTime();
  const rows: LiveNeedsYou[] = [];
  for (const g of [...games].sort((a, b) => a.order - b.order)) {
    if (g.teamA == null || g.teamB == null) continue;
    if (g.status === "reported" && g.report) {
      const r = g.report;
      const live = g.live as { scoreA?: unknown; scoreB?: unknown } | null | undefined;
      const liveDiffers = !!live && typeof live.scoreA === "number" && typeof live.scoreB === "number" && (live.scoreA !== r.scoreA || live.scoreB !== r.scoreB);
      const otherDiffers = (g.reports ?? []).some((x) => x.scoreA !== r.scoreA || x.scoreB !== r.scoreB);
      if (liveDiffers || otherDiffers) rows.push({ kind: "scoresDiffer", gameId: g.id, teamA: g.teamA, teamB: g.teamB });
    } else if (g.status === "scheduled" && g.startsAt) {
      if (nowMs >= g.startsAt.getTime() + gameMinutes * 60_000 + noScoreAfterMs) rows.push({ kind: "noScore", gameId: g.id, teamA: g.teamA, teamB: g.teamB });
    }
  }
  return rows;
}

export interface RoundProgress {
  /** The round being played (the last one once every game is final); 0 with no games. */
  round: number;
  /** The rounds in that stage. */
  rounds: number;
  /** Games final. */
  final: number;
  /** Games that count (an if-needed game that isn't needed is left out). */
  total: number;
}

/**
 * "Round 2 of 4 · 9 of 16 games final". The round is that of the first
 * unfinished game in game order, counted within its own stage (pool rounds
 * and bracket rounds each start at 1); rounds is the stage's last round.
 */
export function roundProgress(games: readonly EngineGame[]): RoundProgress {
  const counted = games.filter((g) => !skippedGame(g, games as GameLike[]));
  if (counted.length === 0) return { round: 0, rounds: 0, final: 0, total: 0 };
  const ordered = [...counted].sort((a, b) => a.order - b.order);
  const current = ordered.find((g) => !isDone(g)) ?? ordered[ordered.length - 1]!;
  const stage = ordered.filter((g) => g.stage === current.stage);
  return {
    round: current.round,
    rounds: Math.max(...stage.map((g) => g.round)),
    final: counted.filter(isDone).length,
    total: counted.length,
  };
}

export interface TodayCounts {
  /** Games starting today (the device's local day, as tournamentDay reads it). */
  total: number;
  final: number;
  /** Being played now (isLiveGame). */
  live: number;
  /** Still to play. */
  upcoming: number;
}

const dayKey = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

/** Today's games by state. A game without a time isn't counted; neither is an if-needed game that isn't needed. */
export function todayCounts(games: readonly DashGame[], now: Date): TodayCounts {
  const today = dayKey(now);
  const mine = games.filter((g) => g.startsAt != null && dayKey(g.startsAt) === today && !skippedGame(g, games as GameLike[]));
  const final = mine.filter(isDone).length;
  const live = mine.filter((g) => isLiveGame({ status: g.status, live: g.live }, now)).length;
  return { total: mine.length, final, live, upcoming: mine.length - final - live };
}

// ---- Registration activity ---------------------------------------------------

export type ActivityKind = "applied" | "accepted" | "waitlisted" | "rosterNamed" | "inviteAccepted";

export interface ActivityRow {
  kind: ActivityKind;
  teamId: string;
  teamName: string;
  /** ISO time. */
  at: string;
}

/**
 * The latest registration happenings, newest first (ties by team name, then
 * kind): an entry's last status change (applied, accepted, waitlisted; an
 * accepted entry that carries an invite's replyBy is an accepted invite) at
 * its updatedAt, and a named roster at rosterSetAt. When the roster was the
 * last write (updatedAt not after rosterSetAt) the status change's own time
 * isn't known, so only the roster row shows. Invited, declined and
 * withdrawn entries have no row.
 */
export function recentActivity(entries: readonly DashEntry[], limit: number): ActivityRow[] {
  const rows: ActivityRow[] = [];
  for (const e of entries) {
    const updated = toDate(e.updatedAt);
    const rosterAt = toDate(e.rosterSetAt);
    if (rosterAt && (e.roster?.length ?? 0) > 0) rows.push({ kind: "rosterNamed", teamId: e.teamId, teamName: e.teamName, at: rosterAt.toISOString() });
    if (!updated || (rosterAt && updated.getTime() <= rosterAt.getTime())) continue;
    const kind: ActivityKind | null =
      e.status === "applied" ? "applied" : e.status === "accepted" ? (e.replyBy ? "inviteAccepted" : "accepted") : e.status === "waitlisted" ? "waitlisted" : null;
    if (kind) rows.push({ kind, teamId: e.teamId, teamName: e.teamName, at: updated.toISOString() });
  }
  rows.sort((a, b) => b.at.localeCompare(a.at) || a.teamName.localeCompare(b.teamName) || a.kind.localeCompare(b.kind));
  return rows.slice(0, Math.max(0, limit));
}

// ---- Viewer: my team's next game, standings -----------------------------------

export interface NextGame {
  game: EngineGame;
  opponent: string | null;
  /** Ms from now to its start (negative once it's due); null without a time. */
  startsInMs: number | null;
}

const byTime = (a: EngineGame, b: EngineGame) => {
  const x = a.startsAt?.getTime();
  const y = b.startsAt?.getTime();
  if (x != null && y != null && x !== y) return x - y;
  if ((x == null) !== (y == null)) return x == null ? 1 : -1;
  return a.order - b.order;
};

/** [teamId]'s next game: the earliest unfinished one by time then order (the card in tournamentDay), or null. */
export function nextGameForTeam(games: readonly EngineGame[], teamId: string, now: Date | number): NextGame | null {
  const nowMs = typeof now === "number" ? now : now.getTime();
  const next = gamesToPlay([...games])
    .filter((g) => g.teamA === teamId || g.teamB === teamId)
    .sort(byTime)[0];
  if (!next) return null;
  return { game: next, opponent: next.teamA === teamId ? next.teamB : next.teamA, startsInMs: next.startsAt ? next.startsAt.getTime() - nowMs : null };
}

export interface StandingsPick {
  /** The division to show: the viewer's team's, else the first; null without divisions. */
  divisionId: string | null;
  /** The viewer's team there, if any. */
  teamId: string | null;
  /** The pool to show: the viewer's team's, else the first pool; null with no pools. */
  pool: string | null;
}

/** Which division's (and pool's) standings a viewer sees first. */
export function standingsPick(
  divisions: ReadonlyArray<{ id: string; seeds: readonly string[]; teams?: ReadonlyArray<{ id: string }> | null; games?: readonly GameLike[] | null }>,
  viewerTeamIds: readonly string[],
): StandingsPick {
  const mine = new Set(viewerTeamIds);
  const own = (d: (typeof divisions)[number]) => d.seeds.find((s) => mine.has(s)) ?? (d.teams ?? []).find((x) => mine.has(x.id))?.id ?? null;
  const division = divisions.find((d) => own(d) != null) ?? divisions[0];
  if (!division) return { divisionId: null, teamId: null, pool: null };
  const teamId = own(division);
  const pools = poolTeams([...(division.games ?? [])]);
  const pool = (teamId ? [...pools.entries()].find(([, ids]) => ids.includes(teamId))?.[0] : undefined) ?? [...pools.keys()][0] ?? null;
  return { divisionId: division.id, teamId, pool };
}
