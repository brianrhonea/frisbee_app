// GET /v1/me/suggested against the Firestore emulator: the real queries (players' posts, the
// collection-group query over team posts, follows, memberships), end to end. Own ids (sg-*).
// Run with `pnpm test:emulator`. (The emulator doesn't enforce indexes; firestore.indexes.json has them.)
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { FirestoreDocStore } from "../src/firestore_store.js";
import { FirestoreMeRepository } from "../src/me/repository.js";
import { FirestoreSuggestedQueries } from "../src/me/suggested_repository.js";
import { FirestoreTeamRepository } from "../src/teams/repository.js";
import { FakeUsers, FakeVerifier } from "./fakes.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with `pnpm test:emulator` (needs the Firestore emulator).");

/** Suggestions fail closed without an age claim lookup, so every account here counts as a confirmed adult. */
class Users extends FakeUsers {
  async ageOkOf(uids: string[]) {
    return new Set(uids);
  }
}

const firebase = initializeApp({ projectId: "demo-stall10" }, "suggested-emulator-test");
const db = getFirestore(firebase);
const app = buildApp({
  verifier: new FakeVerifier(),
  users: new Users(),
  teams: new FirestoreTeamRepository(db),
  store: new FirestoreDocStore(db),
  me: { repo: new FirestoreMeRepository(db), imageUrl: (p) => `https://img.test/${p}`, suggested: new FirestoreSuggestedQueries(db) },
  writeLimits: false,
});
const ago = (h: number) => Timestamp.fromMillis(Date.now() - h * 3_600_000);

beforeAll(async () => {
  for (const a of ["sg-pat", "sg-sam", "sg-fol", "sg-priv"]) await db.doc(`profiles/${a}`).set({ name: a, ...(a === "sg-priv" && { private: true }) });
  const base = { kind: "text", body: "x", authorName: "A", commentCount: 1, reactionCount: 4 };
  await db.doc("posts/sg-p1").set({ ...base, authorId: "sg-pat", private: false, createdAt: ago(2) });
  await db.doc("posts/sg-p2").set({ ...base, authorId: "sg-sam", private: false, createdAt: ago(3), reactionCount: 9 });
  await db.doc("posts/sg-fol").set({ ...base, authorId: "sg-fol", private: false, createdAt: ago(1) });
  await db.doc("posts/sg-priv").set({ ...base, authorId: "sg-priv", private: true, createdAt: ago(1) });
  await db.doc("posts/sg-old").set({ ...base, authorId: "sg-pat", private: false, createdAt: ago(24 * 9) });
  await db.doc("posts/sg-mine").set({ ...base, authorId: "sg-me", private: false, createdAt: ago(1) });
  // A comment on a post is in a collection named "comments"; a team's "posts" are in the group query.
  await db.doc("teams/sg-t1").set({ name: "T1", kind: "team", level: "club", memberIds: ["sg-other"] });
  await db.doc("teamDirectory/sg-t1").set({ name: "Team One", kind: "team", level: "club" });
  await db.doc("teams/sg-t1/posts/sg-tp1").set({ title: "Hi", body: "b", public: true, authorId: "sg-pat", authorName: "A", createdAt: ago(2), reactionCount: 6, reactionCounts: { like: 6 } });
  await db.doc("teams/sg-t1/posts/sg-tp-private").set({ title: "Hi", body: "b", public: false, authorId: "sg-pat", createdAt: ago(2), reactionCount: 6 });
  await db.doc("teams/sg-t2").set({ name: "T2", kind: "team", level: "club", memberIds: ["sg-me"] });
  await db.doc("teamDirectory/sg-t2").set({ name: "Team Two", kind: "team", level: "club" });
  await db.doc("teams/sg-t2/posts/sg-tp2").set({ title: "Mine", body: "b", public: true, authorId: "sg-pat", createdAt: ago(2), reactionCount: 6 });
  await db.doc("users/sg-me/follows/user_sg-fol").set({ key: "user_sg-fol", type: "user", targetId: "sg-fol" });
});
afterAll(async () => {
  await deleteApp(firebase);
});

describe("suggested posts on the emulator", () => {
  it("finds public recent posts of strangers, including team posts, and leaves out what the member already sees", async () => {
    const res = await app.inject({ method: "GET", url: "/v1/me/suggested", headers: { authorization: "Bearer token:sg-me" } });
    expect(res.statusCode).toBe(200);
    const items = res.json().items as Array<{ kind: string; teamId?: string; teamName?: string; post: { id: string } }>;
    const mine = items.filter((i) => i.post.id.startsWith("sg-"));
    // sg-p2 (9 reactions) outranks sg-p1 (4), sg-tp1 (6) sits between; followed author, private profile,
    // old, own, a private team post and a team the member is on are all out.
    expect(mine.map((i) => i.post.id)).toEqual(["sg-p2", "sg-tp1", "sg-p1"]);
    expect(mine[1]).toMatchObject({ kind: "team", teamId: "sg-t1", teamName: "Team One" });
  });

  it("a member who follows a team and one who is on it don't get its posts", async () => {
    await db.doc("users/sg-fan/follows/team_sg-t1").set({ key: "team_sg-t1", type: "team", targetId: "sg-t1" });
    const res = await app.inject({ method: "GET", url: "/v1/me/suggested", headers: { authorization: "Bearer token:sg-fan" } });
    const ids = (res.json().items as Array<{ post: { id: string } }>).map((i) => i.post.id).filter((id) => id.startsWith("sg-"));
    expect(ids).not.toContain("sg-tp1");
    expect(ids).toContain("sg-tp2");
  });
});
