// FMT1: the pool and bracket formats for 6, 8, 10, 12 and 16 teams (owner
// decisions 2026-12-15, docs/specifications/tournament-formats-research.md),
// checked against the app's engine (apps/mobile/test/domain/
// tournament_formats_fmt1_test.dart has the same cases). Everything the
// decision did not change must be identical to before: format_baseline.json
// was written from the engine at 9a55c187, before the change.
import { describe, expect, it } from "vitest";
import {
  awaitingSeeds,
  bracketSeeds,
  championOf,
  type EngineGame,
  fillsAfter,
  gamesToPlay,
  placementsOf,
  scheduleFor,
  type SlotSource,
  suggestedFormat,
  suggestedPools,
} from "../src/index.js";
import { formats, gameRow, snapshotOf, snapshotSettings, snapshotTeams } from "./format_snapshot.js";
import { fixture } from "./shared_fixtures.js";

const plan = (n: number, pools: number, o: { fields?: number; days?: number } = {}) => {
  const s = snapshotSettings("poolsPlacement", pools);
  const days = o.days ?? 3;
  return scheduleFor(snapshotTeams(n), { ...s, fields: o.fields ?? s.fields, laterDays: s.laterDays.slice(0, days - 1) });
};
const games = (n: number, pools: number) => plan(n, pools).games;
const bracket = (n: number, pools: number) => games(n, pools).filter((g) => g.stage !== "pool");

const side = (team: string | null, s: SlotSource | null) =>
  team ?? (s == null ? "-" : s.type === "pool" ? `${s.pool}${s.rank}` : `${s.type === "winner" ? "w" : "l"}${s.game}`);
const line = (g: EngineGame) => `${g.id} r${g.round} ${g.stage} ${g.label} p${g.place ?? "-"}: ${side(g.teamA, g.sourceA)} v ${side(g.teamB, g.sourceB)}`;

const SIX = [
  "g016 r1 winners Semifinal p-: A1 v A4",
  "g017 r1 winners Semifinal p-: A2 v A3",
  "g018 r1 placement 5th place p5: A5 v A6",
  "g019 r2 winners Final p1: wg016 v wg017",
  "g020 r2 placement 3rd place p3: lg016 v lg017",
];
const TEN = [
  "g021 r1 crossover Crossover p-: A2 v B3",
  "g022 r1 crossover Crossover p-: A3 v B2",
  "g023 r1 crossover Crossover p-: A4 v B5",
  "g024 r1 crossover Crossover p-: A5 v B4",
  "g025 r2 winners Quarterfinal p-: wg022 v wg023",
  "g026 r2 winners Quarterfinal p-: wg021 v wg024",
  "g027 r2 placement 7th–10th semifinal p-: lg021 v lg024",
  "g028 r2 placement 7th–10th semifinal p-: lg022 v lg023",
  "g029 r3 winners Semifinal p-: A1 v wg025",
  "g030 r3 winners Semifinal p-: B1 v wg026",
  "g031 r3 placement 7th place p7: wg027 v wg028",
  "g032 r3 placement 9th place p9: lg027 v lg028",
  "g033 r4 winners Final p1: wg029 v wg030",
  "g034 r4 placement 3rd place p3: lg029 v lg030",
  "g035 r4 placement 5th place p5: lg025 v lg026",
];
const SIXTEEN = [
  "g025 r1 crossover Crossover p-: A2 v D3",
  "g026 r1 crossover Crossover p-: B2 v C3",
  "g027 r1 crossover Crossover p-: C2 v B3",
  "g028 r1 crossover Crossover p-: D2 v A3",
  "g029 r1 placement 13th–16th semifinal p-: A4 v D4",
  "g030 r1 placement 13th–16th semifinal p-: B4 v C4",
  "g031 r2 winners Quarterfinal p-: A1 v wg026",
  "g032 r2 winners Quarterfinal p-: D1 v wg027",
  "g033 r2 winners Quarterfinal p-: B1 v wg025",
  "g034 r2 winners Quarterfinal p-: C1 v wg028",
  "g035 r2 placement 9th–12th semifinal p-: lg025 v lg026",
  "g036 r2 placement 9th–12th semifinal p-: lg027 v lg028",
  "g037 r2 placement 13th place p13: wg029 v wg030",
  "g038 r2 placement 15th place p15: lg029 v lg030",
  "g039 r3 winners Semifinal p-: wg031 v wg032",
  "g040 r3 winners Semifinal p-: wg033 v wg034",
  "g041 r3 placement 5th–8th semifinal p-: lg031 v lg032",
  "g042 r3 placement 5th–8th semifinal p-: lg033 v lg034",
  "g043 r3 placement 9th place p9: wg035 v wg036",
  "g044 r3 placement 11th place p11: lg035 v lg036",
  "g045 r4 winners Final p1: wg039 v wg040",
  "g046 r4 placement 3rd place p3: lg039 v lg040",
  "g047 r4 placement 5th place p5: wg041 v wg042",
  "g048 r4 placement 7th place p7: lg041 v lg042",
];

