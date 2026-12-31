// The likes-to-reactions backfill against the Firestore emulator (npm run test:server):
// the dry run writes nothing, --apply writes the missing reactions and the totals, keeps
// reactions people already changed, and a rerun changes nothing.

import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";

import { applyAllowed, runBackfill } from "../../scripts/backfill-reactions";

vi.setConfig({ testTimeout: 60000 });

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();

describe("backfill-reactions", () => {
  it("dry run reads only; apply creates likes and totals for posts and comments; a rerun is a no-op", async () => {
    const run = `rb${Date.now()}`;
    const post = `${run}_post`;
    const quiet = `${run}_quiet`;
    const when = Timestamp.fromDate(new Date("2026-06-01T12:00:00Z"));
    // Likers need a profile (a person with none is a deleted account and is left out).
    for (const u of ["a", "b", "c", "d"]) await db.doc(`profiles/${u}`).set({ name: u });
    await db.doc(`posts/${post}`).set({ authorId: "pat", likedBy: ["a", "b", "c"], updatedAt: when, createdAt: when });
    await db.doc(`posts/${post}/comments/c1`).set({ authorId: "pat", body: "x", likedBy: ["a", "d"], createdAt: when });
    await db.doc(`posts/${post}/comments/c2`).set({ authorId: "pat", body: "y", createdAt: when });
    // b already reacted with fire through the API (and is in likedBy).
    await db.doc(`posts/${post}/reactions/b`).set({ uid: "b", type: "fire", createdAt: when, updatedAt: when });
    await db.doc(`posts/${quiet}`).set({ authorId: "pat", createdAt: when });

    const lines: string[] = [];
    const dry = await runBackfill(db, false, (m) => lines.push(m), new Date("2026-12-09T00:00:00Z"));
    expect(dry.written).toBe(0);
    expect((await db.collection(`posts/${post}/reactions`).get()).size).toBe(1);
    expect((await db.doc(`posts/${post}`).get()).get("reactionCounts")).toBeUndefined();
    expect(lines.some((l) => l.includes("would backfill") && l.includes(`posts/${post}`))).toBe(true);

    await runBackfill(db, true, () => {}, new Date("2026-12-09T00:00:00Z"));
    const reactions = await db.collection(`posts/${post}/reactions`).get();
    expect(reactions.docs.map((d) => d.id).sort()).toEqual(["a", "b", "c"]);
    const byId = Object.fromEntries(reactions.docs.map((d) => [d.id, d.data()]));
    expect(byId.b!.type).toBe("fire");
    expect(byId.a).toMatchObject({ uid: "a", type: "like", backfill: true });
    expect(byId.a!.createdAt.toDate().toISOString()).toBe("2026-06-01T12:00:00.000Z");
    const parent = (await db.doc(`posts/${post}`).get()).data()!;
    expect(parent.reactionCounts).toEqual({ like: 2, fire: 1 });
    expect(parent.reactionCount).toBe(3);
    expect(parent.likedBy).toEqual(["a", "b", "c"]);
    const c1 = (await db.doc(`posts/${post}/comments/c1`).get()).data()!;
    expect(c1.reactionCounts).toEqual({ like: 2 });
    expect(c1.reactionCount).toBe(2);
    expect((await db.collection(`posts/${post}/comments/c1/reactions`).get()).size).toBe(2);
    // No likes: nothing written.
    expect((await db.doc(`posts/${post}/comments/c2`).get()).get("reactionCounts")).toBeUndefined();
    expect((await db.doc(`posts/${quiet}`).get()).get("reactionCounts")).toBeUndefined();

    const again = await runBackfill(db, true, () => {}, new Date("2026-12-10T00:00:00Z"));
    expect(again.reactionsCreated).toBe(0);
    expect((await db.doc(`posts/${post}`).get()).get("reactionCount")).toBe(3);
  });
  it("never makes a reaction for a deleted account (no profile), and --apply needs --allow-after-hf1", async () => {
    const run = `rx${Date.now()}`;
    const post = `${run}_post`;
    await db.doc(`profiles/${run}_live`).set({ name: "L" });
    await db.doc(`posts/${post}`).set({ authorId: "pat", likedBy: [`${run}_live`, `${run}_gone`] });
    const lines: string[] = [];
    const sum = await runBackfill(db, true, (m) => lines.push(m), new Date("2026-12-09T00:00:00Z"));
    expect(sum.skippedDeleted).toBeGreaterThanOrEqual(1);
    const ids = (await db.collection(`posts/${post}/reactions`).get()).docs.map((d) => d.id);
    expect(ids).toEqual([`${run}_live`]);
    expect((await db.doc(`posts/${post}`).get()).get("reactionCount")).toBe(1);
    expect(applyAllowed(["--apply"])).toBe(false);
    expect(applyAllowed(["--apply", "--allow-after-hf1"])).toBe(true);
    expect(applyAllowed([])).toBe(true);
  });
});
