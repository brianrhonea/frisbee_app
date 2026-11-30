// Duplicate prevention against the Firestore and Auth emulators (pnpm
// test:emulator): the real batch create and ALREADY_EXISTS (code 6) in
// FirestoreTeamRepository, the real transaction create in FirestoreDocStore,
// and real concurrent requests. The in-memory cases are in
// idempotent_creates.test.ts, teams.test.ts, membership.test.ts and
// calendar.test.ts.
import { randomBytes } from "node:crypto";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { BrowseRepository } from "../src/browse/repository.js";
import { FirestoreCalendarRepository } from "../src/calendar/repository.js";
import { FirestoreDocStore } from "../src/firestore_store.js";
import { FirestoreRateLimiter } from "../src/limits/limiter.js";
import { LocalCipher } from "../src/personal/cipher.js";
import { FirestoreTeamRepository } from "../src/teams/repository.js";

const projectId = "demo-stall10";
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!process.env.FIRESTORE_EMULATOR_HOST || !authHost) {
  throw new Error("Run with `pnpm test:emulator` (needs the Firestore and Auth emulators).");
}

const firebase = initializeApp({ projectId }, "idempotent-emulator-test");
const db = getFirestore(firebase);
const auth = getAuth(firebase);
const cipher = new LocalCipher(randomBytes(32).toString("base64"));
const app = buildApp({
  writeLimits: false,
  verifier: {
    async verifyIdToken(token) {
      const t = await auth.verifyIdToken(token);
      return { uid: t.uid, name: t.name as string | undefined, email: t.email, emailVerified: t.email_verified === true, ...(t.ageOk === true && { ageOk: true }), ...(typeof t.terms === "number" && { terms: t.terms }) };
    },
    async verifyAppCheck() {},
  },
  users: {
    async lookup(uid) {
      // As server.ts: no such account is null.
      const u = await auth.getUser(uid).catch(() => null);
      return u ? { name: u.displayName, email: u.email } : null;
    },
  },
  teams: new FirestoreTeamRepository(db),
  store: new FirestoreDocStore(db),
  calendar: new FirestoreCalendarRepository(db),
  browse: { repo: {} as BrowseRepository, limiter: new FirestoreRateLimiter(db), imageUrl: (p) => p },
  personal: cipher,
});

async function idTokenFor(uid: string, displayName: string): Promise<string> {
  await auth.createUser({ uid, displayName, email: `${uid}@x.test`, emailVerified: true });
  const custom = await auth.createCustomToken(uid, { ageOk: true, terms: 1 });
  const res = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  return ((await res.json()) as { idToken: string }).idToken;
}

let u1: string;
let u2: string;
const call = (method: "POST" | "PATCH", url: string, body: object, token: string) =>
  app.inject({ method, url, payload: body, headers: { authorization: `Bearer ${token}` } });

const team = { name: "Emulator Haze", division: "open", level: "youth", city: "Austin" };
const data = async (path: string) => (await db.doc(path).get()).data();
const count = async (collection: string) => (await db.collection(collection).get()).size;

beforeAll(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`http://${authHost}/emulator/v1/projects/${projectId}/accounts`, { method: "DELETE" });
  u1 = await idTokenFor("u1", "Pat Lee");
  u2 = await idTokenFor("u2", "Sam Ray");
  await db.doc("profiles/u1").set({ name: "Pat Lee" });
  await db.doc("profiles/u2").set({ name: "Sam Ray" });
});

afterAll(async () => {
  await app.close();
  await deleteApp(firebase);
});

