import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";

import { assertAllowedProject, classify, devProject, fmt1Applies, poolsUsed, projectArg, runCheck } from "../../scripts/check-fmt1-divisions";

const facts = (o: Partial<Parameters<typeof classify>[0]>) => ({ tournamentId: "t", divisionId: "d", teams: 10, format: "poolsPlacement", poolCount: 2, games: 0, seedsConfirmed: true, ...o });

describe("classify", () => {
  it("ignores other team counts", () => {
    for (const teams of [0, 2, 8, 12, 15, 17]) expect(classify(facts({ teams }))).toBe("other");
  });
  it("6 in 1 pool, 10 in 2 and 16 in 4 with no games get the new format", () => {
    expect(classify(facts({ teams: 6, poolCount: 1 }))).toBe("gets-new-format");
    expect(classify(facts({ teams: 10, poolCount: 2 }))).toBe("gets-new-format");
    expect(classify(facts({ teams: 16, poolCount: 4 }))).toBe("gets-new-format");
  });
  it("games already generated stay as they are", () => {
    expect(classify(facts({ teams: 16, poolCount: 4, games: 40 }))).toBe("already-generated");
  });
  it("other formats and pool counts are not changed", () => {
    expect(classify(facts({ format: "poolsSingleElim" }))).toBe("unchanged-format");
    expect(classify(facts({ teams: 16, poolCount: 2 }))).toBe("unchanged-format");
    expect(classify(facts({ teams: 10, poolCount: 3 }))).toBe("unchanged-format");
  });
  it("uses the pool count the engine uses (clamped)", () => {
    expect(poolsUsed(6, 4)).toBe(3);
    expect(poolsUsed(10, 0)).toBe(1);
    expect(fmt1Applies(6, "poolsPlacement", 0)).toBe(true);
    expect(fmt1Applies(16, "poolsPlacement", 9)).toBe(false);
  });
});

describe("guards", () => {
  it("only the dev project or an emulator", () => {
    expect(() => assertAllowedProject(devProject, undefined)).not.toThrow();
    expect(() => assertAllowedProject("some-prod-project", undefined)).toThrow();
    expect(() => assertAllowedProject(undefined, undefined)).toThrow();
    expect(projectArg(["--project", "x"])).toBe("x");
  });
});

describe("runCheck", () => {
  /** A Firestore that only reads: any write would be a missing method. */
  const fake = (divs: Record<string, unknown>[], games: number[]): Firestore =>
    ({
      collection: () => ({
        get: async () => ({
          size: 1,
          docs: [
            {
              id: "T1",
              get: () => "Spring Open",
              ref: {
                collection: () => ({
                  listDocuments: async () =>
                    divs.map((d, i) => ({
                      id: `d${i}`,
                      get: async () => ({ get: (k: string) => d[k] }),
                      collection: () => ({ count: () => ({ get: async () => ({ data: () => ({ count: games[i] }) }) }) }),
                    })),
                }),
              },
            },
          ],
        }),
      }),
    }) as unknown as Firestore;

  it("reports 6, 10 and 16 team divisions and nothing else, reading only", async () => {
    const lines: string[] = [];
    const divs = [
      { seeds: Array(16).fill("x"), settings: { format: "poolsPlacement", poolCount: 4 }, seedsConfirmedAt: 1 },
      { seeds: Array(10).fill("x"), settings: { format: "poolsPlacement", poolCount: 2 } },
      { seeds: Array(8).fill("x"), settings: { format: "poolsPlacement", poolCount: 2 } },
    ];
    const rows = await runCheck(fake(divs, [0, 35, 0]), (m) => lines.push(m));
    expect(rows.map((r) => r.verdict)).toEqual(["gets-new-format", "already-generated"]);
    expect(lines.join("\n")).toMatch(/1 would get the new format.*1 already generated/);
  });
});
