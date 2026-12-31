// Adapters (tournament-dashboard W0): the website's tournament, divisions,
// entries, teams and games, shaped as the inputs of the shared selectors in
// packages/shared/src/tournament_dashboard.ts and the live gate in
// tournaments.ts. Pure: no hooks, no clock (pass `now`), no I/O, so the
// event page, the dashboards and the lists all read one answer. The rules
// stay the shared package's; nothing here decides who may do what.
import {
  type DashDivision,
  type DashEntry,
  type DashGame,
  type DashTeam,
  type DivisionFill,
  type EngineGame,
  type EntryDoc,
  type HostCounts,
  type HostedStatus,
  type HostStage,
  type KeyDates,
  type LiveNeedsYou,
  type NextGame,
  type PrimaryAction,
  type PrimaryActionInput,
  type RegistrationNeedsYou,
  type RoundProgress,
  type StandingsPick,
  type TeamChecklist,
  type TodayCounts,
  type TournamentDoc,
  type ActivityRow,
  canScoreGame,
  divisionFill,
  effectiveFirstGameAt,
  hostCounts,
  hostStage,
  inLiveWindow,
  isTournamentLive,
  keyDates,
  needsYouLive,
  needsYouRegistration,
  nextGameForTeam,
  primaryAction,
  recentActivity,
  roundProgress,
  standingsPick,
  teamChecklist,
  todayCounts,
} from "@stall10/shared";

/** The tournament fields the adapters read (a TournamentDoc, a public card or a list card; extra fields are fine). */
export type DashTournament = Pick<TournamentDoc, "status" | "visibility" | "entryType"> &
  Partial<Pick<TournamentDoc, "teamEntry" | "kind" | "startsOn" | "endsOn" | "entryDeadline" | "firstGameAt">>;

type WithId<T> = T & { id: string };

// ---- Inputs from the website's shapes ----------------------------------------

/** A division as the dashboard reads it. */
export function dashDivisions(divisions: ReadonlyArray<WithId<{ division: DashDivision["division"]; level: DashDivision["level"]; maxTeams?: number; minRoster?: number | null }>>): DashDivision[] {
  return divisions.map((d) => ({ id: d.id, division: d.division, level: d.level, maxTeams: d.maxTeams, minRoster: d.minRoster ?? null }));
}

/** An entry (the doc's id is its team's id) as the dashboard reads it. */
export function dashEntries(entries: ReadonlyArray<WithId<EntryDoc>>): DashEntry[] {
  return entries.map((e) => ({
    teamId: e.id,
    teamName: e.teamName,
    divisionId: e.divisionId,
    status: e.status,
    captainIds: e.captainIds,
    replyBy: e.replyBy ?? null,
    roster: e.roster ?? null,
    rosterSetAt: e.rosterSetAt ?? null,
    updatedAt: e.updatedAt ?? null,
  }));
}

/** A team the viewer manages, for entry fit (a team with no division or level is club mixed, as the shared fit rule reads it). */
export function dashTeams(teams: ReadonlyArray<WithId<{ name?: string; division?: string | null; level?: string | null }>>): DashTeam[] {
  return teams.map((m) => ({ id: m.id, name: m.name ?? "", division: m.division ?? null, level: m.level ?? null }));
}

/** What the page's state (useTournament) holds that the primary action reads. */
export interface PrimaryActionState {
  t: DashTournament;
  divisions: ReadonlyArray<WithId<{ division: DashDivision["division"]; level: DashDivision["level"]; maxTeams?: number; minRoster?: number | null }>>;
  entries: ReadonlyArray<WithId<EntryDoc>>;
  /** Teams the viewer manages (the state's myAdminTeams). */
  myAdminTeams: ReadonlyArray<WithId<{ name?: string; division?: string | null; level?: string | null }>>;
  /** Every team the viewer is on, in any role (the state's myTeams). */
  myTeams: ReadonlyArray<{ id: string }>;
}

/**
 * The input of primaryAction. [signup] is the viewer's own player signup
 * status (null when none, or the event takes no players); [signedIn] is
 * false for a visitor.
 */
export function primaryActionInput(s: PrimaryActionState, o: { signedIn: boolean; signup: string | null; now: Date }): PrimaryActionInput {
  return {
    tournament: { status: s.t.status, visibility: s.t.visibility, entryType: s.t.entryType, teamEntry: s.t.teamEntry, kind: s.t.kind },
    divisions: dashDivisions(s.divisions),
    signedIn: o.signedIn,
    myAdminTeams: dashTeams(s.myAdminTeams),
    myTeamIds: s.myTeams.map((m) => m.id),
    entries: dashEntries(s.entries),
    signup: o.signup,
    now: o.now,
  };
}

/** The one action under the event info (shared primaryAction on the page's state). */
export function primaryActionOf(s: PrimaryActionState, o: { signedIn: boolean; signup: string | null; now: Date }): PrimaryAction {
  return primaryAction(primaryActionInput(s, o));
}

// ---- Host and viewer dashboards ----------------------------------------------

