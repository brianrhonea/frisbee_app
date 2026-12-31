// Followers and following lists against the Firestore emulator: the real
// collection-group query and its document-path cursor, the following query, and
// real pagination of both over 130 follows. Own ids (flw*). Run with
// `pnpm test:emulator`. (The emulator doesn't enforce indexes: the lists rely on
// the collection-group index on follows.key already in firestore.indexes.json.)
import type { FollowedBy, FollowListPage } from "@stall10/shared";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { FirestoreDocStore } from "../src/firestore_store.js";
import { FirestoreFollowerQueries } from "../src/follows/list_queries.js";
import { FirestoreMeRepository } from "../src/me/repository.js";
import { FirestoreDocQueries } from "../src/queries.js";
import { FirestoreTeamRepository } from "../src/teams/repository.js";
import { FakeUsers, FakeVerifier } from "./fakes.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with `pnpm test:emulator` (needs the Firestore emulator).");

class Users extends FakeUsers {
  async ageOkOf(uids: string[]) {
    return new Set(uids);
  }
}

const firebase = initializeApp({ projectId: "demo-stall10" }, "follow-lists-emulator-test");
const db = getFirestore(firebase);
const followerQueries = new FirestoreFollowerQueries(db);
const app = buildApp({
  verifier: new FakeVerifier(),
  users: new Users(),
  teams: new FirestoreTeamRepository(db),
  store: new FirestoreDocStore(db),
  queries: new FirestoreDocQueries(db),
  me: { repo: new FirestoreMeRepository(db), imageUrl: (p) => p, followers: followerQueries },
  writeLimits: false,
});

const star = "flwStar";
const me = "flwMe";
/** Firestore orders ids by their bytes: capitals, then "_", then small letters. */
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const fans = Array.from({ length: 130 }, (_, i) => `flw${["A", "a", "Z", "_", "-", "0"][i % 6]}${String(i).padStart(3, "0")}`).sort(order);
/** Blocked: among them the people at the first page break (index 49 and 50 of those not followed by me). */
const followed = [fans[5]!, fans[70]!, fans[125]!];
const strangers = fans.filter((f) => !followed.includes(f));
const blocked = [strangers[49]!, strangers[50]!];
const expected = strangers.filter((f) => !blocked.includes(f));

const follow = (from: string, to: string) => ({ path: `users/${from}/follows/user_${to}`, data: { key: `user_${to}`, type: "user", targetId: to } });

beforeAll(async () => {
  const batch = db.batch();
  for (const u of [star, me, ...fans]) batch.set(db.doc(`profiles/${u}`), { name: `Name ${u}` });
  for (const f of fans) {
    for (const d of [follow(f, star), follow(star, f)]) batch.set(db.doc(d.path), d.data);
  }
  await batch.commit();
  const more = db.batch();
  for (const f of followed) more.set(db.doc(follow(me, f).path), follow(me, f).data);
  for (const b of blocked) more.set(db.doc(`users/${me}/blocks/${b}`), { mine: true });
  // Same key, but not a member's follow of the player: in another collection, deeper, or under another id.
  more.set(db.doc(`decoys/flw/follows/user_${star}`), { key: `user_${star}` });
  more.set(db.doc(`users/flwDeep/x/y/follows/user_${star}`), { key: `user_${star}` });
  more.set(db.doc(`users/flwOdd/follows/flwOther`), { key: `user_${star}`, type: "user", targetId: star });
  // Followed, but not a person.
  more.set(db.doc(`users/${star}/follows/team_flwT`), { key: "team_flwT", type: "team", targetId: "flwT" });
  await more.commit();
});
afterAll(async () => {
  await deleteApp(firebase);
});

const get = async <T>(url: string) => {
  const res = await app.inject({ method: "GET", url, headers: { authorization: `Bearer token:${me}` } });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as T;
};

describe("follow lists on the emulator", () => {
  it("orders the collection group by path and starts after a document, there or not", async () => {
    const key = `user_${star}`;
    const whole = await followerQueries.followerPaths(key, null, 500);
    expect(whole.filter((p) => p.startsWith("users/flw") && p.split("/").length === 4 && p.endsWith(key))).toEqual(fans.map((f) => `users/${f}/follows/${key}`));
    const at = `users/${fans[60]}/follows/${key}`;
    expect(await followerQueries.followerPaths(key, at, 500)).toEqual(whole.slice(whole.indexOf(at) + 1));
    const missing = `users/${fans[60]}0/follows/${key}`;
    expect((await followerQueries.followerPaths(key, missing, 1))[0]).toBe(`users/${fans[61]}/follows/${key}`);
  });

  it.each(["followers", "following"])("pages through %s, everyone once and nobody blocked", async (kind) => {
    const pages: FollowListPage[] = [];
    let next: string | null = null;
    do {
      const page: FollowListPage = await get(`/v1/players/${star}/${kind}${next ? `?after=${next}` : ""}`);
      pages.push(page);
      next = page.next;
    } while (next && pages.length < 10);
    expect(pages.map((p) => p.people.length)).toEqual([50, 50, 25]);
    expect(pages.flatMap((p) => p.people.map((x) => x.uid))).toEqual(expected);
    // The page breaks fall on shown people, past the two blocked ones.
    expect(pages[0]!.next).toBe(expected[49]);
    expect(pages[0]!.mutual.map((x) => x.uid).sort(order)).toEqual(followed);
    expect(pages[0]!.mutualCount).toBe(3);
  });

  it.each(["followers", "following"])("searches %s", async (kind) => {
    const target = fans[100]!;
    const page = await get<FollowListPage>(`/v1/players/${star}/${kind}?q=${encodeURIComponent(`name ${target}`)}`);
    expect(page.people.map((p) => p.uid)).toEqual([target]);
  });

  it("answers followed-by", async () => {
    const got = await get<FollowedBy>(`/v1/players/${star}/followed-by`);
    expect(got.count).toBe(3);
    expect(got.people.map((p) => p.uid).sort(order)).toEqual(followed);
  });
});
