// A host team's public page over the Firestore emulator (pnpm test:emulator):
// automatic score posts (kind "score") are kept off it, and a page of
// ordinary posts is still filled when newer score posts bury it.
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { FirestoreBrowseRepository } from "../src/browse/repository.js";
import { FirestoreDocStore } from "../src/firestore_store.js";
import { FirestoreRateLimiter } from "../src/limits/limiter.js";
import { FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const projectId = "demo-stall10";
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with `pnpm test:emulator`.");

const firebase = initializeApp({ projectId }, "browse-score-posts-emulator-test");
const db = getFirestore(firebase);
const app = buildApp({
  verifier: new FakeVerifier(),
  users: new FakeUsers(),
  teams: new FakeTeamRepository(),
  store: new FirestoreDocStore(db),
  browse: { repo: new FirestoreBrowseRepository(db), limiter: new FirestoreRateLimiter(db), imageUrl: (p) => `https://img.test/${encodeURIComponent(p)}` },
});
const ts = (msFromNow: number) => Timestamp.fromMillis(Date.now() + msFromNow);

beforeAll(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: "DELETE" });
  const batch = db.batch();
  batch.set(db.doc("teamDirectory/host"), { name: "Host", division: "open", level: "club", keywords: ["host"] });
  batch.set(db.doc("teams/host"), { name: "Host", division: "open", level: "club", ownerId: "o", memberIds: ["o"], members: { o: "owner" } });
  // 45 newer score posts (more than two pages) over 3 older ordinary posts.
  for (let i = 0; i < 45; i++) {
    batch.set(db.doc(`teams/host/posts/score_d1_g${i}`), {
      kind: "score",
      score: { tournamentId: "t1", divisionId: "d1", gameId: `g${i}`, scoreA: 1, scoreB: 0 },
      title: "Final score",
      body: "A 1–0 B",
      public: true,
      tournamentKey: "tournament_host_t1",
      createdAt: ts(-1_000 - i),
    });
  }
  batch.set(db.doc("teams/host/posts/private_score"), { kind: "score", score: { tournamentId: "t2" }, title: "Final score", body: "x", public: false, createdAt: ts(-500) });
  batch.set(db.doc("teams/host/posts/n1"), { title: "News 1", body: "b", public: true, createdAt: ts(-100_000) });
  batch.set(db.doc("teams/host/posts/n2"), { title: "News 2", body: "b", public: true, createdAt: ts(-110_000) });
  batch.set(db.doc("teams/host/posts/n3"), { title: "News 3", body: "b", public: true, createdAt: ts(-120_000) });
  await batch.commit();
});

afterAll(async () => {
  await app.close();
  await deleteApp(firebase);
});

describe("host team page and score posts", () => {
  it("lists only ordinary public posts, reading past pages of score posts", async () => {
    const res = await app.inject({ method: "GET", url: "/v1/public/teams/host", remoteAddress: "198.51.100.8" });
    expect(res.statusCode).toBe(200);
    expect(res.json().posts.map((p: { title: string }) => p.title)).toEqual(["News 1", "News 2", "News 3"]);
  });
});
