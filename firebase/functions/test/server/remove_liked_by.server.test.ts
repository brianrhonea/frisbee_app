// scripts/remove-liked-by.ts against the Firestore emulator (npm run test:server): the dry run writes nothing,
// --apply deletes likedBy from posts and comments and nothing else, items not yet backfilled are skipped (unless
// forced), and a rerun is a no-op.

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";

import { runRemoveLikedBy } from "../../scripts/remove-liked-by";

vi.setConfig({ testTimeout: 60000 });

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();

describe("remove-liked-by", () => {
  it("dry run reads only; apply removes likedBy and keeps the rest; unbackfilled items are skipped unless forced", async () => {
    const run = `rl${Date.now()}`;
    const done = `${run}_done`;
    const raw = `${run}_raw`;
    const clean = `${run}_clean`;
    const stamp = new Date("2026-06-01T12:00:00Z");
    await db.doc(`posts/${done}`).set({ authorId: "pat", body: "b", likedBy: ["a", "b"], repostedBy: ["z"], reactionCounts: { like: 2 }, reactionCount: 2 });
    await db.doc(`posts/${done}/reactions/a`).set({ uid: "a", type: "like", createdAt: stamp });
    await db.doc(`posts/${done}/reactions/b`).set({ uid: "b", type: "fire", createdAt: stamp });
    await db.doc(`posts/${done}/comments/c1`).set({ authorId: "pat", body: "x", likedBy: ["a"], reactionCounts: { like: 1 }, reactionCount: 1 });
    await db.doc(`posts/${done}/comments/c1/reactions/a`).set({ uid: "a", type: "like", createdAt: stamp });
    await db.doc(`posts/${raw}`).set({ authorId: "pat", body: "old", likedBy: ["q"] });
    await db.doc(`posts/${clean}`).set({ authorId: "pat", body: "clean" });

    const lines: string[] = [];
    const dry = await runRemoveLikedBy(db, { apply: false }, (m) => lines.push(m));
    expect(dry.removed).toBeGreaterThanOrEqual(2);
    expect((await db.doc(`posts/${done}`).get()).get("likedBy")).toEqual(["a", "b"]);
    expect(lines.some((l) => l.includes(`would remove likedBy from posts/${done}`))).toBe(true);
    expect(lines.some((l) => l.includes(`skipped posts/${raw}`))).toBe(true);

    await runRemoveLikedBy(db, { apply: true }, () => {});
    const post = (await db.doc(`posts/${done}`).get()).data()!;
    expect(post).not.toHaveProperty("likedBy");
    expect(post).toMatchObject({ authorId: "pat", body: "b", repostedBy: ["z"], reactionCounts: { like: 2 }, reactionCount: 2 });
    expect((await db.doc(`posts/${done}/comments/c1`).get()).data()).toEqual({ authorId: "pat", body: "x", reactionCounts: { like: 1 }, reactionCount: 1 });
    expect((await db.collection(`posts/${done}/reactions`).get()).size).toBe(2);
    // Not backfilled: kept, so the like isn't lost.
    expect((await db.doc(`posts/${raw}`).get()).get("likedBy")).toEqual(["q"]);
    expect((await db.doc(`posts/${clean}`).get()).data()).toEqual({ authorId: "pat", body: "clean" });

    // A rerun changes nothing it already did; forcing removes the rest.
    const again = await runRemoveLikedBy(db, { apply: true }, () => {});
    expect((await db.doc(`posts/${raw}`).get()).get("likedBy")).toEqual(["q"]);
    expect(again.skipped).toBeGreaterThanOrEqual(1);
    await runRemoveLikedBy(db, { apply: true, evenIfNotBackfilled: true }, () => {});
    expect((await db.doc(`posts/${raw}`).get()).data()).toEqual({ authorId: "pat", body: "old" });
  });
});