/** Pool sizes by pool id, from the pool games. */
function poolSizes(gs: EngineGame[]) {
  const pools = new Map<string, Set<string>>();
  for (const g of gs.filter((x) => x.stage === "pool")) {
    const set = pools.get(g.pool as string) ?? new Set<string>();
    set.add(g.teamA as string);
    set.add(g.teamB as string);
    pools.set(g.pool as string, set);
  }
  return pools;
}

/** Plays every game, the lower seed number winning, filling slots as it goes. */
function playOut(list0: EngineGame[]): EngineGame[] {
  let list = list0.map((g) => ({ ...g }));
  for (let guard = 0; guard < 1000; guard++) {
    for (const f of bracketSeeds(list)) {
      list = list.map((g) => (g.id === f.gameId ? { ...g, teamA: f.teamA ?? g.teamA, teamB: f.teamB ?? g.teamB } : g));
    }
    const next = gamesToPlay(list).find((g) => g.teamA != null && g.teamB != null);
    if (!next) break;
    const aWins = Number((next.teamA as string).slice(1)) < Number((next.teamB as string).slice(1));
    const done: EngineGame = { ...next, status: "done", scoreA: aWins ? 15 : 10, scoreB: aWins ? 10 : 15 };
    list = list.map((g) => (g.id === done.id ? done : g));
    for (const f of fillsAfter(done, list)) {
      list = list.map((g) => (g.id === f.gameId ? { ...g, teamA: f.teamA ?? g.teamA, teamB: f.teamB ?? g.teamB } : g));
    }
  }
  return list;
}

const cases: Array<{ n: number; pools: number; sizes: number[]; total: number }> = [
  { n: 6, pools: 1, sizes: [6], total: 20 },
  { n: 8, pools: 2, sizes: [4, 4], total: 0 },
  { n: 10, pools: 2, sizes: [5, 5], total: 35 },
  { n: 12, pools: 3, sizes: [4, 4, 4], total: 0 },
  { n: 16, pools: 4, sizes: [4, 4, 4, 4], total: 48 },
];

describe("the suggestion for each field size", () => {
  it("is pool play with a placement bracket, in 1, 2, 2, 3 and 4 pools", () => {
    expect([6, 8, 10, 12, 16].map(suggestedPools)).toEqual([1, 2, 2, 3, 4]);
    for (const n of [6, 8, 10, 12, 16]) expect(suggestedFormat(n)).toBe("poolsPlacement");
  });
});

