// Ready-made cover designs (packages/shared/src/covers.ts) through the API:
// the caller's profile (PUT /v1/me/identity) and a team, group or club
// (PATCH /v1/teams/:id), against fakes.
import { coverPresets, searchKeywords } from "@stall10/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { coverPresetIds, listingView, profileView, searchProfileView } from "../src/browse/model.js";
import { FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.UTC(2026, 11, 3, 12);

function setup(writeLimits = false) {
  const store = new FakeStore(() => now);
  const users = new FakeUsers();
  const media = new FakeMediaStorage();
  const app = buildApp({ verifier: new FakeVerifier(), users, teams: new FakeTeamRepository(), store, media, now: () => now, writeLimits });
  const call = (method: "PUT" | "PATCH", url: string, body?: object, uid: string | null = "amy") =>
    app.inject({ method, url, ...(body && { payload: body }), headers: uid ? { authorization: `Bearer token:${uid}:Name ${uid}` } : {} });
  return { store, users, media, call };
}

let s: ReturnType<typeof setup>;

describe("the design list the browse model allows", () => {
  it("is the shared list", () => {
    expect([...coverPresetIds]).toEqual(coverPresets.map((p) => p.id));
  });
});

describe("profile cover design (PUT /v1/me/identity)", () => {
  const avatar = (id: string) =>
    s.store.put(`uploads/${id}`, { uid: "amy", purpose: "avatar", status: "ready", path: `users/amy/profile/${id}.jpg`, contentType: "image/jpeg" });
  const put = (body: object, uid: string | null = "amy") => s.call("PUT", "/v1/me/identity", body, uid);

  beforeEach(() => {
    s = setup();
    s.users.records.set("amy", { name: "Amy", email: "amy@x.test" });
    s.store.put("profiles/amy", { name: "Amy", username: "amyk" });
  });

  it("sets a design and answers it", async () => {
    const res = await put({ coverPreset: "grad-ocean" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ headerUrl: null, coverPreset: "grad-ocean" });
    expect(s.store.doc("profiles/amy")).toMatchObject({ coverPreset: "grad-ocean" });
    expect(s.store.doc("profiles/amy")).not.toHaveProperty("headerUrl");
  });

  it("accepts every design", async () => {
    for (const p of coverPresets) expect((await put({ coverPreset: p.id })).statusCode, p.id).toBe(200);
  });

  it("clears the design with null", async () => {
    await put({ coverPreset: "beach" });
    const res = await put({ coverPreset: null });
    expect(res.json()).toMatchObject({ coverPreset: null });
    expect(s.store.doc("profiles/amy")).not.toHaveProperty("coverPreset");
  });

  it("a header photo clears the design", async () => {
    await put({ coverPreset: "beach" });
    avatar("h1");
    const res = await put({ headerUploadId: "h1" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ headerUrl: expect.stringContaining("h1.jpg"), coverPreset: null });
    expect(s.store.doc("profiles/amy")).toMatchObject({ headerUrl: expect.stringContaining("h1.jpg") });
    expect(s.store.doc("profiles/amy")).not.toHaveProperty("coverPreset");
  });

  it("a design clears the header photo, and deletes its file", async () => {
    avatar("h1");
    s.media.files.set("users/amy/profile/h1.jpg", { data: Buffer.from("x") });
    await put({ headerUploadId: "h1" });
    const res = await put({ coverPreset: "park" });
    expect(res.json()).toMatchObject({ headerUrl: null, coverPreset: "park" });
    expect(s.store.doc("profiles/amy")).toMatchObject({ coverPreset: "park" });
    expect(s.store.doc("profiles/amy")).not.toHaveProperty("headerUrl");
    expect(s.media.files.has("users/amy/profile/h1.jpg")).toBe(false);
  });

  it("removing the header photo leaves the design alone", async () => {
    await put({ coverPreset: "park" });
    const res = await put({ headerUploadId: null });
    expect(res.json()).toMatchObject({ coverPreset: "park", headerUrl: null });
    expect(s.store.doc("profiles/amy")).toMatchObject({ coverPreset: "park" });
  });

  it("renaming leaves the design alone", async () => {
    await put({ coverPreset: "park" });
    expect((await put({ name: "Amy K" })).json()).toMatchObject({ name: "Amy K", coverPreset: "park" });
  });

  it("refuses an unknown id (400) and the wrong type", async () => {
    for (const bad of ["nope", "", "Beach", "beach ", "../x", 5, true, ["beach"], {}]) {
      expect((await put({ coverPreset: bad })).statusCode, JSON.stringify(bad)).toBe(400);
    }
    expect(s.store.doc("profiles/amy")).not.toHaveProperty("coverPreset");
  });

  it("refuses a photo and a design in one request", async () => {
    avatar("h1");
    expect((await put({ headerUploadId: "h1", coverPreset: "beach" })).statusCode).toBe(400);
    expect(s.store.doc("profiles/amy")).not.toHaveProperty("headerUrl");
    expect(s.store.doc("profiles/amy")).not.toHaveProperty("coverPreset");
  });

  it("a stored unknown id is read as none, not echoed", async () => {
    s.store.put("profiles/amy", { name: "Amy", username: "amyk", coverPreset: "<script>" });
    expect((await put({ name: "Amy K" })).json()).toMatchObject({ coverPreset: null });
  });

  it("needs a signed-in caller, and only ever changes the caller's own profile", async () => {
    s.store.put("profiles/bob", { name: "Bob" });
    expect((await put({ coverPreset: "beach" }, null)).statusCode).toBe(401);
    await put({ coverPreset: "beach" }, "amy");
    expect(s.store.doc("profiles/bob")).not.toHaveProperty("coverPreset");
  });
});

describe("team, group and club cover design (PATCH /v1/teams/:id)", () => {
  const seed = (over: Record<string, unknown> = {}) => ({
    name: "The Haze",
    division: "open",
    level: "college",
    city: "Austin",
    ownerId: "owner",
    members: { owner: "owner", coach: "coach", p1: "player" },
    memberIds: ["owner", "coach", "p1"],
    memberNames: { owner: "Olive", coach: "Cody", p1: "Pat" },
    createdAt: new Date(now - 1000),
    ...over,
  });
  const patch = (body: object, uid = "owner", id = "t1") =>
    s.call("PATCH", `/v1/teams/${id}`, { name: "The Haze", level: "college", city: "Austin", ...body }, uid);
  const groupBody = (kind: "community" | "organization") =>
    seed({ name: "Pickup", level: "pickup", division: "mixed", kind, description: "", requiresApproval: false, location: null });

  beforeEach(() => {
    s = setup();
    s.store.put("teams/t1", seed());
    s.store.put("teamDirectory/t1", { name: "The Haze", division: "open" });
  });

  it("an admin sets a design: stored on the team and its listing", async () => {
    const res = await patch({ coverPreset: "night-game" }, "coach");
    expect(res.statusCode).toBe(200);
    expect(s.store.doc("teams/t1")).toMatchObject({ coverPreset: "night-game" });
    expect(s.store.doc("teamDirectory/t1")).toEqual({
      name: "The Haze",
      division: "open",
      level: "college",
      city: "Austin",
      coverPreset: "night-game",
      keywords: searchKeywords("The Haze Austin"),
    });
  });

  it("leaving it out keeps it; null clears it from both", async () => {
    await patch({ coverPreset: "solid-teal" });
    await patch({ city: "Dallas" });
    expect(s.store.doc("teams/t1")).toMatchObject({ coverPreset: "solid-teal", city: "Dallas" });
    expect(s.store.doc("teamDirectory/t1")).toMatchObject({ coverPreset: "solid-teal" });
    expect((await patch({ coverPreset: null })).statusCode).toBe(200);
    expect(s.store.doc("teams/t1")).not.toHaveProperty("coverPreset");
    expect(s.store.doc("teamDirectory/t1")).not.toHaveProperty("coverPreset");
  });

  it("works for groups and clubs (communities)", async () => {
    for (const kind of ["community", "organization"] as const) {
      s.store.put("teams/g1", groupBody(kind));
      s.store.put("teamDirectory/g1", { name: "Pickup" });
      const res = await s.call("PATCH", "/v1/teams/g1", { name: "Pickup", city: "Austin", coverPreset: "grad-dusk" }, "owner");
      expect(res.statusCode, kind).toBe(200);
      expect(s.store.doc("teams/g1")).toMatchObject({ coverPreset: "grad-dusk" });
      expect(s.store.doc("teamDirectory/g1")).toMatchObject({ coverPreset: "grad-dusk", kind });
    }
  });

  it("refuses an unknown id with 400 and changes nothing", async () => {
    for (const bad of ["nope", "", "Beach", 1, ["beach"]]) {
      expect((await patch({ coverPreset: bad })).statusCode, JSON.stringify(bad)).toBe(400);
    }
    expect(s.store.doc("teams/t1")).not.toHaveProperty("coverPreset");
  });

  it("a player who isn't an admin gets 403; so does an outsider; a visitor 401", async () => {
    expect((await patch({ coverPreset: "beach" }, "p1")).statusCode).toBe(403);
    expect((await patch({ coverPreset: "beach" }, "stranger")).statusCode).toBe(403);
    expect((await s.call("PATCH", "/v1/teams/t1", { name: "The Haze", level: "college", coverPreset: "beach" }, null)).statusCode).toBe(401);
    expect(s.store.doc("teams/t1")).not.toHaveProperty("coverPreset");
  });
});

describe("team, group and club cover only (PUT /v1/teams/:id/cover)", () => {
  const seed = (over: Record<string, unknown> = {}) => ({
    name: "The Haze",
    division: "open",
    level: "college",
    city: "Austin",
    ownerId: "owner",
    members: { owner: "owner", coach: "coach", p1: "player" },
    memberIds: ["owner", "coach", "p1"],
    memberNames: { owner: "Olive", coach: "Cody", p1: "Pat" },
    createdAt: new Date(now - 1000),
    ...over,
  });
  const put = (body: unknown, uid: string | null = "owner", id = "t1") => s.call("PUT", `/v1/teams/${id}/cover`, body as object, uid);

  beforeEach(() => {
    s = setup();
    s.store.put("teams/t1", seed());
    s.store.put("teamDirectory/t1", { name: "The Haze", division: "open" });
  });

  it("the owner and an admin set a design: stored on the team and its listing, answered", async () => {
    for (const uid of ["owner", "coach"]) {
      const res = await put({ coverPreset: "night-game" }, uid);
      expect(res.statusCode, uid).toBe(200);
      expect(res.json()).toEqual({ coverPreset: "night-game" });
    }
    expect(s.store.doc("teams/t1")).toMatchObject({ coverPreset: "night-game" });
    expect(s.store.doc("teamDirectory/t1")).toEqual({
      name: "The Haze",
      division: "open",
      level: "college",
      city: "Austin",
      coverPreset: "night-game",
      keywords: searchKeywords("The Haze Austin"),
    });
  });

  it("the same design again, or none again, writes nothing (security review B-1)", async () => {
    s.store.put("teams/t1", seed({ coverPreset: "beach" }));
    const listing = { ...s.store.doc("teamDirectory/t1") };
    const same = await put({ coverPreset: "beach" });
    expect(same.statusCode).toBe(200);
    expect(same.json()).toEqual({ coverPreset: "beach" });
    // Not rewritten: the stale-shaped listing seeded above is still there as it was.
    expect(s.store.doc("teamDirectory/t1")).toEqual(listing);

    s.store.put("teams/t1", seed());
    const none = await put({ coverPreset: null });
    expect(none.statusCode).toBe(200);
    expect(s.store.doc("teamDirectory/t1")).toEqual(listing);
    expect(s.store.doc("teams/t1")).not.toHaveProperty("coverPreset");
  });

  it("a plain member asking for the current design is still refused", async () => {
    s.store.put("teams/t1", seed({ coverPreset: "beach" }));
    expect((await put({ coverPreset: "beach" }, "p1")).statusCode).toBe(403);
  });

  it("is rate limited: the 11th change in a minute is 429", async () => {
    s = setup(true);
    s.store.put("teams/t1", seed());
    s.store.put("teamDirectory/t1", { name: "The Haze", division: "open" });
    const ids = coverPresets.map((p) => p.id);
    for (let i = 0; i < 10; i++) {
      expect((await put({ coverPreset: ids[i % ids.length] })).statusCode, `call ${i + 1}`).toBe(200);
    }
    expect((await put({ coverPreset: ids[10] })).statusCode).toBe(429);
  });

  it("changes nothing else on the team (name, city, level, division, members)", async () => {
    const before = { ...s.store.doc("teams/t1") };
    await put({ coverPreset: "beach" });
    expect(s.store.doc("teams/t1")).toEqual({ ...before, coverPreset: "beach" });
  });

  it("null clears it from both, answering null", async () => {
    await put({ coverPreset: "solid-teal" });
    const res = await put({ coverPreset: null });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ coverPreset: null });
    expect(s.store.doc("teams/t1")).not.toHaveProperty("coverPreset");
    expect(s.store.doc("teamDirectory/t1")).not.toHaveProperty("coverPreset");
  });

  it("accepts every design", async () => {
    for (const p of coverPresets) expect((await put({ coverPreset: p.id })).statusCode, p.id).toBe(200);
  });

  it("works for groups (no level) and clubs, leaving their fields alone", async () => {
    for (const kind of ["community", "organization"] as const) {
      s.store.put("teams/g1", seed({ name: "Pickup", level: undefined, division: "mixed", kind, description: "Sundays", requiresApproval: true, location: null }));
      s.store.put("teamDirectory/g1", { name: "Pickup" });
      const before = { ...s.store.doc("teams/g1") };
      const res = await put({ coverPreset: "grad-dusk" }, "owner", "g1");
      expect(res.statusCode, kind).toBe(200);
      expect(s.store.doc("teams/g1")).toEqual({ ...before, coverPreset: "grad-dusk" });
      expect(s.store.doc("teamDirectory/g1")).toMatchObject({ coverPreset: "grad-dusk", kind, description: "Sundays" });
    }
  });

  it("a plain member and an outsider get 403, a visitor 401, an unknown team 404; nothing changes", async () => {
    expect((await put({ coverPreset: "beach" }, "p1")).statusCode).toBe(403);
    expect((await put({ coverPreset: "beach" }, "stranger")).statusCode).toBe(403);
    expect((await put({ coverPreset: "beach" }, null)).statusCode).toBe(401);
    expect((await put({ coverPreset: "beach" }, "owner", "nope")).statusCode).toBe(404);
    expect(s.store.doc("teams/t1")).not.toHaveProperty("coverPreset");
    expect(s.store.doc("teamDirectory/t1")).not.toHaveProperty("coverPreset");
  });

  it("refuses a bad id, a missing or extra key and a non-object with 400", async () => {
    for (const bad of [{ coverPreset: "nope" }, { coverPreset: "" }, { coverPreset: "Beach" }, { coverPreset: 1 }, { coverPreset: ["beach"] }, {}, { coverPreset: "beach", name: "X" }, { name: "X" }, "beach"]) {
      expect((await put(bad)).statusCode, JSON.stringify(bad)).toBe(400);
    }
    expect(s.store.doc("teams/t1")).not.toHaveProperty("coverPreset");
    expect(s.store.doc("teams/t1")).toMatchObject({ name: "The Haze" });
  });

  it("a hidden official organization keeps no listing", async () => {
    s.store.put("teams/hy1", seed({ name: "Hylite", kind: "organization", official: true, hidden: true, level: undefined, division: "mixed" }));
    s.store.put("teamDirectory/hy1", { name: "Hylite" });
    expect((await put({ coverPreset: "park" }, "owner", "hy1")).statusCode).toBe(200);
    expect(s.store.doc("teams/hy1")).toMatchObject({ coverPreset: "park" });
    expect(s.store.doc("teamDirectory/hy1")).toBeUndefined();
  });

  it("leaves every other field untouched even when stored values are unusual, for a team, a community and an organization", async () => {
    const odd = { name: "  Legacy NAME  shit ", city: "", description: "d", requiresApproval: true, location: { address: "a", lat: 1, lng: 2 } };
    for (const [id, over] of [
      ["x1", { ...odd, requiresApproval: undefined, location: undefined, description: undefined }],
      ["x2", { ...odd, kind: "community", level: "pickup", division: "womens" }],
      ["x3", { ...odd, kind: "organization", level: "weird", division: "mixed" }],
    ] as const) {
      s.store.put(`teams/${id}`, seed(over));
      const before = { ...s.store.doc(`teams/${id}`) };
      expect((await put({ coverPreset: "park" }, "owner", id)).statusCode, id).toBe(200);
      expect(s.store.doc(`teams/${id}`), id).toEqual({ ...before, coverPreset: "park" });
    }
  });

  it("a team with a legacy unfiltered name still saves a cover, its name unchanged", async () => {
    s.store.put("teams/t1", seed({ name: "Legacy shit Team" }));
    expect((await put({ coverPreset: "beach" })).statusCode).toBe(200);
    expect(s.store.doc("teams/t1")).toMatchObject({ name: "Legacy shit Team", coverPreset: "beach" });
  });

  it("PATCH still accepts coverPreset (older app builds)", async () => {
    const res = await s.call("PATCH", "/v1/teams/t1", { name: "The Haze", level: "college", city: "Austin", coverPreset: "park" }, "owner");
    expect(res.statusCode).toBe(200);
    expect(s.store.doc("teams/t1")).toMatchObject({ coverPreset: "park" });
  });
});

