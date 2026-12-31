// The web adapters (lib/tournamentDashboard.ts, W0): the website's shapes (an entry's id is its team's
// id, a division doc, an engine game) go in, the shared selectors' answers come out. Run against the
// same vectors the shared package and the app's Dart ports use (packages/shared/fixtures), so the
// adapters can't drift from the selectors, plus hand-written cases for the gate.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { EngineGame, EntryDoc } from "@stall10/shared";
import {
  activityOf,
  checklistOf,
  countsOf,
  eventIsLive,
  fillOf,
  firstGameOf,
  gameInLiveWindow,
  liveNeedsYou,
  nextGameOf,
  primaryActionOf,
  progressOf,
  registrationNeedsYou,
  shownStatus,
  stageOf,
  standingsPickOf,
  todayOf,
} from "@/lib/tournamentDashboard";

const here = dirname(fileURLToPath(import.meta.url));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const load = (path: string): Record<string, Any[]> => JSON.parse(readFileSync(resolve(here, "../../../../packages/shared/fixtures", path), "utf8"));
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const toGame = (g: Any): EngineGame => ({ ...g, startsAt: g.startsAt ? new Date(g.startsAt) : null });
/** A fixture entry (teamId) as the website holds it (the doc's id is the team's id). */
const webEntry = (e: Any): EntryDoc & { id: string } => ({ ...e, id: e.teamId });
const webDivision = (d: Any) => ({ ...d, seeds: [], captains: {}, placements: [], settings: {} as never });
const liveMap = (games: Any[]) => new Map(games.map((g) => [g.id as string, g.live as unknown]));

describe("primaryActionOf: the page's state in, the shared action out (primary_action.json)", () => {
  const cases = load("tournament_dashboard/primary_action.json").cases!;
  for (const c of cases) {
    it(c.name, () => {
      const i = c.input;
      const myAdminTeams = i.myAdminTeams.map((m: Any) => ({ ...m, kind: "team" }));
      const entries: Array<EntryDoc & { id: string }> = i.entries.map(webEntry);
      // The page's myTeams is every team the viewer is on; the vectors name them in myTeamIds (default: the admin teams).
      const myTeams = (i.myTeamIds ?? i.myAdminTeams.map((m: Any) => m.id)).map((id: string) => ({ id }));
      const got = primaryActionOf(
        { t: i.tournament, divisions: i.divisions.map(webDivision), entries, myAdminTeams, myTeams },
        { signedIn: i.signedIn, signup: i.signup, now: new Date(i.now) },
      );
      expect(got).toEqual(c.expected);
    });
  }
});

describe("stage, key dates and the host's numbers (host_stage_dates.json, host_registration.json)", () => {
  const dates = load("tournament_dashboard/host_stage_dates.json");
  for (const c of dates.hostStage!) it(`stageOf: ${c.name}`, () => expect(stageOf(c.tournament, new Date(c.now))).toEqual(c.expected));
  const reg = load("tournament_dashboard/host_registration.json");
  for (const c of reg.divisionFill!) it(`fillOf: ${c.name}`, () => expect(fillOf(c.division, c.entries.map(webEntry))).toEqual(c.expected));
  for (const c of reg.teamChecklist!) {
    it(`checklistOf: ${c.name}`, () => expect(checklistOf({ ...c.entry, id: "x", teamName: "x", divisionId: "d1", status: "accepted" }, c.division)).toEqual(c.expected));
  }
  for (const c of reg.hostCounts!) it(`countsOf: ${c.name}`, () => expect(countsOf({ divisions: c.divisions.map(webDivision), entries: c.entries.map(webEntry) })).toEqual(c.expected));
  for (const c of reg.needsYouRegistration!) {
    it(`registrationNeedsYou: ${c.name}`, () => expect(registrationNeedsYou({ divisions: c.divisions.map(webDivision), entries: c.entries.map(webEntry) })).toEqual(c.expected));
  }
  for (const c of reg.recentActivity!) it(`activityOf: ${c.name}`, () => expect(activityOf(c.entries.map(webEntry), c.limit)).toEqual(c.expected));
});