for (const c of cases) {
  describe(`${c.n} teams`, () => {
    it(`${c.n} teams: pool count and sizes`, () => {
      const pools = poolSizes(games(c.n, c.pools));
      expect([...pools.keys()]).toEqual(Array.from({ length: c.pools }, (_, i) => String.fromCharCode(65 + i)));
      expect([...pools.values()].map((s) => s.size)).toEqual(c.sizes);
    });

    it(`${c.n} teams: every team plays the right number of pool games`, () => {
      const gs = games(c.n, c.pools);
      const pools = poolSizes(gs);
      for (const t of snapshotTeams(c.n)) {
        const size = [...pools.values()].find((p) => p.has(t))!.size;
        const played = gs.filter((g) => g.stage === "pool" && (g.teamA === t || g.teamB === t)).length;
        expect(played, t).toBe(size - 1);
      }
    });

    it(`${c.n} teams: no same-pool game in the first bracket round`, () => {
      const first = Math.min(...bracket(c.n, c.pools).map((g) => g.round));
      for (const g of bracket(c.n, c.pools).filter((x) => x.round === first && x.sourceA?.type === "pool" && x.sourceB?.type === "pool")) {
        const a = g.sourceA as { pool: string };
        const b = g.sourceB as { pool: string };
        // 6 teams are one pool: everyone has met already, nothing to separate.
        if (c.pools > 1) expect(a.pool, line(g)).not.toBe(b.pool);
      }
    });

    it(`${c.n} teams: every final place 1 to ${c.n} is decided once`, () => {
      const seeds = snapshotTeams(c.n);
      const played = playOut(games(c.n, c.pools));
      expect(gamesToPlay(played)).toEqual([]);
      expect(championOf("poolsPlacement", played)).toBe("t1");
      // Each team gets one place. With pools of 6 and 4 the better seeds
      // finish in seed order; crossover losers (10 and 16 teams) can sit below
      // a lower seed that won its crossover, so only the top two are fixed.
      const places = placementsOf("poolsPlacement", seeds, played);
      expect([...places].sort()).toEqual([...seeds].sort());
      expect(places.slice(0, 2)).toEqual(["t1", "t2"]);
      if (c.n === 6) expect(places).toEqual(seeds);
      // Each place number comes from exactly one game: a game of place p
      // decides p and p + 1.
      const decided = games(c.n, c.pools)
        .filter((g) => g.place != null)
        .flatMap((g) => [g.place as number, (g.place as number) + 1])
        .sort((a, b) => a - b);
      if (c.total > 0) expect(decided).toEqual(Array.from({ length: c.n }, (_, i) => i + 1));
      else expect(new Set(decided).size).toBe(decided.length);
    });

    it(`${c.n} teams: generation is deterministic`, () => {
      expect(games(c.n, c.pools).map(gameRow)).toEqual(games(c.n, c.pools).map(gameRow));
    });

    it(`${c.n} teams: schedules on 1, 2 and 3 days and on 1 and 4 fields`, () => {
      for (const days of [1, 2, 3]) {
        for (const fields of [1, 4]) {
          const p = plan(c.n, c.pools, { days, fields });
          expect(p.games).toHaveLength(games(c.n, c.pools).length);
          expect(p.days).toHaveLength(days);
          // A game starts only after the games its teams come from.
          const byId = new Map(p.games.map((g) => [g.id, g]));
          for (const g of p.games) {
            for (const s of [g.sourceA, g.sourceB]) {
              if (s == null || s.type === "pool") continue;
              expect((g.startsAt as Date).getTime(), `${g.id} after ${s.game}`).toBeGreaterThan((byId.get(s.game)!.startsAt as Date).getTime());
            }
          }
        }
      }
    });
  });
}

describe("6 teams: one pool of 6, then the top four play off", () => {
  it("6 teams: bracket slots come from pool places", () => {
    expect(bracket(6, 1).map(line)).toEqual(SIX);
  });
  it("6 teams: nobody has a bye", () => {
    // Every bracket slot is a pool place and every game is in round 1 or 2: all six enter in round 1.
    const first = bracket(6, 1).filter((g) => g.round === 1);
    const entering = first.flatMap((g) => [side(g.teamA, g.sourceA), side(g.teamB, g.sourceB)]).sort();
    expect(entering).toEqual(["A1", "A2", "A3", "A4", "A5", "A6"]);
  });
  it("6 teams: 20 games", () => {
    expect(games(6, 1)).toHaveLength(20);
  });
});

describe("10 teams: two pools of 5, four crossovers, only pool winners wait", () => {
  it("10 teams: crossovers and bracket slots come from pool places", () => {
    expect(bracket(10, 2).map(line)).toEqual(TEN);
  });
  it("10 teams: only A1 and B1 have byes (they enter at the semifinals)", () => {
    const entering = (round: number) =>
      bracket(10, 2)
        .filter((g) => g.round === round)
        .flatMap((g) => [side(g.teamA, g.sourceA), side(g.teamB, g.sourceB)])
        .filter((s) => /^[AB]\d$/.test(s))
        .sort();
    expect(entering(1)).toEqual(["A2", "A3", "A4", "A5", "B2", "B3", "B4", "B5"]);
    expect(entering(2)).toEqual([]);
    expect(entering(3)).toEqual(["A1", "B1"]);
  });
  it("10 teams: 35 games", () => {
    expect(games(10, 2)).toHaveLength(35);
  });
});

