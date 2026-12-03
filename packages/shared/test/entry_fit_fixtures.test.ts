// Entry fit (entryFitProblem, fittingDivision, eventFitProblem in
// tournaments.ts) against the app's port (hosted_tournament.dart), on
// fixtures/entry_fit (checked by
// apps/mobile/test/shared_fixtures/entry_fit_fixtures_test.dart).
import { describe, expect, it } from "vitest";
import { entryFitProblem, eventFitProblem, eventLevelProblem, eventLevels, fittingDivision, leagueFitProblem, notEligibleLabel, type CompetitionLevel, type Division, type FitTeam } from "../src/index.js";
import { fixture } from "./shared_fixtures.js";

type D = { division: Division; level: CompetitionLevel };
type Case =
  | { kind: string; team: FitTeam; divisionDoc: D; problem: string | null }
  | { kind: string; team: FitTeam; divisions: D[]; fits: D | null; eventProblem: string | null }
  | { notEligibleLabel: string };

describe("entry fit matches the app (fixtures/entry_fit/cases.json)", () => {
  const cases = fixture<Case>("entry_fit/cases.json").cases;
  it("gives the same reason for each team and division", () => {
    for (const c of cases) if ("divisionDoc" in c) expect(entryFitProblem(c.team, c.divisionDoc, c.kind)).toBe(c.problem);
  });
  it("picks the same division and event-level reason", () => {
    for (const c of cases) {
      if (!("divisions" in c)) continue;
      expect(fittingDivision(c.team, c.divisions, c.kind)).toEqual(c.fits);
      expect(eventFitProblem(c.team, c.divisions, c.kind)).toBe(c.eventProblem);
    }
  });
  it("labels a team that can't enter the same way", () => {
    for (const c of cases) if ("notEligibleLabel" in c) expect(notEligibleLabel).toBe(c.notEligibleLabel);
  });
});

describe("eventLevels", () => {
  it("keeps a player-signup league at the League or Youth level", () => {
    expect(eventLevels("league", "players")).toEqual(["league", "youth"]);
    expect(eventLevelProblem("league", "players", "club")).not.toBeNull();
    expect(eventLevelProblem("league", "players", "league")).toBeNull();
    expect(eventLevelProblem("league", "players", "youth")).toBeNull();
  });
  it("lets other events use any level", () => {
    expect(eventLevelProblem("league", "teams", "club")).toBeNull();
    expect(eventLevelProblem("tournament", "players", "college")).toBeNull();
    expect(eventLevels("tournament", "teams")).toHaveLength(5);
  });
});

describe("entryFitProblem", () => {
  const sirens = { name: "Sirens", division: "women", level: "college" };
  it("takes a College Women team only into College Women", () => {
    expect(entryFitProblem(sirens, { division: "women", level: "college" }, "tournament")).toBeNull();
    expect(entryFitProblem(sirens, { division: "women", level: "club" }, "tournament")).toContain("Club teams");
    expect(entryFitProblem(sirens, { division: "mixed", level: "college" }, "tournament")).toContain("Mixed teams");
  });
  it("lets a League-level division take any level, in leagues only", () => {
    expect(entryFitProblem(sirens, { division: "women", level: "league" }, "league")).toBeNull();
    expect(entryFitProblem(sirens, { division: "women", level: "league" }, "tournament")).toContain("League teams");
    expect(leagueFitProblem(sirens, { division: "women", level: "league" })).toBeNull();
  });
  it("reads a team with no division or level as Club Mixed", () => {
    expect(entryFitProblem({ name: "Old" }, { division: "mixed", level: "club" }, "tournament")).toBeNull();
    expect(entryFitProblem({ name: "Old", division: null, level: null }, { division: "mixed", level: "college" }, "tournament")).not.toBeNull();
  });
  it("names the team's own division when nothing fits", () => {
    expect(eventFitProblem(sirens, [{ division: "mixed", level: "club" }, { division: "open", level: "club" }], "tournament")).toBe(
      "College Women · this event has Club Mixed, Club Open",
    );
    expect(eventFitProblem(sirens, [], "tournament")).toBeNull();
  });
});
