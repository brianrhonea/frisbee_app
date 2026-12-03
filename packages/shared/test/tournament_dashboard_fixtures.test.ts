// The dashboard selectors (tournament_dashboard.ts) on
// fixtures/tournament_dashboard/*.json. The Dart ports (F0) test against the
// same files. Game times in live.json are local wall-clock strings.
import { describe, expect, it } from "vitest";
import {
  divisionFill,
  hostCounts,
  hostStage,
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
  type EngineGame,
} from "../src/index.js";
import { fixture } from "./shared_fixtures.js";

// These files hold named lists of cases, not one `cases` list.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const load = (name: string): Record<string, Any[]> => fixture<never>(`tournament_dashboard/${name}.json`) as unknown as Record<string, Any[]>;
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const toGame = (g: Any): EngineGame => ({ ...g, startsAt: g.startsAt ? new Date(g.startsAt) : null });

describe("primaryAction matches the shared vectors (primary_action.json)", () => {
  const cases = load("primary_action").cases!;
  it("has every kind of action", () => {
    const kinds = new Set(cases.map((c) => c.expected.kind));
    for (const k of ["logIn", "respond", "apply", "notEligible", "reserve", "signUp", "none"]) expect(kinds.has(k)).toBe(true);
  });
  for (const c of cases) it(c.name, () => expect(primaryAction(c.input)).toEqual(c.expected));
});

describe("host stage and key dates (host_stage_dates.json)", () => {
  const f = load("host_stage_dates");
  for (const c of f.hostStage!) it(`hostStage: ${c.name}`, () => expect(hostStage(c.tournament, new Date(c.now))).toEqual(c.expected));
  for (const c of f.keyDates!) {
    it(`keyDates: ${c.name}`, () => {
      const r = keyDates(c.tournament, c.divisions);
      expect({ registrationCloses: iso(r.registrationCloses), schedulePosted: r.schedulePosted, firstGame: iso(r.firstGame) }).toEqual(c.expected);
    });
  }
});

describe("host registration numbers (host_registration.json)", () => {
  const f = load("host_registration");
  for (const c of f.divisionFill!) it(`divisionFill: ${c.name}`, () => expect(divisionFill(c.division, c.entries)).toEqual(c.expected));
  for (const c of f.teamChecklist!) it(`teamChecklist: ${c.name}`, () => expect(teamChecklist(c.entry, c.division)).toEqual(c.expected));
  for (const c of f.hostCounts!) it(`hostCounts: ${c.name}`, () => expect(hostCounts(c.divisions, c.entries)).toEqual(c.expected));
  for (const c of f.needsYouRegistration!) it(`needsYouRegistration: ${c.name}`, () => expect(needsYouRegistration(c.entries, c.divisions)).toEqual(c.expected));
  for (const c of f.recentActivity!) it(`recentActivity: ${c.name}`, () => expect(recentActivity(c.entries, c.limit)).toEqual(c.expected));
});

describe("live dashboard selectors (live.json)", () => {
  const f = load("live");
  for (const c of f.needsYouLive!) it(`needsYouLive: ${c.name}`, () => expect(needsYouLive(c.games.map(toGame), new Date(c.now), c.gameMinutes)).toEqual(c.expected));
  for (const c of f.roundProgress!) it(`roundProgress: ${c.name}`, () => expect(roundProgress(c.games.map(toGame))).toEqual(c.expected));
  for (const c of f.todayCounts!) it(`todayCounts: ${c.name}`, () => expect(todayCounts(c.games.map(toGame), new Date(c.now))).toEqual(c.expected));
  for (const c of f.nextGameForTeam!) {
    it(`nextGameForTeam: ${c.name}`, () => {
      const r = nextGameForTeam(c.games.map(toGame), c.teamId, new Date(c.now));
      expect(r ? { gameId: r.game.id, opponent: r.opponent, startsInMs: r.startsInMs } : null).toEqual(c.expected);
    });
  }
  for (const c of f.standingsPick!) {
    it(`standingsPick: ${c.name}`, () =>
      expect(standingsPick(c.divisions.map((d: Any) => ({ ...d, games: d.games.map(toGame) })), c.viewerTeamIds)).toEqual(c.expected));
  }
});

// Hand-written expectations (not generated), so the vectors can't just echo the code.
describe("primaryAction by hand", () => {
  const base = {
    tournament: { status: "registration", visibility: "public", entryType: "teams", teamEntry: false, kind: "tournament" },
    divisions: [{ id: "d1", division: "mixed" as const, level: "club" as const }],
    signedIn: true,
    myAdminTeams: [{ id: "a", name: "Sirens", division: "mixed", level: "club" }],
    entries: [] as Array<{ teamId: string; teamName: string; divisionId: string; status: "applied" }>,
    signup: null,
    now: "2026-12-01T00:00:00.000Z",
  };
  it("applies with a fitting team that hasn't entered", () => expect(primaryAction(base).kind).toBe("apply"));
  it("is not eligible with a team that fits no division, with the reason", () => {
    const a = primaryAction({ ...base, myAdminTeams: [{ id: "a", name: "Kestrel", division: "open", level: "college" }] });
    expect(a).toMatchObject({ kind: "notEligible" });
    expect(a.kind === "notEligible" && a.reasons[0]).toContain("College Open");
  });
  it("is nothing once a team has applied", () => {
    expect(primaryAction({ ...base, entries: [{ teamId: "a", teamName: "Sirens", divisionId: "d1", status: "applied" }] })).toMatchObject({ kind: "none", reason: "entered" });
  });
  it("is nothing for an invite-only event and after registration", () => {
    expect(primaryAction({ ...base, tournament: { ...base.tournament, visibility: "inviteOnly" } }).kind).toBe("none");
    expect(primaryAction({ ...base, tournament: { ...base.tournament, status: "live" } }).kind).toBe("none");
  });
  it("asks a signed-out visitor to log in only while registration is open", () => {
    expect(primaryAction({ ...base, signedIn: false }).kind).toBe("logIn");
    expect(primaryAction({ ...base, signedIn: false, tournament: { ...base.tournament, status: "finished" } }).kind).toBe("none");
  });
});

describe("selectors by hand", () => {
  it("division fill is full at capacity", () => {
    const e = (id: string, status: "accepted" | "applied") => ({ teamId: id, teamName: id, divisionId: "d", status });
    expect(divisionFill({ id: "d", maxTeams: 2 }, [e("a", "accepted"), e("b", "accepted"), e("c", "applied")])).toEqual({ accepted: 2, capacity: 2, applied: 1, waitlist: 0, full: true });
    expect(divisionFill({ id: "d", maxTeams: 3 }, [e("a", "accepted")]).full).toBe(false);
  });
  it("a host sees live only from the first game", () => {
    const t = { status: "live", firstGameAt: "2026-12-12T15:00:00.000Z", startsOn: "2026-12-12T08:00:00.000Z" };
    expect(hostStage(t, new Date("2026-12-12T14:59:59.999Z")).stage).toBe("scheduled");
    expect(hostStage(t, new Date("2026-12-12T15:00:00.000Z"))).toEqual({ stage: "live", label: "Live", index: 4 });
  });
  it("team checklist has no fee fields", () => {
    expect(Object.keys(teamChecklist({ roster: ["p"], captainIds: ["u"] }, {})).sort()).toEqual(["captains", "rosterCount", "rosterMin", "rosterReady"]);
  });
});
