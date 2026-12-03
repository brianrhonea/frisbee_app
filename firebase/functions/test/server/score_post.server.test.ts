// Runs syncScorePost (the scoreFinalPost trigger's body) against the
// Firestore emulator (npm run test:server): create, correct, undo, delete,
// redelivery, visibility, a missing tournament, names, and no notification.

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";

import { scorePostId } from "../../src/tournaments/score_post_model";
import { syncScorePost } from "../../src/tournaments/score_post";

// The emulator is slow on a cold start and on busy machines.
vi.setConfig({ testTimeout: 60000 });

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();

let next = 0;
const final = { status: "done", scoreA: 13, scoreB: 11, teamA: "a", teamB: "b", label: "Pool A · Round 2", field: 1 };
const pending = { ...final, status: "scheduled", scoreA: null, scoreB: null };

async function event(tournament: Record<string, unknown> = {}, division: Record<string, unknown> = { division: "open", level: "club" }) {
  const t = `t${++next}_${Date.now()}`;
  const host = `host${next}_${Date.now()}`;
  await db.doc(`tournaments/${t}`).set({ name: "Spring Open", hostId: host, visibility: "public", status: "registration", ...tournament });
  await db.doc(`tournaments/${t}/divisions/d1`).set(division);
  await db.doc(`tournaments/${t}/entries/a`).set({ teamName: "Sirens" });
  await db.doc(`tournaments/${t}/entries/b`).set({ teamName: "Kestrel" });
  const ids = { tournamentId: t, divisionId: "d1", gameId: "g1" };
  const post = db.doc(`teams/${host}/posts/${scorePostId("d1", "g1")}`);
  return { t, host, ids, post };
}

describe("syncScorePost", () => {
  it("creates the post when a game becomes final, with names from the entries", async () => {
    const e = await event();
    expect(await syncScorePost(db, e.ids, pending, final, "2027-03-01T16:00:00.000Z")).toBe("created");
    const p = (await e.post.get()).data()!;
    expect(p).toMatchObject({ kind: "score", public: true, tournamentKey: `tournament_${e.host}_${e.t}`, authorId: "system", title: "Final score" });
    expect(p.score).toMatchObject({ teamAName: "Sirens", teamBName: "Kestrel", scoreA: 13, scoreB: 11, finalAt: "2027-03-01T16:00:00.000Z" });
    expect(p.body).toBe("Sirens 13–11 Kestrel · Club Open · Pool A");
    expect(p.createdAt).toBeDefined();
    expect(p.updatedAt).toBeDefined();
  });

  it("prefers a league division's drafted team names", async () => {
    const e = await event({}, { division: "mixed", level: "league", teams: [{ id: "a", name: "Drafted Reds" }] });
    await syncScorePost(db, e.ids, undefined, final, "2027-03-01T16:00:00.000Z");
    expect((await e.post.get()).get("score.teamAName")).toBe("Drafted Reds");
    expect((await e.post.get()).get("score.teamBName")).toBe("Kestrel");
  });

  it("a second delivery of the same event changes nothing (one post, no write)", async () => {
    const e = await event();
    await syncScorePost(db, e.ids, pending, final, "2027-03-01T16:00:00.000Z");
    const first = await e.post.get();
    expect(await syncScorePost(db, e.ids, pending, final, "2027-03-01T16:00:00.000Z")).toBe("none");
    const second = await e.post.get();
    expect(second.updateTime!.isEqual(first.updateTime!)).toBe(true);
    expect((await db.collection(`teams/${e.host}/posts`).get()).size).toBe(1);
  });

  it("a corrected score updates the same post and keeps createdAt and a host's pin", async () => {
    const e = await event();
    await syncScorePost(db, e.ids, pending, final, "2027-03-01T16:00:00.000Z");
    const created = (await e.post.get()).get("createdAt");
    await e.post.update({ pinnedAt: new Date("2027-03-01T17:00:00Z") });
    const fixed = { ...final, scoreA: 15 };
    expect(await syncScorePost(db, e.ids, final, fixed, "2027-03-01T18:00:00.000Z")).toBe("updated");
    const p = (await e.post.get()).data()!;
    expect(p.score).toMatchObject({ scoreA: 15, finalAt: "2027-03-01T18:00:00.000Z" });
    expect(p.body).toContain("15–11");
    expect(p.createdAt.isEqual(created)).toBe(true);
    expect(p.pinnedAt).toBeDefined();
    expect((await db.collection(`teams/${e.host}/posts`).get()).size).toBe(1);
  });

  it("deletes the post when the final is undone, and when the game is deleted", async () => {
    const e = await event();
    await syncScorePost(db, e.ids, pending, final, "2027-03-01T16:00:00.000Z");
    expect(await syncScorePost(db, e.ids, final, pending, "2027-03-01T17:00:00.000Z")).toBe("deleted");
    expect((await e.post.get()).exists).toBe(false);
    await syncScorePost(db, e.ids, pending, final, "2027-03-01T18:00:00.000Z");
    expect((await e.post.get()).exists).toBe(true);
    expect(await syncScorePost(db, e.ids, final, undefined, "2027-03-01T19:00:00.000Z")).toBe("deleted");
    expect((await e.post.get()).exists).toBe(false);
  });

  it("a private or draft tournament's post is not public", async () => {
    for (const over of [{ visibility: "inviteOnly" }, { status: "draft" }]) {
      const e = await event(over);
      await syncScorePost(db, e.ids, pending, final, "2027-03-01T16:00:00.000Z");
      expect((await e.post.get()).get("public")).toBe(false);
    }
  });

  it("does nothing, without throwing, when the tournament or division is missing", async () => {
    const e = await event();
    const gone = { tournamentId: "nope", divisionId: "d1", gameId: "g1" };
    expect(await syncScorePost(db, gone, pending, final, "2027-03-01T16:00:00.000Z")).toBe("none");
    expect(await syncScorePost(db, gone, final, undefined, "2027-03-01T16:00:00.000Z")).toBe("none");
    expect(await syncScorePost(db, { ...e.ids, divisionId: "nodiv" }, pending, final, "2027-03-01T16:00:00.000Z")).toBe("none");
    expect((await db.collection(`teams/${e.host}/posts`).get()).size).toBe(0);
  });

  it("ignores a game that is not final and was not", async () => {
    const e = await event();
    expect(await syncScorePost(db, e.ids, pending, { ...pending, field: 2 }, "2027-03-01T16:00:00.000Z")).toBe("none");
    expect((await e.post.get()).exists).toBe(false);
  });

  it("sends no notification", async () => {
    const e = await event();
    const before = await db.collectionGroup("notifications").get();
    await syncScorePost(db, e.ids, pending, final, "2027-03-01T16:00:00.000Z");
    const after = await db.collectionGroup("notifications").get();
    expect(after.size).toBe(before.size);
  });
});
