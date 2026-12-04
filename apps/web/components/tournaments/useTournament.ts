"use client";
// A hosted tournament's live state for its page, as the app's
// HostedTournamentViewModel keeps it: the tournament, its divisions,
// entries, host team and the viewer's teams, the selected division's
// games, and what the viewer may do. Reads are Firestore listeners (the
// rules decide what each viewer sees); writes go through the API.
import {
  type DivisionDoc,
  type EngineGame,
  type EntryDoc,
  type EntryStatus,
  canScoreGame,
  effectiveFirstGameAt,
  engineGame,
  gamesToPlay,
  type GameDoc,
  type PublicTeamPost,
  type TournamentDoc,
} from "@stall10/shared";
import { orderBy } from "firebase/firestore";
import { useCallback, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import type { TeamDoc } from "@/components/team/TeamContext";
import { ApiError, callApi, problem } from "@/lib/client";
import { type Doc, useLiveDoc, useLiveQuery } from "@/lib/live";
import { useMyTeams } from "../useMyTeams";
import { canKeepLiveScore, type LiveControls, type RunningScore, serverLive, useLiveScores, useNow } from "./useLiveScores";

const editors = ["owner", "coach", "captain"];

/** can(team, perm) from the rules, for the viewer. */
export function canOn(team: TeamDoc | null | undefined, uid: string | undefined, perm: string): boolean {
  if (!team || !uid) return false;
  const tier = team.members?.[uid];
  if (tier && editors.includes(tier)) return true;
  return !!team.memberIds?.includes(uid) && ((team.memberPerms?.[uid] as string[] | undefined) ?? []).includes(perm);
}

export type MyTeam = Doc<TeamDoc & { division?: string; level?: string }>;

export function useTournament(id: string) {
  const { user } = useAuth();
  const uid = user?.uid;
  const live = useLiveDoc<TournamentDoc>(user ? `tournaments/${id}` : null);
  const t = live.data ?? null;
  // A hidden official host is read too: its members (staff) are the managers. A non-member is refused or finds nothing,
  // which reads as "not a manager" (the error isn't shown). A signed-out visitor reads nothing.
  const host = useLiveDoc<TeamDoc>(user && t?.hostId ? `teams/${t.hostId}` : null);
  const divRows = useLiveQuery<DivisionDoc>(user && t ? `tournaments/${id}/divisions` : null, [], id);
  const entryRows = useLiveQuery<EntryDoc>(user && t ? `tournaments/${id}/entries` : null, [], id);
  const mine = useMyTeams<TeamDoc & { division?: string; level?: string }>(uid);
  const manager = canOn(host.data, uid, "manageEvents");

  // In the tournament's order.
  const divisions = useMemo(() => {
    const byId = new Map((divRows.data ?? []).map((d) => [d.id, d]));
    return (t?.divisions ?? []).map((s) => byId.get(s.id)).filter((d): d is Doc<DivisionDoc> => !!d);
  }, [divRows.data, t?.divisions]);
  const entries = useMemo(() => [...(entryRows.data ?? [])].sort((a, b) => a.teamName.localeCompare(b.teamName)), [entryRows.data]);
  const myTeams = mine.data ?? [];

  // The viewer's division until they pick another, else the first.
  const [picked, setPicked] = useState<string | null>(null);
  const myTeamIds = useMemo(() => {
    const ids = new Set<string>();
    for (const d of divisions) for (const x of d.teams ?? []) if (uid && x.playerIds.includes(uid)) ids.add(x.id);
    for (const e of entries) if (e.status === "accepted" && myTeams.some((m) => m.id === e.id)) ids.add(e.id);
    return ids;
  }, [divisions, entries, myTeams, uid]);
  const myDivisionId = divisions.find((d) => d.seeds.some((s) => myTeamIds.has(s)) || (d.teams ?? []).some((x) => myTeamIds.has(x.id)))?.id ?? null;
  const divisionId = (picked && divisions.some((d) => d.id === picked) ? picked : null) ?? myDivisionId ?? divisions[0]?.id ?? null;
  const division = divisions.find((d) => d.id === divisionId) ?? null;

  const gameRows = useLiveQuery<GameDoc>(user && divisionId ? `tournaments/${id}/divisions/${divisionId}/games` : null, [orderBy("order")], `${divisionId}`);
  const games: EngineGame[] = useMemo(() => (gameRows.data ?? []).map((g) => engineGame(g.id, g)), [gameRows.data]);
  // Each game's stored running score (engineGame leaves it out).
  const liveById = useMemo(() => new Map((gameRows.data ?? []).map((g) => [g.id, g.live as unknown])), [gameRows.data]);
  const now = useNow();
  const liveScores = useLiveScores(user, id, divisionId, liveById);

  const entryOf = (teamId: string) => entries.find((e) => e.id === teamId) ?? null;
  const teamName = (teamId: string | null | undefined): string => {
    if (!teamId) return "TBD";
    const e = entryOf(teamId);
    if (e) return e.teamName;
    for (const d of divisions) {
      const drafted = (d.teams ?? []).find((x) => x.id === teamId);
      if (drafted) return drafted.name;
    }
    return "Team";
  };
  const myAdminTeams = myTeams.filter((m) => (m.kind ?? "team") === "team" && canOn(m, uid, "manageTeam"));
  const myEntries = entries.filter((e) => myAdminTeams.some((m) => m.id === e.id));
  /** Teams of the selected division whose captain the viewer is. */
  const captainOf = new Set(Object.entries(division?.captains ?? {}).filter(([, l]) => uid && l.includes(uid)).map(([k]) => k));
  /** [g]'s running score if it's being played: what the viewer just set, else the server's while it's fresh. */
  const liveOf = (g: EngineGame): RunningScore | null => {
    if (g.status !== "scheduled") return null;
    // Nothing is running before the game starts (its own time, else the event's first game).
    if (t && !canScoreGame(g, t, now)) return null;
    return liveScores.pending.get(g.id) ?? serverLive(g, liveById.get(g.id), now);
  };
  const liveControls: LiveControls = liveScores;

  return {
    id,
    uid,
    user,
    /** A signed-out visitor's read-only page (publicTournamentState); members' pages are live. */
    visitor: false,
    /** Where a visitor's sign-up returns to. */
    visitorNext: null as string | null,
    /** A visitor's News tab: the host's public posts about this event (members read them live). */
    publicNews: null as PublicTeamPost[] | null,
    loaded: live.data !== undefined || !!live.error,
    /** The entries and the viewer's teams are in too (what a page that decides once needs). */
    entriesLoaded: entryRows.data !== undefined && mine.data !== undefined && divRows.data !== undefined,
    error: live.error,
    t,
    manager,
    host: host.data ?? null,
    divisions,
    division,
    /** Null when there are no divisions yet. */
    divisionId: divisionId as string | null,
    selectDivision: setPicked as (divisionId: string | null) => void,
    entries,
    entryOf,
    entriesIn: (div: string, status?: EntryStatus) => entries.filter((e) => e.divisionId === div && (!status || e.status === status)),
    entriesWith: (status: EntryStatus) => entries.filter((e) => e.status === status),
    myTeams,
    myAdminTeams,
    myEntries,
    myTeamIds,
    myDivisionId,
    /** Admin teams that haven't entered yet (or withdrew). */
    teamsToEnter: myAdminTeams.filter((m) => !entries.some((e) => e.id === m.id && e.status !== "withdrawn")),
    /** The viewer's team that's entered here, if any. */
    myActiveEntry: entries.find((e) => myTeams.some((m) => m.id === e.id) && ["applied", "accepted", "waitlisted"].includes(e.status)) ?? null,
    games,
    gamesLoaded: gameRows.data !== undefined,
    published: games.length > 0,
    teamName,
    captainOf,
    myUpcoming: gamesToPlay(games).filter((g) => captainOf.has(g.teamA ?? "") || captainOf.has(g.teamB ?? "")),
    liveOf,
    /** Each game's stored running score, by game id (what the dashboards' selectors read). */
    liveById: liveById as ReadonlyMap<string, unknown>,
    /** The selected division's games being played now, in schedule order. */
    liveGames: games.filter((g) => liveOf(g) !== null),
    canKeepLive: (g: EngineGame) => canKeepLiveScore({ signedIn: !!user, status: t?.status, manager, captainOf, g, now, fallbackStart: t ? effectiveFirstGameAt(t) : null }),
    live: liveControls,
  };
}

export type TournamentState = ReturnType<typeof useTournament>;

/**
 * Calls the API with a busy flag and the error to show. A call made while another is in flight is ignored (a
 * synchronous check, so two clicks in one frame make one request). With [keepBusy] a success leaves `busy` set
 * (and further calls ignored) for the caller that navigates next, until it calls `release`. A create sent with a
 * client id passes [replayAs]: the API's 409 `already_exists` then means an earlier try landed, a success with that value.
 */
export function useAction() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const release = useCallback(() => {
    inFlight.current = false;
    setBusy(false);
  }, []);
  async function run<T = void>(
    path: string,
    method: string,
    body?: unknown,
    options?: { keepBusy?: boolean; replayAs?: T },
  ): Promise<{ ok: true; value: T } | { ok: false }> {
    if (!user || inFlight.current) return { ok: false };
    inFlight.current = true;
    setBusy(true);
    setError(null);
    let keep = false;
    try {
      const value = await callApi<T>(user, path, { method, body });
      keep = options?.keepBusy === true;
      return { ok: true, value };
    } catch (e) {
      if (options?.replayAs !== undefined && e instanceof ApiError && e.status === 409 && e.code === "already_exists") {
        keep = options.keepBusy === true;
        return { ok: true, value: options.replayAs };
      }
      setError(problem(e));
      return { ok: false };
    } finally {
      if (!keep) release();
    }
  }
  return { busy, error, setError, run, release };
}

export const tournamentPath = (id: string) => `/v1/tournaments/${encodeURIComponent(id)}`;
export const divisionPath = (id: string, div: string) => `${tournamentPath(id)}/divisions/${encodeURIComponent(div)}`;