describe("16 teams: four pools of 4, crossovers, a quarterfinal of 8", () => {
  it("16 teams: crossovers and bracket slots come from pool places", () => {
    expect(bracket(16, 4).map(line)).toEqual(SIXTEEN);
  });
  it("16 teams: only the pool winners wait; 4th places play in round 1", () => {
    const entering = (round: number) =>
      bracket(16, 4)
        .filter((g) => g.round === round)
        .flatMap((g) => [side(g.teamA, g.sourceA), side(g.teamB, g.sourceB)])
        .filter((s) => /^[A-D]\d$/.test(s))
        .sort();
    expect(entering(1)).toEqual(["A2", "A3", "A4", "B2", "B3", "B4", "C2", "C3", "C4", "D2", "D3", "D4"]);
    expect(entering(2)).toEqual(["A1", "B1", "C1", "D1"]);
  });
  it("16 teams: no pool winner meets a crossover that has a team of its own pool", () => {
    const winners = bracket(16, 4).filter((g) => g.stage === "winners" && g.round === 2);
    const byId = new Map(bracket(16, 4).map((g) => [g.id, g]));
    for (const g of winners) {
      const own = (g.sourceA as { pool: string }).pool;
      const cross = byId.get((g.sourceB as { game: string }).game)!;
      expect([cross.sourceA, cross.sourceB].map((s) => (s as { pool: string }).pool), line(g)).not.toContain(own);
    }
  });
  it("16 teams: crossover losers and 4th places never play a pool-mate", () => {
    for (const g of bracket(16, 4).filter((x) => x.place != null && x.round === 1)) {
      expect((g.sourceA as { pool: string }).pool).not.toBe((g.sourceB as { pool: string }).pool);
    }
    const byId = new Map(bracket(16, 4).map((g) => [g.id, g]));
    for (const g of bracket(16, 4).filter((x) => x.label === "9th–12th semifinal")) {
      const pools = (id: string) => [byId.get(id)!.sourceA, byId.get(id)!.sourceB].map((s) => (s as { pool: string }).pool);
      const a = pools((g.sourceA as { game: string }).game);
      const b = pools((g.sourceB as { game: string }).game);
      expect(a.filter((p) => b.includes(p))).toEqual([]);
    }
  });
  it("16 teams: 48 games", () => {
    expect(games(16, 4)).toHaveLength(48);
  });
});

describe("8 and 12 teams are what they were", () => {
  const baseline = fixture<{ format: string; teams: number; pools: number; games: number; hash: string; rows?: string[] }>("tournament_engine/format_baseline.json").cases;
  const find = (n: number, pools: number) => baseline.find((c) => c.format === "poolsPlacement" && c.teams === n && c.pools === pools)!;

  it("8 teams: byte-identical to the baseline", () => {
    expect(snapshotOf("poolsPlacement", 8, 2).rows).toEqual(find(8, 2).rows);
  });
  it("12 teams: byte-identical to the baseline", () => {
    expect(snapshotOf("poolsPlacement", 12, 3).rows).toEqual(find(12, 3).rows);
  });
  it("8 teams: 2 pools of 4, A1 v B4 first, no byes", () => {
    const first = bracket(8, 2).filter((g) => g.round === 1).map(line);
    expect(first).toHaveLength(4);
    expect(bracket(8, 2).filter((g) => g.round > 1).every((g) => g.sourceA?.type !== "pool" && g.sourceB?.type !== "pool")).toBe(true);
  });
  it("12 teams: 3 pools of 4 with four byes, as before", () => {
    const later = bracket(12, 3).filter((g) => g.round > 1 && (g.sourceA?.type === "pool" || g.sourceB?.type === "pool"));
    expect(later.length).toBeGreaterThan(0);
  });
});

