// "Who reacted" and team reactions against the Firestore emulator: the real ordered query
// (createdAt then document id, with identical timestamps), the type filter, the cursor, and a
// team post reaction through the real transaction. Own ids (rc-*).
// Run with `pnpm test:emulator`. (The emulator doesn't enforce indexes; firestore.indexes.json has them.)
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { FirestoreDocStore } from "../src/firestore_store.js";
import { FirestoreReactorQueries } from "../src/reactions/reactor_queries.js";
import { FirestoreTeamRepository } from "../src/teams/repository.js";
import { FakeUsers, FakeVerifier } from "./fakes.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with `pnpm test:emulator` (needs the Firestore emulator).");

const firebase = initializeApp({ projectId: "demo-stall10" }, "reactors-emulator-test");
const db = getFirestore(firebase);
const app = buildApp({
  verifier: new FakeVerifier(),
  users: new FakeUsers(),
  teams: new FirestoreTeamRepository(db),
  store: new FirestoreDocStore(db),
  reactorQueries: new FirestoreReactorQueries(db),
  writeLimits: false,
});
const call = (method: "GET" | "PUT", url: string, body?: object, uid = "rc-me") =>
  app.inject({ method, url, ...(body && { payload: body }), headers: { authorization: `Bearer token:${uid}` } });

const same = Timestamp.fromMillis(Date.now() - 60_000);
const total = 120;

beforeAll(async () => {
  await db.doc("teams/rc-t").set({ name: "T", kind: "team", memberIds: ["rc-me", "rc-pat"], members: { "rc-me": "player", "rc-pat": "owner" } });
  await db.doc("profiles/rc-me").set({ name: "Me" });
  await db.doc("teams/rc-t/posts/p").set({ title: "T", body: "b", public: true, authorId: "rc-pat", createdAt: same });
  const writer = db.bulkWriter();
  for (let i = 0; i < total; i++) {
    const uid = `rc-u${String(i).padStart(3, "0")}`;
    void writer.set(db.doc(`profiles/${uid}`), { name: `U${i}` });
    // Every third is "fire"; all share one timestamp, as a backfill stamps them.
    void writer.set(db.doc(`teams/rc-t/posts/p/reactions/${uid}`), { uid, type: i % 3 === 0 ? "fire" : "like", createdAt: same, updatedAt: same });
  }
  await writer.close();
});
afterAll(async () => {
  await deleteApp(firebase);
});

async function all(query = ""): Promise<string[]> {
  const seen: string[] = [];
  let after: string | null = null;
  for (let i = 0; i < 10; i++) {
    const res = await call("GET", `/v1/teams/rc-t/posts/p/reactions?${query}${after ? `&after=${after}` : ""}`);
    expect(res.statusCode).toBe(200);
    const page = res.json() as { reactors: Array<{ uid: string }>; next: string | null };
    seen.push(...page.reactors.map((r) => r.uid));
    after = page.next;
    if (!after) break;
  }
  return seen;
}

describe("who reacted on the emulator", () => {
  it("pages every reactor exactly once when all share one createdAt", async () => {
    const seen = await all();
    expect(seen).toHaveLength(total);
    expect(new Set(seen).size).toBe(total);
    expect(seen[0]).toBe("rc-u119");
  });

  it("filters by type across pages", async () => {
    const fire = await all("type=fire");
    expect(fire).toHaveLength(total / 3);
    expect(new Set(fire).size).toBe(total / 3);
  });

  it("a member's reaction to a team post goes through the real transaction", async () => {
    const res = await call("PUT", "/v1/teams/rc-t/posts/p/reaction", { type: "wow" });
    expect(res.statusCode).toBe(200);
    expect(res.json().total).toBe(1);
    const state = await call("GET", "/v1/teams/posts/state?refs=rc-t/p");
    expect(state.json()["rc-t/p"].myReaction).toBe("wow");
    // The newest reaction (just now) leads the list.
    const first = await call("GET", "/v1/teams/rc-t/posts/p/reactions");
    expect(first.json().reactors[0]).toMatchObject({ uid: "rc-me", type: "wow" });
  });
});
