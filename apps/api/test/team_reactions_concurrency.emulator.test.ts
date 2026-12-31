// QA addition: team post and team comment reactions under concurrency, in the real Firestore
// transaction. The totals must equal the reaction documents (contract §1 "one transaction").
// Own ids (qa-*). Run with `pnpm test:emulator`.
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

const firebase = initializeApp({ projectId: "demo-stall10" }, "qa-team-reactions-concurrency");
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

const members = Array.from({ length: 24 }, (_, i) => `qa-m${i}`);
const post = "/v1/teams/qa-t/posts/p/reaction";
const comment = "/v1/teams/qa-t/posts/p/comments/c/reaction";

async function expectConsistent(parentPath: string) {
  const parent = (await db.doc(parentPath).get()).data()!;
  const docs = await db.collection(`${parentPath}/reactions`).get();
  const byType: Record<string, number> = {};
  for (const d of docs.docs) byType[d.get("type")] = (byType[d.get("type")] ?? 0) + 1;
  expect(parent.reactionCounts ?? {}).toEqual(byType);
  expect(parent.reactionCount ?? 0).toBe(docs.size);
  return docs.size;
}

beforeAll(async () => {
  await db.doc("teams/qa-t").set({
    name: "QA", kind: "team", memberIds: ["qa-pat", ...members],
    members: { "qa-pat": "owner", ...Object.fromEntries(members.map((m) => [m, "player"])) },
  });
  await db.doc("teams/qa-t/posts/p").set({ title: "T", body: "b", public: true, authorId: "qa-pat" });
  await db.doc("teams/qa-t/posts/p/comments/c").set({ authorId: "qa-pat", authorName: "Pat", body: "hi" });
});
afterAll(async () => {
  await deleteApp(firebase);
});

describe("team reactions in the real transaction", () => {
  it("24 members reacting at once to a team post are counted exactly, and no likedBy is written", async () => {
    const res = await Promise.all(members.map((uid, i) => call("PUT", post, uid, { type: reactionTypes[i % reactionTypes.length] })));
    expect(res.map((r) => r.statusCode)).toEqual(members.map(() => 200));
    expect(await expectConsistent("teams/qa-t/posts/p")).toBe(24);
    expect((await db.doc("teams/qa-t/posts/p").get()).get("likedBy")).toBeUndefined();
  });

  it("one member reacting twice at once counts once; double remove is safe", async () => {
    const res = await Promise.all([call("PUT", post, "qa-pat", { type: "fire" }), call("PUT", post, "qa-pat", { type: "love" })]);
    expect(res.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await expectConsistent("teams/qa-t/posts/p")).toBe(25);
    const gone = await Promise.all([call("DELETE", post, "qa-pat"), call("DELETE", post, "qa-pat")]);
    expect(gone.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await expectConsistent("teams/qa-t/posts/p")).toBe(24);
  });

  it("a storm of reacts, changes and removals on a team comment stays consistent", async () => {
    const ops: Array<Promise<unknown>> = [];
    members.forEach((uid, i) => {
      ops.push(call("PUT", comment, uid, { type: "like" }));
      ops.push(call("PUT", comment, uid, { type: "clap" }));
      if (i % 3 === 0) ops.push(call("DELETE", comment, uid));
    });
    await Promise.all(ops);
    await expectConsistent("teams/qa-t/posts/p/comments/c");
  });
});
