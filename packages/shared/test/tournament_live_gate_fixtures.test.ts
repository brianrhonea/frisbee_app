// The live gate (effectiveFirstGameAt, isTournamentLive, gameStartAt,
// canScoreGame, firstGameAtOf, inLiveWindow in tournaments.ts) on
// fixtures/tournament_live_gate/cases.json. The app's Dart port tests against
// the same file.
import { describe, expect, it } from "vitest";
import { canScoreGame, effectiveFirstGameAt, firstGameAtOf, gameStartAt, inLiveWindow, isTournamentLive, liveLimits } from "../src/index.js";
import { fixture } from "./shared_fixtures.js";

type T = { status?: string; firstGameAt?: string | null; startsOn?: string | null };
type G = { startsAt?: string | null };
type Case =
  | { fn: "effectiveFirstGameAt"; name: string; tournament: T; expected: string | null }
  | { fn: "isTournamentLive"; name: string; tournament: T; now: string; expected: boolean }
  | { fn: "gameStartAt"; name: string; game: G; tournament: T; expected: string | null }
  | { fn: "canScoreGame"; name: string; game: G; tournament: T; now: string; expected: boolean }
  | { fn: "firstGameAtOf"; name: string; games: G[]; startsOn: string | null; expected: string | null }
  | { fn: "inLiveWindow"; name: string; startsAt: string | null; fallbackStart: string | null; now: string; expected: boolean };

const f = fixture<Case>("tournament_live_gate/cases.json") as ReturnType<typeof fixture<Case>> & { limits: { earlyMs: number; lateMs: number } };
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const d = (s: string | null) => (s ? new Date(s) : null);

describe("live gate matches the shared vectors (fixtures/tournament_live_gate/cases.json)", () => {
  it("uses the vectors' limits", () => {
    expect(liveLimits.earlyMs).toBe(f.limits.earlyMs);
    expect(liveLimits.lateMs).toBe(f.limits.lateMs);
  });
  it("covers every function", () => {
    expect(new Set(f.cases.map((c) => c.fn)).size).toBe(6);
  });
  for (const c of f.cases) {
    it(`${c.fn}: ${c.name}`, () => {
      switch (c.fn) {
        case "effectiveFirstGameAt":
          return expect(iso(effectiveFirstGameAt(c.tournament))).toBe(c.expected);
        case "isTournamentLive":
          return expect(isTournamentLive(c.tournament, new Date(c.now))).toBe(c.expected);
        case "gameStartAt":
          return expect(iso(gameStartAt(c.game, c.tournament))).toBe(c.expected);
        case "canScoreGame":
          return expect(canScoreGame(c.game, c.tournament, new Date(c.now))).toBe(c.expected);
        case "firstGameAtOf":
          return expect(iso(firstGameAtOf(c.games, c.startsOn))).toBe(c.expected);
        case "inLiveWindow":
          return expect(inLiveWindow(d(c.startsAt), new Date(c.now), d(c.fallbackStart))).toBe(c.expected);
      }
    });
  }
});
