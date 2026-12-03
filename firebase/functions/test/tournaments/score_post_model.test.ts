import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { buildScorePost as sharedBuild, scorePostId as sharedId, isScorePost } from "../../../../packages/shared/src/score_posts";
import { buildScorePost, isFinalGame, scorePostChange, scorePostId } from "../../src/tournaments/score_post_model";

const tournament = { hostId: "host1", name: "Spring Open", visibility: "public", status: "registration" };
const division = { division: "women", level: "club" };
const game = { status: "done", scoreA: 13, scoreB: 11, teamA: "a", teamB: "b", label: "Pool A · Round 2", field: 3, startsAt: "2027-03-01T15:00:00.000Z" };
const input = (over: Record<string, unknown> = {}) => ({ tournamentId: "t1", tournament, divisionId: "d1", division, gameId: "g1", game, names: { a: "Sirens", b: "Kestrel" }, finalAt: "2027-03-01T16:00:00.000Z", ...over });
const build = (finalAt: Date | string) => buildScorePost(input({ finalAt }));

describe("score post copy stays equal to packages/shared", () => {
  it("builds the same post and id", () => {
    const shared = sharedBuild({
      tournament: { id: "t1", hostId: "host1", name: "Spring Open", visibility: "public", status: "registration" },
      division: { id: "d1", division: "women", level: "club" },
      game: { id: "g1", teamA: "a", teamB: "b", scoreA: 13, scoreB: 11, label: "Pool A · Round 2", field: 3, startsAt: "2027-03-01T15:00:00.000Z" },
      names: { a: "Sirens", b: "Kestrel" },
      finalAt: "2027-03-01T16:00:00.000Z",
    });
    expect(buildScorePost(input())).toEqual(shared);
    expect(isScorePost(buildScorePost(input()) as never)).toBe(true);
    for (const [t, d, g] of [["t1", "d1", "g1"], ["t/2", "a b/c", "x".repeat(300)], ["T".repeat(300), "é", ""]]) expect(scorePostId(t, d, g)).toBe(sharedId(t, d, g));
    expect(scorePostId("t1", "d1", "g1")).toBe("score_t1_d1_g1");
    expect(scorePostId("t2", "d1", "g1")).not.toBe(scorePostId("t1", "d1", "g1"));
  });
  it("clips and follows visibility like shared", () => {
    for (const t of [{ ...tournament, visibility: "inviteOnly" }, { ...tournament, status: "draft" }, { ...tournament, name: "N".repeat(300) }]) {
      const shared = sharedBuild({
        tournament: { id: "t1", hostId: "host1", name: t.name, visibility: t.visibility, status: t.status },
        division: { id: "d1", division: "women", level: "club" },
        game: { id: "g1", teamA: "a", teamB: "b", scoreA: 1, scoreB: 0 },
        names: { a: "A  A", b: "B".repeat(90) },
        finalAt: "2027-03-01T16:00:00.000Z",
      });
      const mine = buildScorePost(input({ tournament: t, game: { ...game, label: undefined, field: undefined, startsAt: undefined, scoreA: 1, scoreB: 0 }, names: { a: "A  A", b: "B".repeat(90) } }));
      expect(mine).toEqual(shared);
    }
  });
  it("public is false for invite-only and draft events", () => {
    expect(buildScorePost(input({ tournament: { ...tournament, visibility: "inviteOnly" } })).public).toBe(false);
    expect(buildScorePost(input({ tournament: { ...tournament, status: "draft" } })).public).toBe(false);
    expect(buildScorePost(input()).public).toBe(true);
  });
});

describe("isFinalGame", () => {
  it("needs done, both scores and both teams", () => {
    expect(isFinalGame(game)).toBe(true);
    expect(isFinalGame({ ...game, status: "live" })).toBe(false);
    expect(isFinalGame({ ...game, scoreA: null })).toBe(false);
    expect(isFinalGame({ ...game, teamB: "" })).toBe(false);
    expect(isFinalGame(undefined)).toBe(false);
  });
});

describe("scorePostChange", () => {
  const event = "2027-03-01T16:05:00.000Z";
  const stored = (g = game, at = event) => buildScorePost(input({ game: g, finalAt: at }));
  const pending = { ...game, status: "scheduled", scoreA: null, scoreB: null };

  it("creates when the game becomes final", () => {
    const c = scorePostChange(pending, game, undefined, build, event);
    expect(c).toMatchObject({ action: "set", create: true });
    expect((c as { post: { score: { finalAt: string } } }).post.score.finalAt).toBe(event);
  });
  it("creates when the game is created final", () => {
    expect(scorePostChange(undefined, game, undefined, build, event)).toMatchObject({ action: "set", create: true });
  });
  it("updates the same post on a corrected score", () => {
    const fixed = { ...game, scoreA: 15 };
    const later = "2027-03-01T17:00:00.000Z";
    const c = scorePostChange(game, fixed, stored(), (at) => buildScorePost(input({ game: fixed, finalAt: at })), later) as { action: string; create: boolean; post: { body: string; score: { finalAt: string } } };
    expect(c).toMatchObject({ action: "set", create: false });
    expect(c.post.body).toContain("15–11");
    expect(c.post.score.finalAt).toBe(later);
  });
  it("writes nothing for a redelivery or an unrelated edit, and keeps finalAt", () => {
    expect(scorePostChange(pending, game, stored(), build, event)).toEqual({ action: "none" });
    expect(scorePostChange(game, game, stored(), build, "2027-03-02T00:00:00.000Z")).toEqual({ action: "none" });
  });
  it("compares stored posts regardless of map key order (Firestore returns keys sorted)", () => {
    const post = stored();
    const sortedScore = Object.fromEntries(Object.entries(post.score as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)));
    const sorted = Object.fromEntries(Object.entries({ ...post, score: sortedScore }).sort(([a], [b]) => (a < b ? -1 : 1)));
    expect(scorePostChange(pending, game, sorted, build, event)).toEqual({ action: "none" });
  });
  it("deletes when the final is undone or the game deleted", () => {
    expect(scorePostChange(game, pending, stored(), build, event)).toEqual({ action: "delete" });
    expect(scorePostChange(game, undefined, stored(), build, event)).toEqual({ action: "delete" });
  });
  it("ignores games that were never final", () => {
    expect(scorePostChange(pending, { ...pending, field: 2 }, undefined, build, event)).toEqual({ action: "none" });
    expect(scorePostChange(undefined, undefined, undefined, build, event)).toEqual({ action: "none" });
  });
  it("re-creates a post the host deleted, when the game is final and edited", () => {
    expect(scorePostChange(game, { ...game, scoreB: 12 }, undefined, (at) => buildScorePost(input({ game: { ...game, scoreB: 12 }, finalAt: at })), event)).toMatchObject({ action: "set", create: true });
  });
  it("rewrites a post whose stored visibility is stale (draft published)", () => {
    const draft = buildScorePost(input({ tournament: { ...tournament, status: "draft" }, finalAt: event }));
    expect(draft.public).toBe(false);
    expect(scorePostChange(game, game, draft, build, event)).toMatchObject({ action: "set", create: false });
  });
});

describe("no notification", () => {
  it("the trigger never imports messaging or delivery", () => {
    for (const f of ["score_post.ts", "score_post_model.ts"]) {
      const src = readFileSync(join(__dirname, "../../src/tournaments", f), "utf8");
      expect(src).not.toMatch(/firebase-admin\/messaging|notifications\/deliver|deliver\(/);
    }
  });
});