/** Where the event stands for its host (an event whose status is live shows as scheduled until its first game). */
export const stageOf = (t: DashTournament, now: Date | number): HostStage => hostStage(t, now);

/** The dates an event page lists. [divisions] carry gameCount when known. */
export const keyDatesOf = (t: DashTournament, divisions: ReadonlyArray<{ gameCount?: number | null }> = []): KeyDates => keyDates(t, divisions);

/** A division's places: accepted of capacity, with the applications and waitlist behind. */
export const fillOf = (division: { id: string; maxTeams?: number }, entries: ReadonlyArray<WithId<EntryDoc>>): DivisionFill => divisionFill(division, dashEntries(entries));

/** What a team still has to do (roster and captains; no fees). */
export function checklistOf(entry: WithId<EntryDoc>, division: { minRoster?: number | null }): TeamChecklist {
  return teamChecklist({ roster: entry.roster ?? null, captainIds: entry.captainIds }, { minRoster: division.minRoster ?? null });
}

/** The host registration dashboard's numbers across all divisions. */
export const countsOf = (s: Pick<PrimaryActionState, "divisions" | "entries">): HostCounts => hostCounts(dashDivisions(s.divisions), dashEntries(s.entries));

/** Applications waiting on the host. */
export const registrationNeedsYou = (s: Pick<PrimaryActionState, "divisions" | "entries">): RegistrationNeedsYou[] =>
  needsYouRegistration(dashEntries(s.entries), dashDivisions(s.divisions));

/** The games' shape the live selectors read: the engine game plus its stored running score. */
export function dashGames(games: readonly EngineGame[], liveById?: ReadonlyMap<string, unknown>): DashGame[] {
  return games.map((g) => ({ ...g, live: liveById?.get(g.id) }));
}

/** Games that need the host (scores that differ, no score after the game's scheduled end plus 20 minutes). */
export const liveNeedsYou = (games: readonly EngineGame[], liveById: ReadonlyMap<string, unknown> | undefined, now: Date | number, gameMinutes?: number): LiveNeedsYou[] =>
  needsYouLive(dashGames(games, liveById), now, gameMinutes);

export const progressOf = (games: readonly EngineGame[]): RoundProgress => roundProgress(games);

export const todayOf = (games: readonly EngineGame[], liveById: ReadonlyMap<string, unknown> | undefined, now: Date): TodayCounts => todayCounts(dashGames(games, liveById), now);

export const activityOf = (entries: ReadonlyArray<WithId<EntryDoc>>, limit: number): ActivityRow[] => recentActivity(dashEntries(entries), limit);

export const nextGameOf = (games: readonly EngineGame[], teamId: string, now: Date | number): NextGame | null => nextGameForTeam(games, teamId, now);

export const standingsPickOf = (
  divisions: Parameters<typeof standingsPick>[0],
  viewerTeamIds: Iterable<string>,
): StandingsPick => standingsPick(divisions, [...viewerTeamIds]);

// ---- The live gate -----------------------------------------------------------

/** What the live gate reads: status, firstGameAt (newer events) and startsOn (the fallback for older ones). */
export type GateTournament = { status?: string | null; firstGameAt?: string | Date | null; startsOn?: string | Date | null };

/** The event's first game, or its first day's start for an older event (effectiveFirstGameAt). */
export const firstGameOf = (t: GateTournament): Date | null => effectiveFirstGameAt(t);

/** Whether to show the event as LIVE: its status is live and its first game's time has come. */
export const eventIsLive = (t: GateTournament, now: Date | number): boolean => isTournamentLive(t, now);

/**
 * The status to show. A "live" event before its first game shows as
 * scheduled (the date, not LIVE); any other status is its own.
 */
export function shownStatus<S extends string>(t: GateTournament & { status: S }, now: Date | number): S | "scheduled" {
  return t.status === "live" && !isTournamentLive(t, now) ? "scheduled" : t.status;
}

/** shownStatus for the HostedStatus a list card carries. */
export const shownHostedStatus = (t: GateTournament & { status: HostedStatus }, now: Date | number): HostedStatus => shownStatus(t, now);

/** What the API says (412) when a score comes before its game, or the event goes live before its first game. */
export const gameNotStartedMessage = "This game hasn't started yet.";
export const eventNotLiveMessage = "The event goes live at its first game.";

/**
 * Why a score (running, reported, confirmed or host-set) can't be entered for [g] yet, or null: it can't come before
 * the game starts (its own time, else the event's first game). The API refuses it too; this disables the control first.
 */
export const scoreBlockedReason = (g: { startsAt: Date | null }, t: GateTournament | null | undefined, now: Date | number): string | null =>
  t && !canScoreGame(g, t, now) ? gameNotStartedMessage : null;

/** Whether a game can show a running score or take one now: from its own start, or the event's first game when it has no time. */
export const gameInLiveWindow = (g: { startsAt: Date | null }, t: GateTournament, now: Date | number): boolean => inLiveWindow(g.startsAt, now, effectiveFirstGameAt(t));
