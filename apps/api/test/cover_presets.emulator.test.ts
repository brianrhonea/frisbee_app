// Ready-made cover designs against the Firestore emulator (pnpm test:emulator):
// the real transactions and delete sentinels in FirestoreDocStore, and the
// documents as stored. Uses its own ids (cv-*).
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { FirestoreDocStore } from "../src/firestore_store.js";
import { FakeMediaStorage, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with `pnpm test:emulator`.");

const firebase = initializeApp({ projectId: "demo-stall10" }, "cover-presets-emulator-test");
const db = getFirestore(firebase);
const users = new FakeUsers();
const media = new FakeMediaStorage();
const app = buildApp({ verifier: new FakeVerifier(), users, teams: new FakeTeamRepository(), store: new FirestoreDocStore(db), media, writeLimits: false });
const call = (method: "PUT" | "PATCH", url: string, uid: string, body: object) =>
  app.inject({ method, url, payload: body, headers: { authorization: `Bearer token:${uid}:Name ${uid}` } });

beforeAll(async () => {
  users.records.set("cv-amy", { name: "Amy", email: "amy@x.test" });
  await db.doc("profiles/cv-amy").set({ name: "Amy", username: "cvamy" });
  await db.doc("uploads/cv-h1").set({ uid: "cv-amy", purpose: "avatar", status: "ready", path: "users/cv-amy/profile/h1.jpg", contentType: "image/jpeg" });
  await db.doc("teams/cv-t1").set({
    name: "Cover Team",
    division: "open",
    level: "college",
    city: "Austin",
    ownerId: "cv-own",
    members: { "cv-own": "owner", "cv-p": "player" },
    memberIds: ["cv-own", "cv-p"],
    memberNames: { "cv-own": "O", "cv-p": "P" },
  });
});
afterAll(async () => {
  await app.close();
  await deleteApp(firebase);
});

describe("cover designs on the emulator", () => {
  it("a profile's design and header photo replace each other", async () => {
    expect((await call("PUT", "/v1/me/identity", "cv-amy", { coverPreset: "disc-closeup" })).statusCode).toBe(200);
    let doc = (await db.doc("profiles/cv-amy").get()).data()!;
    expect(doc).toMatchObject({ coverPreset: "disc-closeup" });
    expect(doc).not.toHaveProperty("headerUrl");

    expect((await call("PUT", "/v1/me/identity", "cv-amy", { headerUploadId: "cv-h1" })).statusCode).toBe(200);
    doc = (await db.doc("profiles/cv-amy").get()).data()!;
    expect(doc.headerUrl).toContain("h1.jpg");
    expect(doc).not.toHaveProperty("coverPreset");

    expect((await call("PUT", "/v1/me/identity", "cv-amy", { coverPreset: "beach" })).statusCode).toBe(200);
    doc = (await db.doc("profiles/cv-amy").get()).data()!;
    expect(doc).toMatchObject({ coverPreset: "beach" });
    expect(doc).not.toHaveProperty("headerUrl");
    expect((await call("PUT", "/v1/me/identity", "cv-amy", { coverPreset: "nope" })).statusCode).toBe(400);
  });

  it("a team's design is stored on the team and its listing, and cleared from both", async () => {
    const body = { name: "Cover Team", level: "college", city: "Austin" };
    expect((await call("PATCH", "/v1/teams/cv-t1", "cv-p", { ...body, coverPreset: "park" })).statusCode).toBe(403);
    expect((await call("PATCH", "/v1/teams/cv-t1", "cv-own", { ...body, coverPreset: "park" })).statusCode).toBe(200);
    expect((await db.doc("teams/cv-t1").get()).data()).toMatchObject({ coverPreset: "park" });
    expect((await db.doc("teamDirectory/cv-t1").get()).data()).toMatchObject({ coverPreset: "park" });
    expect((await call("PATCH", "/v1/teams/cv-t1", "cv-own", { ...body, coverPreset: null })).statusCode).toBe(200);
    expect((await db.doc("teams/cv-t1").get()).data()).not.toHaveProperty("coverPreset");
    expect((await db.doc("teamDirectory/cv-t1").get()).data()).not.toHaveProperty("coverPreset");
  });

  it("PUT /cover sets and clears only the design, on the team and its listing", async () => {
    const before = (await db.doc("teams/cv-t1").get()).data()!;
    expect((await call("PUT", "/v1/teams/cv-t1/cover", "cv-p", { coverPreset: "beach" })).statusCode).toBe(403);
    const res = await call("PUT", "/v1/teams/cv-t1/cover", "cv-own", { coverPreset: "beach" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ coverPreset: "beach" });
    expect((await db.doc("teams/cv-t1").get()).data()).toEqual({ ...before, coverPreset: "beach" });
    expect((await db.doc("teamDirectory/cv-t1").get()).data()).toMatchObject({ coverPreset: "beach", name: "Cover Team" });
    expect((await call("PUT", "/v1/teams/cv-t1/cover", "cv-own", { coverPreset: "nope" })).statusCode).toBe(400);
    expect((await call("PUT", "/v1/teams/cv-t1/cover", "cv-own", { coverPreset: null })).statusCode).toBe(200);
    expect((await db.doc("teams/cv-t1").get()).data()).toEqual(before);
    expect((await db.doc("teamDirectory/cv-t1").get()).data()).not.toHaveProperty("coverPreset");
  });
});
