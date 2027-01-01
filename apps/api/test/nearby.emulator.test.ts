// "Near you" against the Firestore emulator: the real reads (the directory and the opted-in members with
// field masks, single-field queries only), the fresh checks, and the setting, end to end. Own ids (ny-*),
// around Fairbanks so other suites' teams stay out of the way. Run with `pnpm test:emulator`.
// (The emulator doesn't enforce indexes; these need only the automatic single-field ones.)
import type { NearbyPage } from "@stall10/shared";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { FirestoreDocStore } from "../src/firestore_store.js";
import { places } from "../src/places/places.js";
import { FirestoreDocQueries } from "../src/queries.js";
import { FirestoreTeamRepository } from "../src/teams/repository.js";
import { FakeUsers, FakeVerifier } from "./fakes.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with `pnpm test:emulator` (needs the Firestore emulator).");

class Users extends FakeUsers {
  async ageOkOf(uids: string[]) {
    return new Set(uids.filter((u) => u !== "ny-minor"));
  }
}

const firebase = initializeApp({ projectId: "demo-stall10" }, "nearby-emulator-test");
const db = getFirestore(firebase);
const app = buildApp({
  verifier: new FakeVerifier(),
  users: new Users(),
  teams: new FirestoreTeamRepository(db),
  store: new FirestoreDocStore(db),
  queries: new FirestoreDocQueries(db),
  writeLimits: false,
});
const fairbanks = places().resolve("Fairbanks, AK")!.id;
const headers = { authorization: "Bearer token:ny-me" };
const ask = (place: string) => app.inject({ method: "POST", url: "/v1/me/nearby", headers, payload: { place, miles: 25 } });
const get = async () => {
  const res = await ask(fairbanks);
  expect(res.statusCode, res.body).toBe(200);
  const page = res.json() as NearbyPage;
  const mine = <T>(list: T[], id: (x: T) => string) => list.map(id).filter((x) => x.startsWith("ny-"));
  return {
    communities: mine(page.communities, (c) => c.listing.id),
    teams: mine(page.teams, (t) => t.listing.id),
    athletes: mine(page.athletes, (a) => a.uid),
    page,
  };
};

const team = async (id: string, extra: Record<string, unknown> = {}) => {
  const shared = { name: id, kind: "team", level: "club", city: "Fairbanks, AK", ...extra };
  await db.doc(`teams/${id}`).set({ ...shared, ownerId: "ny-owner", memberIds: ["ny-owner"] });
  await db.doc(`teamDirectory/${id}`).set({ ...shared, keywords: [id] });
};

beforeAll(async () => {
  await team("ny-team");
  await team("ny-mine");
  await db.doc("teams/ny-mine").update({ memberIds: ["ny-owner", "ny-me"] });
  await team("ny-followed");
  await db.doc("users/ny-me/follows/team_ny-followed").set({ key: "team_ny-followed", type: "team", targetId: "ny-followed" });
  await team("ny-club", { kind: "community", level: "recreational", requiresApproval: true });
  await team("ny-youth", { level: "youth" });
  for (const uid of ["ny-me", "ny-pat", "ny-out", "ny-minor", "ny-blocked", "ny-private"]) {
    await db.doc(`users/${uid}`).set({ email: `${uid}@x.test`, ...(uid !== "ny-out" && { suggestNearby: true }) });
    await db.doc(`profiles/${uid}`).set({ name: uid, hometown: "Fairbanks, AK", ...(uid === "ny-private" && { private: true }) });
  }
  await db.doc("users/ny-me/blocks/ny-blocked").set({ mine: true });
});
afterAll(async () => {
  await deleteApp(firebase);
});

describe("near you on the emulator", () => {
  it("finds the teams, communities and opted-in players, without what's excluded", async () => {
    const found = await get();
    expect(found.teams).toEqual(["ny-team"]);
    expect(found.communities).toEqual(["ny-club"]);
    expect(found.athletes).toEqual(["ny-pat"]);
  });

  it("turning the setting on and off takes effect, at once when off", async () => {
    const put = (uid: string, on: boolean) =>
      app.inject({ method: "PUT", url: "/v1/me/suggest-nearby", headers: { authorization: `Bearer token:${uid}` }, payload: { on } });
    expect((await put("ny-pat", false)).statusCode).toBe(204);
    expect((await db.doc("users/ny-pat").get()).data()).toEqual({ email: "ny-pat@x.test", suggestNearby: false });
    expect((await get()).athletes).toEqual([]);
    expect((await put("ny-pat", true)).statusCode).toBe(204);
    expect((await get()).athletes).toEqual(["ny-pat"]);
  });

  it("marks a group the member has asked to join", async () => {
    expect((await get()).page.communities.find((c) => c.listing.id === "ny-club")!.requested).toBeUndefined();
    await db.doc("teams/ny-club/joinRequests/ny-me").set({ name: "Me", createdAt: new Date() });
    expect((await get()).page.communities.find((c) => c.listing.id === "ny-club")!.requested).toBe(true);
  });

  it("answers 400 unknown_place to a place the list doesn't have", async () => {
    const res = await ask("t000000000000");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("unknown_place");
  });

  it("drops a group whose owner is suspended", async () => {
    await db.doc("limits/ny-owner").set({ suspended: true });
    expect((await get()).communities).toEqual([]);
    await db.doc("limits/ny-owner").delete();
    expect((await get()).communities).toEqual(["ny-club"]);
  });

  it("drops a team as soon as its page is off", async () => {
    await db.doc("teams/ny-team").update({ publicPage: false });
    expect((await get()).teams).toEqual([]);
  });
});