describe("public responses", () => {
  it("a profile card carries a known design, private or not, and drops an unknown one", () => {
    expect(profileView({ name: "Pat", coverPreset: "beach" })).toMatchObject({ coverPreset: "beach" });
    expect(profileView({ name: "Sam", private: true, coverPreset: "park" })).toEqual({ name: "Sam", coverPreset: "park", private: true });
    expect(profileView({ name: "Pat", coverPreset: "nope" })).not.toHaveProperty("coverPreset");
    expect(profileView({ name: "Pat", coverPreset: 4 })).not.toHaveProperty("coverPreset");
    expect(profileView({ name: "Pat" })).not.toHaveProperty("coverPreset");
  });

  it("a listing carries a known design and drops an unknown one", () => {
    expect(listingView({ name: "T", coverPreset: "solid-amber", keywords: ["t"] })).toEqual({ name: "T", coverPreset: "solid-amber" });
    expect(listingView({ name: "T", coverPreset: "../evil" })).toEqual({ name: "T" });
  });

  // COV-7 (owner-approved 2026-12-10): reverses the old "search cards don't carry it" pin.
  it("search cards carry a known design and drop an unknown one", () => {
    expect(searchProfileView({ name: "Pat", coverPreset: "beach" })).toEqual({ name: "Pat", coverPreset: "beach" });
    expect(searchProfileView({ name: "Pat", coverPreset: "nope" })).toEqual({ name: "Pat" });
    expect(searchProfileView({ name: "Pat", coverPreset: 4 })).toEqual({ name: "Pat" });
  });

  it("a private search card carries the cover and nothing more", () => {
    expect(searchProfileView({ name: "Sam", private: true, coverPreset: "park", bio: "hi", hometown: "X", keywords: ["sam"] }))
      .toEqual({ name: "Sam", coverPreset: "park", private: true });
  });

  it("a search card without cover fields has no cover keys", () => {
    const card = searchProfileView({ name: "Pat", username: "pat" });
    expect(card).not.toHaveProperty("coverPreset");
    expect(card).not.toHaveProperty("headerUrl");
  });
});
