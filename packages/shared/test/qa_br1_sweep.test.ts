// QA (BR1), independent of the lane's fixture: sweep a wider range than the fixture (4 to 40 teams, 2 to 6 pools, both
// pool formats) and check the properties that matter, then brute-force the leftovers to prove that any same-pool
// first-round game that remains really could not be avoided.
import { describe, expect, it } from "vitest";
import { engineSettings, scheduleFor } from "../src/index.js";

type Src = { type: string; pool?: string; rank?: number } | null;
const settings = (format: string, pools: number) =>
  engineSettings({ format, poolCount: pools, gameMinutes: 40, breakMinutes: 5, fields: 4, startsAt: "2026-07-10T17:00:00.000", laterDays: ["2026-07-11T08:00:00.000", "2026-07-12T09:00:00.000"] });
const name = (team: string | null, s: Src) => (s?.type === "pool" ? `${s.pool}${s.rank}` : (team as string));

function first(n: number, format: string, pools: number) {
  const teams = Array.from({ length: n }, (_, i) => `t${i + 1}`);
  const games = scheduleFor(teams, settings(format, pools)).games.filter((g) => g.stage !== "pool");
  const r1 = games.filter((g) => g.round === 1).map((g) => [name(g.teamA, g.sourceA), name(g.teamB, g.sourceB)] as [string, string]);
  const bye: string[] = [];
  for (const g of games.filter((x) => x.round !== 1)) {
    if (g.teamA != null || g.sourceA?.type === "pool") bye.push(name(g.teamA, g.sourceA));
    if (g.teamB != null || g.sourceB?.type === "pool") bye.push(name(g.teamB, g.sourceB));
  }
  return { r1, bye };
}
const pool = (s: string) => s[0];
const rank = (s: string) => Number(s.slice(1));

/** Can the playing teams be paired up (any pairing, byes fixed) with no pool-mates? Only if no pool is over half. */
function avoidable(players: string[]) {
  const per = new Map<string, number>();
  for (const p of players) per.set(pool(p), (per.get(pool(p)) ?? 0) + 1);
  return [...per.values()].every((k) => k * 2 <= players.length);
}

describe("BR1 sweep: 4-40 teams, 2-6 pools", () => {
  for (const format of ["poolsSingleElim", "poolsPlacement"]) {
    for (let pools = 2; pools <= 6; pools++) {
      it(`${format}, ${pools} pools: no avoidable pool rematch in round 1, every team once, byes to the best finishers`, () => {
        const bad: string[] = [];
        for (let n = Math.max(4, pools * 2); n <= 40; n++) {
          let out;
          try {
            out = first(n, format, pools);
          } catch (e) {
            bad.push(`${n} teams threw ${(e as Error).message}`);
            continue;
          }
          const players = out.r1.flat();
          const all = [...players, ...out.bye];
          if (new Set(all).size !== all.length || all.length !== n) bad.push(`${n}: ${all.length} slots, ${new Set(all).size} unique`);
          if (out.bye.length && players.length && Math.max(...out.bye.map(rank)) > Math.min(...players.map(rank))) bad.push(`${n}: a bye went to a worse finisher`);
          const same = out.r1.filter(([a, b]) => pool(a) === pool(b));
          // If any arrangement of the playing seeds could avoid it, it must have been avoided.
          if (same.length && avoidable(players)) bad.push(`${n} teams: ${same.map((g) => g.join(" v ")).join(", ")} avoidable but not avoided (round 1: ${out.r1.map((g) => g.join(" v ")).join(" | ")})`);
        }
        expect(bad).toEqual([]);
      });
    }
  }
});
