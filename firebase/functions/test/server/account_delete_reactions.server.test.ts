// A deleted account's reactions come off other people's posts, team posts and
// comments, with the totals, against the Firestore emulator (npm run test:server).
// This also covers the old gap where likes on comments were left behind.

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";

import { type DeleteDeps, deleteAccountFully } from "../../src/account/functions";
import { removeReactionsOf } from "../../src/account/reactions";

vi.setConfig({ testTimeout: 120000 });

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();
const deps: DeleteDeps = { deleteFolder: async () => undefined, deleteAuthUser: async () => undefined };
const at = new Date("2026-12-01T00:00:00Z");
const reaction = (uid: string, type: string) => ({ uid, type, createdAt: at, updatedAt: at });

describe("removeReactionsOf", () => {
  it("deletes their reactions everywhere, lowers each total by type, and leaves other people's alone", async () => {
    const run = `rd${Date.now()}`;
    const gone = `${run}_gone`;
    const x = `${run}_x`;
    const post = `${run}_post`;
    const team = `${run}_team`;
    // A player post: gone reacted fire, x like. likedBy kept in step.
    await db.doc(`posts/${post}`).set({
      authorId: "pat", reactionCounts: { fire: 1, like: 1 }, reactionCount: 2, likedBy: [gone, x],
    });
    await db.doc(`posts/${post}/reactions/${gone}`).set(reaction(gone, "fire"));
    await db.doc(`posts/${post}/reactions/${x}`).set(reaction(x, "like"));
    // A comment on it (the old gap): gone liked it.
    await db.doc(`posts/${post}/comments/c1`).set({ authorId: "pat", reactionCounts: { like: 2 }, reactionCount: 2, likedBy: [gone, x] });
    await db.doc(`posts/${post}/comments/c1/reactions/${gone}`).set(reaction(gone, "like"));
    await db.doc(`posts/${post}/comments/c1/reactions/${x}`).set(reaction(x, "like"));
    // A team post and a comment on it: no likedBy there.
    await db.doc(`teams/${team}/posts/tp1`).set({ title: "T", reactionCounts: { clap: 1 }, reactionCount: 1 });
    await db.doc(`teams/${team}/posts/tp1/reactions/${gone}`).set(reaction(gone, "clap"));
    await db.doc(`teams/${team}/posts/tp1/comments/c9`).set({ authorId: "pat", body: "x", reactionCounts: { wow: 1, love: 1 }, reactionCount: 2 });
    await db.doc(`teams/${team}/posts/tp1/comments/c9/reactions/${gone}`).set(reaction(gone, "wow"));
    await db.doc(`teams/${team}/posts/tp1/comments/c9/reactions/${x}`).set(reaction(x, "love"));
    // A like from before the backfill: likedBy only, no reaction document.
    await db.doc(`posts/${run}_legacy`).set({ authorId: "pat", likedBy: [gone, x] });
    await db.doc(`posts/${run}_legacy2`).set({ authorId: "pat", likedBy: [gone, x], reactionCounts: { like: 2 }, reactionCount: 2 });
    // The item is gone but its reaction document is not (cleanup races): still deleted.
    await db.doc(`posts/${run}_orphan/reactions/${gone}`).set(reaction(gone, "like"));

    await removeReactionsOf(db, gone);

    const get = async (path: string) => (await db.doc(path).get()).data();
    expect((await db.doc(`posts/${post}/reactions/${gone}`).get()).exists).toBe(false);
    expect((await db.doc(`posts/${post}/reactions/${x}`).get()).exists).toBe(true);
    expect(await get(`posts/${post}`)).toMatchObject({ reactionCounts: { like: 1 }, reactionCount: 1, likedBy: [x] });
    expect(await get(`posts/${post}/comments/c1`)).toMatchObject({ reactionCounts: { like: 1 }, reactionCount: 1, likedBy: [x] });
    expect((await db.doc(`posts/${post}/comments/c1/reactions/${gone}`).get()).exists).toBe(false);
    const teamPost = await get(`teams/${team}/posts/tp1`);
    expect(teamPost).toMatchObject({ reactionCounts: {}, reactionCount: 0 });
    expect(teamPost).not.toHaveProperty("likedBy");
    expect(await get(`teams/${team}/posts/tp1/comments/c9`)).toMatchObject({ reactionCounts: { love: 1 }, reactionCount: 1 });
    expect((await db.doc(`teams/${team}/posts/tp1/comments/c9/reactions/${gone}`).get()).exists).toBe(false);
    expect((await db.doc(`teams/${team}/posts/tp1/comments/c9/reactions/${x}`).get()).exists).toBe(true);
    expect(await get(`posts/${run}_legacy`)).toEqual({ authorId: "pat", likedBy: [x] });
    expect(await get(`posts/${run}_legacy2`)).toMatchObject({ likedBy: [x], reactionCounts: { like: 1 }, reactionCount: 1 });
    expect((await db.doc(`posts/${run}_orphan/reactions/${gone}`).get()).exists).toBe(false);

    // A second run changes nothing.
    await removeReactionsOf(db, gone);
    expect(await get(`posts/${post}`)).toMatchObject({ reactionCounts: { like: 1 }, reactionCount: 1 });
  });

  it("works through the account deletion, and removes more than one round of reactions", async () => {
    const run = `rg${Date.now()}`;
    const gone = `${run}_gone`;
    const writer = db.bulkWriter();
    // 520 posts with one reaction each (a round is 500).
    for (let i = 0; i < 520; i++) {
      void writer.set(db.doc(`posts/${run}_p${i}`), { authorId: "pat", reactionCounts: { like: 1 }, reactionCount: 1, likedBy: [gone] });
      void writer.set(db.doc(`posts/${run}_p${i}/reactions/${gone}`), reaction(gone, "like"));
    }
    await writer.close();
    await deleteAccountFully(db, gone, deps);
    const left = await db.collectionGroup("reactions").where("uid", "==", gone).limit(1).get();
    expect(left.empty).toBe(true);
    const first = (await db.doc(`posts/${run}_p0`).get()).data()!;
    const last = (await db.doc(`posts/${run}_p519`).get()).data()!;
    for (const p of [first, last]) expect(p).toMatchObject({ reactionCounts: {}, reactionCount: 0, likedBy: [] });
  });
});