describe("POST /v1/teams with a client id", () => {
  it("creates every document under the id, with no id field in any of them", async () => {
    const res = await call("POST", "/v1/teams", { ...team, id: "emuteam1" }, u1);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ id: "emuteam1" });
    for (const path of ["teams/emuteam1", "teamDirectory/emuteam1", "teams/emuteam1/chats/general", "teams/emuteam1/chatFolders/voice"]) {
      const d = await data(path);
      expect(d, path).toBeDefined();
      expect(d, path).not.toHaveProperty("id");
    }
    expect((await data("teams/emuteam1"))!.ownerId).toBe("u1");
  });

  it("answers the same person's replay with the same id, and changes nothing", async () => {
    const before = await Promise.all(["teams/emuteam1", "teamDirectory/emuteam1", "teams/emuteam1/chats/general"].map(data));
    const teams = await count("teams");
    const replay = await call("POST", "/v1/teams", { ...team, name: "Changed Name", id: "emuteam1" }, u1);
    expect(replay.statusCode).toBe(201);
    expect(replay.json()).toEqual({ id: "emuteam1" });
    // Even the exact same name, which the team's own listing now holds.
    expect((await call("POST", "/v1/teams", { ...team, id: "emuteam1" }, u1)).statusCode).toBe(201);
    expect(await Promise.all(["teams/emuteam1", "teamDirectory/emuteam1", "teams/emuteam1/chats/general"].map(data))).toEqual(before);
    expect(await count("teams")).toBe(teams);
  });

  it("refuses another person's replay with a plain 409, and writes nothing", async () => {
    const before = await data("teams/emuteam1");
    const res = await call("POST", "/v1/teams", { ...team, name: "Not Yours", id: "emuteam1" }, u2);
    expect(res.statusCode).toBe(409);
    expect(JSON.stringify(res.json())).not.toContain("Emulator Haze");
    expect(await data("teams/emuteam1")).toEqual(before);
    expect((await data("teams/emuteam1"))!.ownerId).toBe("u1");
  });

  it("keeps a name clash a 409 under a new id", async () => {
    const res = await call("POST", "/v1/teams", { ...team, id: "emuteam2" }, u2);
    expect(res.statusCode).toBe(409);
    expect(await data("teams/emuteam2")).toBeUndefined();
  });

  it("makes one team, and answers both, when the same person's two requests race", async () => {
    const body = { ...team, name: "Race Club", id: "emurace1" };
    const both = await Promise.all([call("POST", "/v1/teams", body, u1), call("POST", "/v1/teams", body, u1)]);
    expect(both.map((r) => r.statusCode)).toEqual([201, 201]);
    expect(both.map((r) => r.json().id)).toEqual(["emurace1", "emurace1"]);
    expect((await data("teams/emurace1"))!.ownerId).toBe("u1");
    expect(await db.collection("teamDirectory").where("name", "==", "Race Club").get().then((s) => s.size)).toBe(1);
  });

  it("gives one person the team and the other a 409 when two people race for an id", async () => {
    const both = await Promise.all([
      call("POST", "/v1/teams", { ...team, name: "Left Club", id: "emurace2" }, u1),
      call("POST", "/v1/teams", { ...team, name: "Right Club", id: "emurace2" }, u2),
    ]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    const winner = both.findIndex((r) => r.statusCode === 201) === 0 ? "u1" : "u2";
    expect((await data("teams/emurace2"))!.ownerId).toBe(winner);
  });

  it("still mints an id without one, and refuses a bad one", async () => {
    const res = await call("POST", "/v1/teams", { ...team, name: "Minted Club" }, u1);
    expect(res.statusCode).toBe(201);
    expect(await data(`teams/${res.json().id}`)).toBeDefined();
    expect((await call("POST", "/v1/teams", { ...team, name: "Bad Id Club", id: "has space" }, u1)).statusCode).toBe(400);
  });
});

describe("POST /v1/teams/:orgId/linked-teams with a client id", () => {
  const body = { name: "Haze JV", division: "open", level: "youth", city: "Austin", roles: [] as string[] };
  let org: string;

  beforeAll(async () => {
    const res = await call("POST", "/v1/teams", { name: "St Mary Emulator", kind: "organization" }, u1);
    expect(res.statusCode).toBe(201);
    org = res.json().id;
  });

  it("creates the team under the id and links it; a replay is the same success and writes nothing", async () => {
    const first = await call("POST", `/v1/teams/${org}/linked-teams`, { ...body, id: "emujv1" }, u1);
    expect(first.statusCode).toBe(201);
    expect(first.json()).toEqual({ id: "emujv1" });
    for (const path of ["teams/emujv1", "teamDirectory/emujv1"]) expect(await data(path), path).not.toHaveProperty("id");
    expect((await data("teams/emujv1"))).toMatchObject({ orgId: org, ownerId: "u1" });
    expect((await data(`teams/${org}`))!.linkedTeams).toHaveProperty("emujv1");
    const before = await Promise.all([`teams/emujv1`, `teams/${org}`].map(data));
    const replay = await call("POST", `/v1/teams/${org}/linked-teams`, { ...body, name: "Changed", id: "emujv1" }, u1);
    expect(replay.statusCode).toBe(201);
    expect(replay.json()).toEqual({ id: "emujv1" });
    expect(await Promise.all([`teams/emujv1`, `teams/${org}`].map(data))).toEqual(before);
  });

  it("refuses another person's replay, and a replay into another community, with a 409", async () => {
    const before = await data("teams/emujv1");
    expect((await call("POST", `/v1/teams/${org}/linked-teams`, { ...body, name: "Other", id: "emujv1" }, u2)).statusCode).toBe(409);
    const other = await call("POST", "/v1/teams", { name: "Second Org Emulator", kind: "organization" }, u1);
    const res = await call("POST", `/v1/teams/${other.json().id}/linked-teams`, { ...body, id: "emujv1" }, u1);
    expect(res.statusCode).toBe(409);
    expect((await data(`teams/${other.json().id}`))!.linkedTeams ?? {}).toEqual({});
    expect(await data("teams/emujv1")).toEqual(before);
  });

  it("makes one team when two requests with the same id race", async () => {
    const both = await Promise.all([
      call("POST", `/v1/teams/${org}/linked-teams`, { ...body, name: "Race JV", id: "emujvrace" }, u1),
      call("POST", `/v1/teams/${org}/linked-teams`, { ...body, name: "Race JV", id: "emujvrace" }, u1),
    ]);
    expect(both.map((r) => r.statusCode)).toEqual([201, 201]);
    expect(Object.keys((await data(`teams/${org}`))!.linkedTeams).filter((k) => k === "emujvrace")).toHaveLength(1);
  });
});

