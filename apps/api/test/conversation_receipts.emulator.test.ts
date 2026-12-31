// Receipts in the real Firestore transaction: entries written at once don't
// overwrite each other. Own ids (rcpt-*). Run with `pnpm test:emulator`.
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { FirestoreDocStore } from "../src/firestore_store.js";
import { FirestoreTeamRepository } from "../src/teams/repository.js";
import { FakeUsers, FakeVerifier } from "./fakes.js";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with `pnpm test:emulator` (needs the Firestore emulator).");

const firebase = initializeApp({ projectId: "demo-stall10" }, "conversation-receipts");
const db = getFirestore(firebase);
const app = buildApp({
  verifier: new FakeVerifier(),
  users: new FakeUsers(),
  teams: new FirestoreTeamRepository(db),
  store: new FirestoreDocStore(db),
  writeLimits: false,
});
const call = (method: "POST" | "PUT", url: string, uid: string, body?: object) =>
  app.inject({ method, url, ...(body && { payload: body }), headers: { authorization: `Bearer token:${uid}` } });

const members = Array.from({ length: 9 }, (_, i) => `rcpt-m${i}`);
const group = "conversations/g-rcpt";
const sent = Timestamp.fromMillis(Date.now() - 60_000);
const data = async (path: string) => (await db.doc(path).get()).data()!;

beforeAll(async () => {
  await db.doc(group).set({ kind: "group", participants: ["rcpt-pat", ...members], names: {}, lastMessageAt: sent, lastSenderId: "rcpt-pat" });
});
afterAll(async () => {
  await deleteApp(firebase);
});

describe("receipts in the real transaction", () => {
  it("nine members receiving and reading at once each keep their own entry", async () => {
    const res = await Promise.all(members.flatMap((u) => [call("POST", "/v1/conversations/g-rcpt/received", u), call("POST", "/v1/conversations/g-rcpt/read", u)]));
    expect(res.map((r) => r.statusCode)).toEqual(res.map(() => 204));
    const d = await data(group);
    expect(Object.keys(d.deliveredAt).sort()).toEqual(members);
    expect(Object.keys(d.readAt).sort()).toEqual(members);
    for (const u of members) expect(d.deliveredAt[u].toMillis()).toBeGreaterThanOrEqual(sent.toMillis());
  });

  it("a repeat leaves the document's update time alone", async () => {
    const before = (await db.doc(group).get()).updateTime!;
    expect((await call("POST", "/v1/conversations/g-rcpt/received", members[0]!)).statusCode).toBe(204);
    expect((await db.doc(group).get()).updateTime!.isEqual(before)).toBe(true);
  });

  it("switches receipts off and on for one conversation in the real user doc", async () => {
    await db.doc("conversations/rcpt-a_rcpt-b").set({ participants: ["rcpt-a", "rcpt-b"], readAt: {} });
    await db.doc("users/rcpt-a").set({ readReceipts: true, receiptsOff: { other_x: true } });
    const url = "/v1/conversations/rcpt-a_rcpt-b/read-receipts";
    expect((await call("PUT", url, "rcpt-a", { on: false })).statusCode).toBe(204);
    expect((await data("users/rcpt-a")).receiptsOff).toEqual({ other_x: true, "rcpt-a_rcpt-b": true });
    expect((await call("PUT", url, "rcpt-a", { on: true })).statusCode).toBe(204);
    expect(await data("users/rcpt-a")).toEqual({ readReceipts: true, receiptsOff: { other_x: true } });
  });

  it("shares nothing either way once one has blocked the other", async () => {
    const path = "conversations/rcpt-c_rcpt-d";
    await db.doc(path).set({ participants: ["rcpt-c", "rcpt-d"], readAt: {}, lastMessageAt: sent, lastSenderId: "rcpt-c" });
    await db.doc("profiles/rcpt-c").set({ name: "C", adult: true });
    await db.doc("profiles/rcpt-d").set({ name: "D", adult: true });
    expect((await call("PUT", "/v1/me/blocks/rcpt-d", "rcpt-c")).statusCode).toBe(204);
    const before = (await db.doc(path).get()).updateTime!;
    for (const uid of ["rcpt-d", "rcpt-c"]) {
      expect((await call("POST", "/v1/conversations/rcpt-c_rcpt-d/received", uid)).statusCode).toBe(204);
      expect((await call("POST", "/v1/conversations/rcpt-c_rcpt-d/read", uid)).statusCode).toBe(204);
      expect((await db.doc(`users/${uid}/dmReads/rcpt-c_rcpt-d`).get()).exists).toBe(true);
    }
    expect((await db.doc(path).get()).updateTime!.isEqual(before)).toBe(true);
  });
});
