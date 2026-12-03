// Automatic score posts (score_posts.ts) on fixtures/score_post/cases.json.
// The app's Dart port tests against the same file. Clipping counts code
// points (Array.from), not UTF-16 units.
import { describe, expect, it } from "vitest";
import { buildScorePost, clipText, isScorePost, scorePostId, scorePostLimits, teamPostBodyMax, teamPostTournamentKeyMax, type ScorePostInput } from "../src/index.js";
import { fixture } from "./shared_fixtures.js";

const f = fixture<{ name: string; input: ScorePostInput; expected: ReturnType<typeof buildScorePost>; isScorePost: boolean }>("score_post/cases.json") as unknown as {
  cases: Array<{ name: string; input: ScorePostInput; expected: ReturnType<typeof buildScorePost>; isScorePost: boolean }>;
  ids: Array<{ name: string; tournamentId: string; divisionId: string; gameId: string; expected: string }>;
  kinds: Array<{ name: string; post: { kind?: unknown; score?: unknown }; isScorePost: boolean }>;
};

describe("score posts match the shared vectors (fixtures/score_post/cases.json)", () => {
  for (const c of f.cases) {
    it(`buildScorePost: ${c.name}`, () => {
      const post = buildScorePost(c.input);
      expect(post).toEqual(c.expected);
      expect(isScorePost(post)).toBe(c.isScorePost);
    });
  }
  for (const c of f.ids) it(`scorePostId: ${c.name}`, () => expect(scorePostId(c.tournamentId, c.divisionId, c.gameId)).toBe(c.expected));
  for (const c of f.kinds) it(`isScorePost: ${c.name}`, () => expect(isScorePost(c.post)).toBe(c.isScorePost));
});

describe("a score post satisfies the team post shape (validPost in firestore.rules)", () => {
  const cases = f.cases;
  it("has a title, a non-empty body, no links or images, a bool public and a host-scoped tournament key", () => {
    for (const { input } of cases) {
      const p = buildScorePost(input);
      expect(p.title.length).toBeGreaterThan(0);
      expect(p.title.length).toBeLessThanOrEqual(100);
      expect(p.body.length).toBeGreaterThan(0);
      expect(p.body.length).toBeLessThanOrEqual(teamPostBodyMax);
      expect(p.location.length).toBeLessThanOrEqual(200);
      expect(p.links).toEqual([]);
      expect(p.images).toEqual([]);
      expect(typeof p.public).toBe("boolean");
      expect(p.tournamentKey).toBe(`tournament_${input.tournament.hostId}_${input.tournament.id}`);
      expect(p.tournamentKey.length).toBeLessThanOrEqual(teamPostTournamentKeyMax);
      expect(p.authorId).toBe("system");
      expect(p.authorName.length).toBeLessThanOrEqual(80);
      expect(p.tournamentName.length).toBeLessThanOrEqual(scorePostLimits.tournamentName);
    }
  });
  it("is public only for a published public event", () => {
    const base = cases[0]!.input;
    const pub = (visibility: string, status: string) => buildScorePost({ ...base, tournament: { ...base.tournament, visibility, status } }).public;
    for (const status of ["registration", "seeding", "scheduled", "live", "finished"]) expect(pub("public", status)).toBe(true);
    expect(pub("public", "draft")).toBe(false);
    for (const status of ["draft", "live", "finished"]) expect(pub("inviteOnly", status)).toBe(false);
  });
  it("is the same for the same input and rejects a bad finalAt", () => {
    const i = cases[0]!.input;
    expect(buildScorePost(i)).toEqual(buildScorePost(structuredClone(i)));
    expect(() => buildScorePost({ ...i, finalAt: "nope" })).toThrow(RangeError);
  });
});

describe("clipText", () => {
  it("collapses space, counts code points and ends a cut with an ellipsis", () => {
    expect(clipText("  a   b  ", 10)).toBe("a b");
    expect(clipText("abcdef", 4)).toBe("abc…");
    expect(clipText("🥏🥏🥏🥏", 4)).toBe("🥏🥏🥏🥏");
    expect(clipText("🥏🥏🥏🥏🥏", 4)).toBe("🥏🥏🥏…");
    expect(clipText(undefined, 5)).toBe("");
  });
});