describe("the transaction-create routes with a client id", () => {
  it("chat room: a replay is 409 and a race leaves one room", async () => {
    const url = "/v1/teams/emuteam1/chat-rooms";
    const room = { name: "Lines", access: { readRoles: ["everyone"], writeRoles: ["everyone"] } };
    const first = await call("POST", url, { ...room, id: "emuroom1" }, u1);
    expect(first.statusCode).toBe(201);
    expect(await data("teams/emuteam1/chats/emuroom1")).not.toHaveProperty("id");
    const stored = await data("teams/emuteam1/chats/emuroom1");
    const replay = await call("POST", url, { ...room, name: "Changed", id: "emuroom1" }, u1);
    expect(replay.statusCode).toBe(409);
    expect(replay.json().error.code).toBe("already_exists");
    expect(await data("teams/emuteam1/chats/emuroom1")).toEqual(stored);
    const both = await Promise.all([call("POST", url, { ...room, id: "emuroom2" }, u1), call("POST", url, { ...room, id: "emuroom2" }, u1)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(await db.doc("teams/emuteam1/chats/emuroom2").get().then((s) => s.exists)).toBe(true);
  });

  it("meeting: a replay is 409, another person is refused, and a race leaves one", async () => {
    const url = "/v1/teams/emuteam1/meetings";
    const meeting = { title: "Film session", startsAt: "2026-11-20T19:00:00.000Z" };
    expect((await call("POST", url, { ...meeting, id: "emumeet1" }, u1)).statusCode).toBe(201);
    expect((await call("POST", url, { ...meeting, title: "Changed", id: "emumeet1" }, u1)).statusCode).toBe(409);
    expect((await call("POST", url, { ...meeting, title: "Changed", id: "emumeet1" }, u2)).statusCode).toBe(403);
    expect((await data("teams/emuteam1/meetings/emumeet1"))!.title).toBe("Film session");
    const both = await Promise.all([call("POST", url, { ...meeting, id: "emumeet2" }, u1), call("POST", url, { ...meeting, id: "emumeet2" }, u1)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  });

  it("calendar: a replay is 409 and a race leaves one; a person's uid is never free", async () => {
    const url = "/v1/me/calendars";
    expect((await call("POST", url, { name: "Training", id: "emucal1abcdefghijklm" }, u1)).statusCode).toBe(201);
    expect((await call("POST", url, { name: "Changed", id: "emucal1abcdefghijklm" }, u1)).statusCode).toBe(409);
    expect((await call("POST", url, { name: "Changed", id: "emucal1abcdefghijklm" }, u2)).statusCode).toBe(409);
    expect((await data("calendars/emucal1abcdefghijklm"))).toMatchObject({ name: "Training", ownerId: "u1" });
    const both = await Promise.all([call("POST", url, { name: "Race", id: "emucal2abcdefghijklm" }, u1), call("POST", url, { name: "Race", id: "emucal2abcdefghijklm" }, u1)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    // Auth uids are 28 characters: a client id is 20, and never an Auth account's.
    expect((await call("POST", url, { name: "Squat", id: "u2" }, u1)).statusCode).toBe(400);
    expect((await data("calendars/u2"))!.ownerId).toBe("u2");
    await auth.createUser({ uid: "authuser123456789012", email: "a20@x.test" });
    expect((await call("POST", url, { name: "Squat", id: "authuser123456789012" }, u1)).statusCode).toBe(409);
    expect(await data("calendars/authuser123456789012")).toBeUndefined();
  });

  it("a squatted calendars/{uid} never becomes someone's My calendar; their events stay in users/{uid}/events", async () => {
    const u3 = await idTokenFor("u3", "Tia Moss");
    // No profile, and a document at calendars/u3 owned by u1, as a pre-guard squat would leave.
    await db.doc("calendars/u3").set({ ownerId: "u1", name: "Squatted", color: "red", members: { u1: "owner" }, memberIds: ["u1"], pending: {} });
    const list = await app.inject({ method: "GET", url: "/v1/me/calendars", headers: { authorization: `Bearer ${u3}` } });
    expect(list.statusCode).toBe(200);
    expect(list.json().calendars).toHaveLength(1);
    expect(list.json().calendars[0]).toMatchObject({ id: "u3", name: "My calendar", isDefault: true });
    const add = await call("POST", "/v1/calendars/u3/events", { title: "Run", type: "workout", startsAt: "2026-11-15T17:00:00.000Z" }, u3);
    expect(add.statusCode).toBe(201);
    expect(await data(`users/u3/events/${add.json().id}`)).toMatchObject({ title: "Run" });
    expect((await db.collection("calendars/u3/events").get()).size).toBe(0);
    expect(await data("calendars/u3")).toMatchObject({ ownerId: "u1", name: "Squatted", memberIds: ["u1"] });
    // The chain: inviting the victim into it is refused.
    const invite = await app.inject({ method: "POST", url: "/v1/calendars/u3/invites", payload: { uid: "u3", role: "edit" }, headers: { authorization: `Bearer ${u1}` } });
    expect(invite.statusCode).toBe(400);
  });
});
