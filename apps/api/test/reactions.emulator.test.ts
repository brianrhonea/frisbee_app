// Reactions against the Firestore emulator: many people reacting at once, and one person
// reacting twice at once, in the real transaction. The totals must equal the reaction
// documents. Own ids (rx-*). Run with `pnpm test:emulator`.
import { reactionTypes } from "@stall10/shared";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { FirestoreDocStore } from "../src/firestore_store.js";
import { FirestoreTeamRepository } from "../src/teams/repository.js";
import { FakeUsers, FakeVerifier } from "./fakes.js";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with `pnpm test:emulator` (needs the Firestore emulator).");

const firebase = initializeApp({ projectId: "demo-stall10" }, "reactions-emulator-test");
const db = getFirestore(firebase);
const app = buildApp({
  verifier: new FakeVerifier(),
  users: new FakeUsers(),
  teams: new FirestoreTeamRepository(db),
  store: new FirestoreDocStore(db),
  writeLimits: false,
});

const call = (method: "PUT" | "DELETE", url: string, uid: string, body?: object) =>
  app.inject({ method, url, ...(body && { payload: body }), headers: { authorization: `Bearer token:${uid}` } });

/** The totals on [parentPath] must be exactly what its reaction documents say. */
async function expectConsistent(parentPath: string) {
  const parent = (await db.doc(parentPath).get()).data()!;
  const docs = await db.collection(`${parentPath}/reactions`).get();
  const byType: Record<string, number> = {};
  for (const d of docs.docs) byType[d.get("type")] = (byType[d.get("type")] ?? 0) + 1;
  expect(parent.reactionCounts).toEqual(byType);
  expect(parent.reactionCount).toBe(docs.size);
  // likedBy is retired: the API never writes it.
  expect(parent).not.toHaveProperty("likedBy");
  return docs.size;
}

beforeAll(async () => {
  await db.doc("posts/rx-post").set({ kind: "text", authorId: "rx-author", authorName: "Author", body: "Hello", repostedBy: [] });
  await db.doc("posts/rx-post/comments/c1").set({ authorId: "rx-author", authorName: "Author", body: "Nice" });
  await db.doc("posts/rx-legacy").set({ kind: "text", authorId: "rx-author", body: "Old", likedBy: ["l1", "l2"] });
});
afterAll(async () => {
  await deleteApp(firebase);
});

describe("reactions in the real transaction", () => {
  it("counts 30 people reacting at once exactly, and no likedBy", async () => {
    const people = Array.from({ length: 30 }, (_, i) => `rx-u${i}`);
    const res = await Promise.all(people.map((uid, i) => call("PUT", "/v1/posts/rx-post/reaction", uid, { type: reactionTypes[i % reactionTypes.length] })));
    expect(res.map((r) => r.statusCode)).toEqual(people.map(() => 200));
    expect(await expectConsistent("posts/rx-post")).toBe(30);
    expect((await db.doc("posts/rx-post").get()).get("reactionCount")).toBe(30);
  });

  it("counts one person once when they react twice at the same time, and twice-removing is safe", async () => {
    const res = await Promise.all([
      call("PUT", "/v1/posts/rx-post/reaction", "rx-dup", { type: "fire" }),
      call("PUT", "/v1/posts/rx-post/reaction", "rx-dup", { type: "love" }),
      call("PUT", "/v1/posts/rx-post/reaction", "rx-dup", { type: "fire" }),
    ]);
    expect(res.map((r) => r.statusCode)).toEqual([200, 200, 200]);
    expect(await expectConsistent("posts/rx-post")).toBe(31);
    const gone = await Promise.all([call("DELETE", "/v1/posts/rx-post/reaction", "rx-dup"), call("DELETE", "/v1/posts/rx-post/reaction", "rx-dup")]);
    expect(gone.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await expectConsistent("posts/rx-post")).toBe(30);
  });

  it("stays consistent through a storm of reacts, changes and removals on a comment", async () => {
    const ops: Array<Promise<unknown>> = [];
    for (let i = 0; i < 20; i++) {
      const uid = `rx-c${i}`;
      ops.push(call("PUT", "/v1/posts/rx-post/comments/c1/reaction", uid, { type: "like" }));
      ops.push(call("PUT", "/v1/posts/rx-post/comments/c1/reaction", uid, { type: "wow" }));
      if (i % 3 === 0) ops.push(call("DELETE", "/v1/posts/rx-post/comments/c1/reaction", uid));
    }
    await Promise.all(ops);
    await expectConsistent("posts/rx-post/comments/c1");
  });

  it("ignores a stale likedBy: the totals start from the reaction documents, and likedBy is left alone", async () => {
    const put = await call("PUT", "/v1/posts/rx-legacy/reaction", "l1", { type: "fire" });
    expect(put.json()).toMatchObject({ reaction: "fire", counts: { fire: 1 }, total: 1 });
    const mine = await call("PUT", "/v1/posts/rx-legacy/like", "rx-new");
    expect(mine.json()).toEqual({ liked: true, likeCount: 2 });
    const parent = (await db.doc("posts/rx-legacy").get()).data()!;
    expect(parent.reactionCounts).toEqual({ like: 1, fire: 1 });
    expect(parent.likedBy).toEqual(["l1", "l2"]);
  });

  it("reacting to a post that is deleted meanwhile fails cleanly", async () => {
    const res = await call("PUT", "/v1/posts/rx-nope/reaction", "rx-u0", { type: "like" });
    expect(res.statusCode).toBe(404);
  });
});