describe("live selectors on the website's games (live.json)", () => {
  const f = load("tournament_dashboard/live.json");
  for (const c of f.needsYouLive!) {
    it(`liveNeedsYou: ${c.name}`, () => expect(liveNeedsYou(c.games.map(toGame), liveMap(c.games), new Date(c.now), c.gameMinutes)).toEqual(c.expected));
  }
  for (const c of f.roundProgress!) it(`progressOf: ${c.name}`, () => expect(progressOf(c.games.map(toGame))).toEqual(c.expected));
  for (const c of f.todayCounts!) it(`todayOf: ${c.name}`, () => expect(todayOf(c.games.map(toGame), liveMap(c.games), new Date(c.now))).toEqual(c.expected));
  for (const c of f.nextGameForTeam!) {
    it(`nextGameOf: ${c.name}`, () => {
      const r = nextGameOf(c.games.map(toGame), c.teamId, new Date(c.now));
      expect(r ? { gameId: r.game.id, opponent: r.opponent, startsInMs: r.startsInMs } : null).toEqual(c.expected);
    });
  }
  for (const c of f.standingsPick!) {
    it(`standingsPickOf: ${c.name}`, () => expect(standingsPickOf(c.divisions.map((d: Any) => ({ ...d, games: d.games.map(toGame) })), new Set<string>(c.viewerTeamIds))).toEqual(c.expected));
  }
});

describe("the live gate (tournament_live_gate/cases.json)", () => {
  const f = load("tournament_live_gate/cases.json").cases as Any[];
  for (const c of f.filter((x) => x.fn === "isTournamentLive")) it(`eventIsLive: ${c.name}`, () => expect(eventIsLive(c.tournament, new Date(c.now))).toBe(c.expected));
  for (const c of f.filter((x) => x.fn === "effectiveFirstGameAt")) it(`firstGameOf: ${c.name}`, () => expect(iso(firstGameOf(c.tournament))).toBe(c.expected));
});

// The names below are the ones the app lane mirrors for the same cases.
describe("live display gating", () => {
  const first = "2027-01-09T15:00:00.000Z";
  const t = { status: "live" as const, firstGameAt: first, startsOn: "2027-01-09T05:00:00.000Z" };
  const before = new Date("2027-01-09T14:59:59.000Z");
  const at = new Date(first);

  it("before the first game a live event is not live and shows its date (scheduled)", () => {
    expect(eventIsLive(t, before)).toBe(false);
    expect(shownStatus(t, before)).toBe("scheduled");
  });
  it("at the first game a live event is live", () => {
    expect(eventIsLive(t, at)).toBe(true);
    expect(shownStatus(t, at)).toBe("live");
  });
  it("after the first game a live event is live", () => {
    expect(eventIsLive(t, new Date("2027-01-09T18:00:00.000Z"))).toBe(true);
  });
  it("a legacy event without firstGameAt falls back to startsOn", () => {
    const legacy = { status: "live" as const, startsOn: "2027-01-09T05:00:00.000Z" };
    expect(iso(firstGameOf(legacy))).toBe("2027-01-09T05:00:00.000Z");
    expect(eventIsLive(legacy, new Date("2027-01-09T04:59:00.000Z"))).toBe(false);
    expect(eventIsLive(legacy, new Date("2027-01-09T05:00:00.000Z"))).toBe(true);
  });
  it("a live event with neither firstGameAt nor startsOn is not live", () => {
    expect(eventIsLive({ status: "live" }, at)).toBe(false);
  });
  it("only a live status is gated: other statuses show as they are", () => {
    for (const status of ["draft", "registration", "seeding", "scheduled", "finished"] as const) expect(shownStatus({ status, firstGameAt: first }, before)).toBe(status);
  });
  it("an untimed game takes the live window from the event's first game", () => {
    const untimed = { startsAt: null };
    expect(gameInLiveWindow(untimed, t, before)).toBe(false);
    expect(gameInLiveWindow(untimed, t, at)).toBe(true);
    expect(gameInLiveWindow(untimed, { status: "live" }, at)).toBe(false);
  });
  it("a timed game is live from its own start, not the event's", () => {
    const g = { startsAt: new Date("2027-01-09T16:00:00.000Z") };
    expect(gameInLiveWindow(g, t, new Date("2027-01-09T15:59:00.000Z"))).toBe(false);
    expect(gameInLiveWindow(g, t, new Date("2027-01-09T16:00:00.000Z"))).toBe(true);
  });
});
