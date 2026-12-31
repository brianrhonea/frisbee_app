// The first bracket round after pool play (BR1: no same-pool pairings when
// they can be avoided): the TypeScript engine against the vectors in
// fixtures/tournament_engine/pool_brackets.json, written by
// apps/mobile/test/shared_fixtures/tournament_pool_brackets_fixtures_test.dart,
// plus the rules every pairing must keep.
import { describe, expect, it } from "vitest";
import { engineSettings, scheduleFor } from "../src/index.js";
import { fixture } from "./shared_fixtures.js";

interface Case {
  format: string;
  teams: number;
  pools: number;
  firstRound: string[];
  byes: string[];
}

const settings = (format: string, pools: number) =>
  engineSettings({
    format,
    poolCount: pools,
    gameMinutes: 40,
    breakMinutes: 5,
    fields: 4,
    startsAt: "2026-07-10T17:00:00.000",
    laterDays: ["2026-07-11T08:00:00.000", "2026-07-12T09:00:00.000"],
  });

type Side = { team: string | null; source: { type: string; pool?: string; rank?: number } | null };
const slot = (team: string | null, source: Side["source"]) => (source?.type === "pool" ? `${source.pool}${source.rank}` : (team as string));

function bracket(n: number, format: string, pools: number) {
  const teams = Array.from({ length: n }, (_, i) => `t${i + 1}`);
  const games = scheduleFor(teams, settings(format, pools)).games.filter((g) => g.stage !== "pool");
  const firstRound = games.filter((g) => g.round === 1).map((g) => `${slot(g.teamA, g.sourceA)} v ${slot(g.teamB, g.sourceB)}`);
  const byes: string[] = [];
  for (const g of games.filter((x) => x.round !== 1)) {
    if (g.teamA != null || g.sourceA?.type === "pool") byes.push(slot(g.teamA, g.sourceA));
    if (g.teamB != null || g.sourceB?.type === "pool") byes.push(slot(g.teamB, g.sourceB));
  }
  return { firstRound, byes };
}

const cases = fixture<Case>("tournament_engine/pool_brackets.json").cases;

describe("first-round pairings after pool play", () => {
  it("covers 6 to 24 teams in 1 to 4 pools", () => {
    expect(new Set(cases.map((c) => c.teams))).toEqual(new Set(Array.from({ length: 19 }, (_, i) => i + 6)));
    expect(new Set(cases.map((c) => c.pools))).toEqual(new Set([1, 2, 3, 4]));
  });

  for (const c of cases) {
    it(`${c.format}, ${c.teams} teams in ${c.pools} pools`, () => {
      const out = bracket(c.teams, c.format, c.pools);
      // The app's engine is the reference: same pairings, same byes.
      expect(out).toEqual({ firstRound: c.firstRound, byes: c.byes });
      // Every team exactly once: playing in round 1 or waiting with a bye.
      const playing = out.firstRound.flatMap((g) => g.split(" v "));
      const all = [...playing, ...out.byes];
      expect(new Set(all).size).toBe(all.length);
      expect(all.length).toBe(c.teams);
      if (c.pools > 1) {
        // Byes go to the best finishers.
        const place = (s: string) => Number(s.slice(1));
        if (out.byes.length > 0 && playing.length > 0) {
          expect(Math.max(...out.byes.map(place))).toBeLessThanOrEqual(Math.min(...playing.map(place)));
        }
        // Pool-mates meet in round 1 only when one pool has more than half
        // of the teams playing it (nothing can avoid that).
        const per = new Map<string, number>();
        for (const t of playing) per.set(t[0], (per.get(t[0]) ?? 0) + 1);
        if ([...per.values()].every((k) => k * 2 <= playing.length)) {
          expect(out.firstRound.filter((g) => g.split(" v ")[0][0] === g.split(" v ")[1][0])).toEqual([]);
        }
      }
    });
  }

  it("fixes the cases from the bug report", () => {
    const first = (n: number, pools: number) => bracket(n, "poolsPlacement", pools).firstRound;
    expect(first(8, 2)).toEqual(["A1 v B4", "B2 v A3", "B1 v A4", "A2 v B3"]);
    // 10 and 16 teams in 2 and 4 pools changed with FMT1 (owner decision 2026-12-15; the old pairings were
    // 10: B4 v A5, A4 v B5 and 16: a full 16-team bracket): four crossovers; for 16 also the 4th places' games.
    expect(first(10, 2)).toEqual(["A2 v B3", "A3 v B2", "A4 v B5", "A5 v B4"]);
    expect(first(12, 4)).toEqual(["C2 v B3", "B2 v C3", "D2 v A3", "A2 v D3"]);
    expect(first(16, 4)).toEqual(["A2 v D3", "B2 v C3", "C2 v B3", "D2 v A3", "A4 v D4", "B4 v C4"]);
  });

  it("keeps the pairings 12 teams in 3 pools had", () => {
    for (const format of ["poolsSingleElim", "poolsPlacement"]) {
      const out = bracket(12, format, 3);
      expect(new Set(out.firstRound)).toEqual(new Set(["B2 v A4", "A2 v B4", "B3 v C3", "A3 v C4"]));
      expect(new Set(out.byes)).toEqual(new Set(["A1", "B1", "C1", "C2"]));
    }
  });

  it("keeps a rematch a pool with most of the players cannot avoid, and does not throw", () => {
    expect(bracket(7, "poolsPlacement", 2).firstRound).toHaveLength(3);
  });
});