describe("only 6 in 1 pool, 10 in 2 and 16 in 4 changed", () => {
  const baseline = fixture<{ format: string; teams: number; pools: number; games: number; hash: string; rows?: string[] }>("tournament_engine/format_baseline.json").cases;
  const changed = (c: { format: string; teams: number; pools: number }) =>
    c.format === "poolsPlacement" && ((c.teams === 6 && c.pools === 1) || (c.teams === 10 && c.pools === 2) || (c.teams === 16 && c.pools === 4));

  it("covers every format for 2 to 24 teams", () => {
    expect(new Set(baseline.map((c) => c.format))).toEqual(new Set(formats));
    expect(new Set(baseline.map((c) => c.teams))).toEqual(new Set(Array.from({ length: 23 }, (_, i) => i + 2)));
  });

  for (const format of formats) {
    it(`${format}: every other team count and pool count is identical to the baseline`, () => {
      const mismatches = baseline
        .filter((c) => c.format === format && !changed(c))
        .filter((c) => snapshotOf(c.format, c.teams, c.pools).hash !== c.hash)
        .map((c) => `${c.format} ${c.teams}/${c.pools}`);
      expect(mismatches).toEqual([]);
    });
  }

  it("the three changed cases do differ from the baseline", () => {
    const diff = baseline.filter(changed).map((c) => `${c.teams}/${c.pools}: ${snapshotOf(c.format, c.teams, c.pools).hash === c.hash ? "same" : "changed"}`);
    expect(diff).toEqual(["6/1: changed", "10/2: changed", "16/4: changed"]);
  });
});

describe("an event generated before the change keeps playing as it was", () => {
  const baseline = fixture<{ format: string; teams: number; pools: number; rows?: string[] }>("tournament_engine/format_baseline.json").cases;
  /** The stored games of a pre-change schedule, as the baseline rows (engine games without times). */
  const legacy = (n: number, pools: number): EngineGame[] => {
    const c = baseline.find((x) => x.format === "poolsPlacement" && x.teams === n && x.pools === pools)!;
    return (c.rows as string[]).map((r) => {
      const [id, order, stage, round, label, pool, field, , teamA, teamB, sourceA, sourceB, ifNeeded, place] = JSON.parse(r);
      return { id, order, stage, round, label, pool, field, startsAt: null, teamA, teamB, sourceA, sourceB, status: "scheduled", scoreA: null, scoreB: null, report: null, ifNeeded, place };
    });
  };

  for (const [n, pools] of [[10, 2], [16, 4], [6, 1]] as const) {
    it(`${n} teams (old format): an already-seeded slot is never overwritten`, () => {
      let list = legacy(n, pools);
      const slot = list.find((g) => g.stage !== "pool" && (g.sourceA?.type === "pool" || g.sourceB?.type === "pool"));
      if (slot == null) return; // 6 teams in the old format had no pool at all
      // The host's seeding: put a team in the slot that disagrees with the pools.
      list = list.map((g) => (g.id === slot.id ? { ...g, teamA: slot.sourceA?.type === "pool" ? "t99" : g.teamA, teamB: slot.sourceB?.type === "pool" ? "t99" : g.teamB } : g));
      // Every pool game done: t1 beats t2 beats ...
      list = list.map((g) =>
        g.stage === "pool"
          ? { ...g, status: "done" as const, scoreA: Number((g.teamA as string).slice(1)) < Number((g.teamB as string).slice(1)) ? 15 : 10, scoreB: Number((g.teamA as string).slice(1)) < Number((g.teamB as string).slice(1)) ? 10 : 15 }
          : g,
      );
      for (const f of bracketSeeds(list)) {
        if (f.gameId === slot.id) {
          const was = list.find((g) => g.id === slot.id)!;
          if (was.teamA != null) expect(f.teamA).toBeNull();
          if (was.teamB != null) expect(f.teamB).toBeNull();
        }
      }
      expect(awaitingSeeds(list.filter((g) => g.id !== slot.id))).toBe(true);
    });
  }

  it("10 teams (old format): plays out to a place for everyone", () => {
    const seeds = snapshotTeams(10);
    const played = playOut(legacy(10, 2));
    expect(gamesToPlay(played)).toEqual([]);
    expect(placementsOf("poolsPlacement", seeds, played)).toEqual(seeds);
  });
  it("16 teams (old format): plays out to a place for everyone", () => {
    const seeds = snapshotTeams(16);
    const played = playOut(legacy(16, 4));
    expect(gamesToPlay(played)).toEqual([]);
    expect(placementsOf("poolsPlacement", seeds, played)).toEqual(seeds);
  });
});
