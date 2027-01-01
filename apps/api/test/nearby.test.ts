// "Near you" (docs/specifications/contracts/near-you.md): POST /v1/places/search, POST /v1/places/nearest,
// POST /v1/me/nearby and PUT /v1/me/suggest-nearby, with every exclusion of contract section 2. The real
// place list; FakeStore for everything else.
import { nearbyMax, type NearbyPage, termsVersion, unknownPlaceCode } from "@stall10/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { configurePhotoTrust } from "../src/media/photo_url.js";
import { fartherMax, nearbyCacheMs, NearbyService } from "../src/nearby/service.js";
import { places } from "../src/places/places.js";
import { listDocQueries } from "../src/queries.js";
import type { Data } from "../src/store.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const denver = places().resolve("Denver, CO")!.id;
const boulder = places().resolve("Boulder, CO")!.id;
const fairbanks = places().resolve("Fairbanks, AK")!.id;

class Users extends FakeUsers {
  /** Accounts without the ageOk claim. */
  minors = new Set<string>();
  broken = false;
  async ageOkOf(uids: string[]) {
    if (this.broken) throw new Error("auth is down");
    return new Set(uids.filter((u) => !this.minors.has(u)));
  }
}

function setup(users: FakeUsers = new Users(), accountGateMode: "enforce" | "report" = "enforce") {
  let time = Date.UTC(2027, 0, 1, 12);
  const now = () => time;
  const store = new FakeStore(now);
  const app = buildApp({ verifier: new FakeVerifier(), users, teams: new FakeTeamRepository(), store, now, accountGateMode });
  const call = (method: "GET" | "POST" | "PUT", url: string, options: { uid?: string | null; kind?: string; payload?: unknown } = {}) => {
    const { uid = "me", kind = "token", payload } = options;
    // A signed-in member has their users document (nearby refuses a token whose account is gone).
    if (uid && url === "/v1/me/nearby" && !store.doc(`users/${uid}`)) store.put(`users/${uid}`, {});
    return app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }), headers: uid ? { authorization: `Bearer ${kind}:${uid}` } : {} });
  };
  const nearby = async (place = denver, miles = 25, uid = "me") => {
    const res = await call("POST", "/v1/me/nearby", { uid, payload: { place, miles } });
    expect(res.statusCode, res.body).toBe(200);
    return res.json() as NearbyPage;
  };
  /** Seeds a team or community: its team doc and the listing that mirrors it. */
  const team = (id: string, city: unknown, extra: Data = {}, listing: Data = {}) => {
    const shared = { name: id, kind: "team", level: "club", city, ...extra };
    store.put(`teams/${id}`, { ownerId: "owner", memberIds: ["owner"], ...shared });
    store.put(`teamDirectory/${id}`, { ...shared, keywords: [id], ...listing });
  };
  const community = (id: string, city: unknown, extra: Data = {}, listing: Data = {}) => team(id, city, { kind: "community", level: "recreational", ...extra }, listing);
  /** Seeds an opted-in player with a public profile. */
  const athlete = (uid: string, hometown: unknown, profile: Data = {}) => {
    store.put(`users/${uid}`, { suggestNearby: true, email: `${uid}@x.test` });
    store.put(`profiles/${uid}`, { name: uid.toUpperCase(), username: uid, hometown, ...profile });
  };
  const teamIds = async (place = denver, miles = 25) => (await nearby(place, miles)).teams.map((t) => t.listing.id);
  // Sorted: equally near athletes take turns from day to day.
  const athleteIds = async (place = denver, miles = 25) => (await nearby(place, miles)).athletes.map((a) => a.uid).sort();
  return { app, store, users: users as Users, call, nearby, team, community, athlete, teamIds, athleteIds, now, pass: (ms: number) => (time += ms) };
}

let s: ReturnType<typeof setup>;
beforeEach(() => {
  configurePhotoTrust([]);
  s = setup();
});

const here = { place: denver, miles: 25 };

describe("who may ask", () => {
  const routes = [
    ["POST", "/v1/places/search", { q: "den" }],
    ["POST", "/v1/places/nearest", { lat: 39.74, lng: -104.99 }],
    ["POST", "/v1/me/nearby", here],
    ["PUT", "/v1/me/suggest-nearby", { on: false }],
  ] as const;

  it.each(routes)("%s %s needs a signed-in caller", async (method, url, payload) => {
    expect((await s.call(method, url, { uid: null, payload })).statusCode).toBe(401);
    expect((await s.call(method, url, { payload })).statusCode).toBeLessThan(300);
  });

  it.each(["enforce", "report"] as const)("nearby is for complete accounts when the account gate says %s", async (mode) => {
    const x = setup(new Users(), mode);
    for (const kind of ["noage", "unverified", "noterms", "oldterms", "bare"]) {
      const res = await x.call("POST", "/v1/me/nearby", { kind, payload: here });
      expect(res.statusCode, kind).toBe(403);
      expect(res.json().error.code).toBe("account_incomplete");
      expect(res.headers["cache-control"]).toBe("private, no-store");
      // Search and a position are for any signed-in account, one with no document yet included.
      expect((await x.call("POST", "/v1/places/search", { kind, payload: { q: "den" } })).statusCode).toBe(200);
      expect((await x.call("POST", "/v1/places/nearest", { kind, payload: { lat: 1, lng: 1 } })).statusCode).toBe(200);
    }
    expect((await x.call("POST", "/v1/me/nearby", { payload: here })).statusCode).toBe(200);
  });

  it("no longer answers the GETs", async () => {
    expect((await s.call("GET", "/v1/places?q=den")).statusCode).toBe(404);
    expect((await s.call("GET", `/v1/me/nearby?place=${denver}&miles=25`)).statusCode).toBe(404);
  });

  it("refuses a token whose account is gone, and never makes its document again", async () => {
    const send = (method: "POST" | "PUT", url: string, payload: object) => s.app.inject({ method, url, payload, headers: { authorization: "Bearer token:gone" } });
    expect((await send("POST", "/v1/me/nearby", here)).statusCode).toBe(401);
    expect((await send("PUT", "/v1/me/suggest-nearby", { on: true })).statusCode).toBe(401);
    expect((await send("PUT", "/v1/me/suggest-nearby", { on: false })).statusCode).toBe(204);
    expect(s.store.docs.size).toBe(0);
  });

  it("no answer is ever cached, refusals included", async () => {
    const answers = [];
    for (const [method, url, payload] of routes) {
      answers.push(
        await s.call(method, url, { payload }),
        await s.call(method, url, { uid: null, payload }),
        await s.call(method, url, { payload: { nonsense: 1 } }),
        await s.app.inject({ method, url, payload: "{", headers: { authorization: "Bearer token:me", "content-type": "application/json" } }),
        await s.app.inject({ method, url, payload, headers: { authorization: "Bearer nonsense" } }),
      );
    }
    for (let i = 0; i < 21; i++) answers.push(await s.call("POST", "/v1/me/nearby", { payload: here }));
    answers.push(await s.call("POST", "/v1/me/nearby", { kind: "noage", payload: here }));
    expect(new Set(answers.map((r) => r.statusCode))).toEqual(new Set([200, 204, 400, 401, 403, 429]));
    for (const res of answers) expect(res.headers["cache-control"], `${res.statusCode}`).toBe("private, no-store");
  });

  it.each([
    ["POST", "/v1/places/search", { q: "den" }, 60],
    ["POST", "/v1/places/nearest", { lat: 1, lng: 1 }, 30],
    ["POST", "/v1/me/nearby", here, 20],
    ["PUT", "/v1/me/suggest-nearby", { on: false }, 10],
  ] as const)("%s %s is limited to its count a minute, per member", async (method, url, payload, max) => {
    for (let i = 0; i < max; i++) expect((await s.call(method, url, { payload })).statusCode).toBeLessThan(300);
    expect((await s.call(method, url, { payload })).statusCode).toBe(429);
    expect((await s.call(method, url, { uid: "other", payload })).statusCode).toBeLessThan(300);
  });

  it("nearby is capped at 300 a day too", async () => {
    const ask = async () => (await s.call("POST", "/v1/me/nearby", { payload: here })).statusCode;
    for (let i = 0; i < 300; i++) {
      if (i % 20 === 0) s.pass(60_000);
      expect(await ask()).toBe(200);
    }
    s.pass(60_000);
    expect(await ask()).toBe(429);
    s.pass(24 * 60 * 60_000);
    expect(await ask()).toBe(200);
  });

  it("the reads asked with POST don't use up the member's writes", async () => {
    for (let i = 0; i < 60; i++) await s.call("POST", "/v1/places/search", { payload: { q: "den" } });
    for (let i = 0; i < 30; i++) await s.call("POST", "/v1/places/nearest", { payload: { lat: 1, lng: 1 } });
    for (let i = 0; i < 20; i++) await s.call("POST", "/v1/me/nearby", { payload: here });
    // 110 reads: were they counted, the any-write limit (120) would end this run early.
    for (let i = 0; i < 20; i++) expect((await s.call("PUT", "/v1/me/read-receipts", { payload: { on: true } })).statusCode).toBe(204);
  });
});

describe("POST /v1/places/search", () => {
  const search = (payload: unknown) => s.call("POST", "/v1/places/search", { payload });

  it("answers cities and ZIP codes", async () => {
    expect((await search({ q: "boulder" })).json().places[0]).toEqual({ id: boulder, label: "Boulder, CO", detail: "United States" });
    expect((await search({ q: "80302" })).json().places).toEqual([{ id: boulder, label: "Boulder, CO", detail: "ZIP code 80302" }]);
    expect((await search({ q: "🥏🥏" })).json()).toEqual({ places: [] });
    expect((await search({ q: "s,zz" })).json()).toEqual({ places: [] });
  });

  it.each([[undefined], [{}], [{ q: "" }], [{ q: "a" }], [{ q: "  a  " }], [{ q: "a".repeat(61) }], [{ q: ["ab"] }], [{ q: "ab", limit: 100 }]])("refuses %j", async (payload) => {
    const res = await search(payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toEqual({ code: "invalid_argument", message: "Type 2 to 60 letters of a city, or a ZIP code." });
  });
});

describe("POST /v1/places/nearest", () => {
  it("answers the city, and never the position", async () => {
    const res = await s.call("POST", "/v1/places/nearest", { payload: { lat: 39.74, lng: -104.99 } });
    expect(res.json()).toEqual({ place: { id: denver, label: "Denver, CO" } });
    expect(res.body).not.toMatch(/39\.7|104\.9/);
    expect((await s.call("POST", "/v1/places/nearest", { payload: { lat: 0, lng: -140 } })).json()).toEqual({ place: null });
  });

  it("stores nothing", async () => {
    await s.call("POST", "/v1/places/nearest", { payload: { lat: 39.74, lng: -104.99 } });
    expect(s.store.docs.size).toBe(0);
  });

  it.each([
    [undefined],
    [{}],
    [{ lat: 39.74 }],
    [{ lat: 91, lng: 0 }],
    [{ lat: 0, lng: 181 }],
    [{ lat: "39.74", lng: "-104.99" }],
    [{ lat: null, lng: null }],
    [{ lat: 39.74, lng: -104.99, accuracy: 5 }],
    [[39.74, -104.99]],
  ])("refuses %j", async (payload) => {
    const res = await s.call("POST", "/v1/places/nearest", { payload });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toEqual({ code: "invalid_argument", message: "Send a position as lat and lng." });
  });

  it("is not a GET (a position would be in the URL)", async () => {
    expect((await s.call("GET", "/v1/places/nearest?lat=1&lng=1")).statusCode).toBe(404);
  });
});

describe("GET /v1/me/nearby", () => {
  it("answers the place, the distance and empty rows", async () => {
    expect(await s.nearby()).toEqual({ place: { id: denver, label: "Denver, CO" }, miles: 25, communities: [], teams: [], athletes: [], farther: [] });
  });

  it.each([
    [undefined],
    [{}],
    [{ place: "1" }],
    [{ miles: 25 }],
    [{ place: denver, miles: 30 }],
    [{ place: denver, miles: "25" }],
    [{ place: "", miles: 25 }],
    [{ place: "1".repeat(41), miles: 25 }],
    [{ place: denver, miles: 25, uid: "other" }],
  ])("refuses %j", async (payload) => {
    const res = await s.call("POST", "/v1/me/nearby", { payload });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toEqual({ code: "invalid_argument", message: "Choose a place, and 10, 25, 50 or 100 miles." });
  });

  it.each(["999999999999", "__proto__", "../..", "t000000000000"])("answers 400 unknown_place, never 404, to %s", async (place) => {
    const res = await s.call("POST", "/v1/me/nearby", { payload: { place, miles: 25 } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toEqual({ code: unknownPlaceCode, message: "Choose a place again." });
    expect(res.headers["cache-control"]).toBe("private, no-store");
  });

  it("says when the caller has already asked to join a community (never a team), read fresh, and only to them", async () => {
    s.community("c1", "Denver, CO", { requiresApproval: true });
    s.team("t1", "Denver, CO", { allowJoinRequests: true });
    const requested = async (uid = "me") => {
      const page = await s.nearby(denver, 25, uid);
      return [...page.communities, ...page.teams].map((l) => l.requested);
    };
    expect(await requested()).toEqual([undefined, undefined]);
    // No time passes: the candidates are cached, the request is not.
    s.store.put("teams/c1/joinRequests/me", { name: "Me", createdAt: "2027-01-01T00:00:00.000Z" });
    s.store.put("teams/t1/joinRequests/me", { name: "Me" });
    expect(await requested()).toEqual([true, undefined]);
    expect(await requested("other")).toEqual([undefined, undefined]);
    s.store.docs.delete("teams/c1/joinRequests/me");
    expect(await requested()).toEqual([undefined, undefined]);
  });

  it("looks no farther than 500 miles", async () => {
    // From Denver: Salt Lake City is about 370 miles, Los Angeles about 830.
    s.community("near-enough", "Salt Lake City, UT");
    s.community("too-far", "Los Angeles, CA");
    expect((await s.nearby(denver, 100)).farther.map((f) => f.listing.id)).toEqual(["near-enough"]);
    expect((await s.nearby(fairbanks, 100)).farther).toEqual([]);
  });

  it("splits teams from communities and organizations, and says where each is", async () => {
    s.team("t1", "Denver, CO");
    s.community("c1", "Boulder, CO");
    s.team("o1", "Denver", { kind: "organization" });
    const page = await s.nearby();
    expect(page.teams).toEqual([{ listing: { id: "t1", name: "t1", kind: "team", level: "club", city: "Denver, CO" }, place: "Denver, CO", miles: null }]);
    expect(page.communities.map((c) => [c.listing.id, c.place, c.miles])).toEqual([
      ["o1", "Denver, CO", null],
      ["c1", "Boulder, CO", 24],
    ]);
    expect(page.farther).toEqual([]);
  });

  it("orders nearest first, and keeps to the distance", async () => {
    s.team("b-boulder", "Boulder, CO");
    s.team("a-denver", "Denver, CO");
    s.team("c-aurora", "Aurora, CO");
    s.team("d-springs", "Colorado Springs, CO");
    expect(await s.teamIds(denver, 10)).toEqual(["a-denver", "c-aurora"]);
    expect(await s.teamIds(denver, 25)).toEqual(["a-denver", "c-aurora", "b-boulder"]);
    expect(await s.teamIds(denver, 100)).toEqual(["a-denver", "c-aurora", "b-boulder", "d-springs"]);
  });

  it("leaves out a city it can't read", async () => {
    for (const [id, city] of [["none", undefined], ["blank", ""], ["vague", "Springfield"], ["junk", "🥏 Land"], ["number", 80205]] as const) s.team(id, city);
    s.team("zip", "80205");
    expect(await s.teamIds(denver, 100)).toEqual(["zip"]);
  });

  it("places a public community without a readable city by its location, never a team or an approval group", async () => {
    const location = { address: "1 Field Way", lat: 39.75, lng: -104.99 };
    s.community("open", "The park", { location });
    s.community("approval", "The park", { requiresApproval: true }, { location });
    s.team("team", "The park", { location });
    s.community("bad", "The park", { location: { address: "x", lat: 999, lng: 0 } });
    const page = await s.nearby();
    expect(page.communities.map((c) => c.listing.id)).toEqual(["open"]);
    expect(page.communities[0]).toMatchObject({ place: "Denver, CO", miles: null, listing: { location } });
    expect(page.teams).toEqual([]);
  });

  it("includes a group that approves who joins, with what search shows and never its location", async () => {
    // A stale listing that still has a location.
    s.community("c1", "Denver, CO", { requiresApproval: true, description: "Tuesdays", memberRoles: { x: ["y"] } }, { location: { address: "secret", lat: 39.7, lng: -105 } });
    const [found] = (await s.nearby()).communities;
    expect(found!.listing).toEqual({ id: "c1", name: "c1", kind: "community", level: "recreational", city: "Denver, CO", description: "Tuesdays", requiresApproval: true });
  });

  it.each<[string, Data, Data]>([
    ["youth by the team doc", { level: "youth" }, { level: "club" }],
    ["youth by the listing", {}, { level: "youth" }],
    ["a hidden official organization", { kind: "organization", official: true, hidden: true }, { kind: "organization" }],
    ["its page off (team doc)", { publicPage: false }, { publicPage: true }],
    ["its page off (listing)", {}, { publicPage: false }],
    ["being deleted", { deletingAt: new Date() }, {}],
    ["a listing of another kind", { kind: "team" }, { kind: "community" }],
    ["a listing that disagrees about approval", { kind: "community", requiresApproval: true }, { requiresApproval: false }],
    ["the caller on it", { memberIds: ["owner", "me"] }, {}],
    ["no owner on record", { ownerId: null }, {}],
  ])("never suggests one: %s", async (_why, teamDoc, listing) => {
    for (const kind of ["team", "community"]) s.team(`x-${kind}`, "Denver, CO", { kind, ...teamDoc }, listing);
    s.team("ok", "Denver, CO");
    const page = await s.nearby(denver, 100);
    expect([...page.teams, ...page.communities].map((t) => t.listing.id)).toEqual(["ok"]);
    expect(page.farther).toEqual([]);
  });

  it("never suggests a drafted league team, or one without both documents", async () => {
    s.team("league_1_2", "Denver, CO");
    s.team("no-doc", "Denver, CO");
    s.store.docs.delete("teams/no-doc");
    s.team("no-listing", "Denver, CO");
    await s.nearby();
    s.store.docs.delete("teamDirectory/no-listing");
    expect(await s.teamIds()).toEqual([]);
  });

  it("never suggests one whose owner is suspended", async () => {
    s.team("t1", "Denver, CO");
    s.community("c1", "Denver, CO");
    s.community("far", "Colorado Springs, CO");
    s.store.put("limits/owner", { suspended: true });
    const page = await s.nearby(denver, 10);
    expect([page.teams, page.communities, page.farther]).toEqual([[], [], []]);
    s.store.put("limits/owner", { suspended: false });
    expect(await s.teamIds()).toEqual(["t1"]);
  });

  it("never suggests one the caller follows", async () => {
    s.team("t1", "Denver, CO");
    s.store.put("users/me/follows/team_t1", { key: "team_t1", type: "team", targetId: "t1" });
    expect(await s.teamIds()).toEqual([]);
    expect((await s.nearby(denver, 25, "other")).teams).toHaveLength(1);
  });

  it.each([true, false])("never suggests one whose owner is blocked either way (mine: %s)", async (mine) => {
    s.team("t1", "Denver, CO");
    s.store.put("users/me/blocks/owner", { mine });
    expect(await s.teamIds()).toEqual([]);
    expect((await s.nearby(denver, 25, "other")).teams).toHaveLength(1);
  });

  it(`answers at most ${nearbyMax} of each, and excluded ones don't use up the places`, async () => {
    for (let i = 0; i < 70; i++) s.team(`a${String(i).padStart(2, "0")}`, "Denver, CO", { memberIds: ["me"] });
    for (let i = 0; i < nearbyMax + 5; i++) s.team(`b${String(i).padStart(2, "0")}`, "Denver, CO");
    const ids = await s.teamIds();
    expect(ids).toHaveLength(nearbyMax);
    expect(ids.every((id) => id.startsWith("b"))).toBe(true);
  });

  it("shows up to 10 communities farther away only when there's no community or team within the distance", async () => {
    for (let i = 0; i < fartherMax + 2; i++) s.community(`c${String(i).padStart(2, "0")}`, "Colorado Springs, CO");
    s.community("aspen", "Boulder, CO");
    s.team("far-team", "Colorado Springs, CO");
    const page = await s.nearby(denver, 10);
    expect(page.communities).toEqual([]);
    expect(page.farther).toHaveLength(fartherMax);
    expect(page.farther[0]).toMatchObject({ listing: { id: "aspen" }, miles: 24 });
    expect((await s.nearby(denver, 25)).farther).toEqual([]);
    s.team("near", "Denver, CO");
    s.pass(nearbyCacheMs);
    expect((await s.nearby(denver, 10)).farther).toEqual([]);
  });

  it("athletes alone still come with farther communities", async () => {
    s.athlete("pat", "Denver, CO");
    s.community("far", "Colorado Springs, CO");
    const page = await s.nearby(denver, 10);
    expect(page.athletes).toHaveLength(1);
    expect(page.farther.map((f) => f.listing.id)).toEqual(["far"]);
    expect((await s.nearby(boulder, 10)).farther.map((f) => f.listing.id)).toEqual(["far"]);
  });
});

describe("suggested athletes", () => {
  it("gives name, username, photo and city only, never a distance", async () => {
    const photo = "https://lh3.googleusercontent.com/a/pat";
    s.athlete("pat", "Boulder, Colorado", { photoUrl: photo, bio: "hi", adult: true, headerUrl: photo });
    s.athlete("sam", "Denver, CO", { photoUrl: "https://tracker.example/pixel.png" });
    const { athletes } = await s.nearby();
    expect(athletes).toEqual([
      { uid: "sam", name: "SAM", username: "sam", place: "Denver, CO" },
      { uid: "pat", name: "PAT", username: "pat", photoUrl: photo, place: "Boulder, CO" },
    ]);
  });

  it.each<[string, (x: ReturnType<typeof setup>) => void]>([
    ["never opted in", (x) => x.store.put("users/pat", { email: "p" })],
    ["opted out", (x) => x.store.put("users/pat", { suggestNearby: false })],
    ["an odd value", (x) => x.store.put("users/pat", { suggestNearby: "true" })],
    ["no account document", (x) => void x.store.docs.delete("users/pat")],
    ["no profile", (x) => void x.store.docs.delete("profiles/pat")],
    ["a private profile", (x) => x.store.put("profiles/pat", { name: "Pat", hometown: "Denver, CO", private: true })],
    ["not a confirmed adult", (x) => void x.users.minors.add("pat")],
    ["suspended", (x) => x.store.put("limits/pat", { suspended: true })],
    ["muted", (x) => x.store.put("limits/pat", { mutedUntil: new Date(x.now() + 3_600_000) })],
    ["blocked by the caller", (x) => x.store.put("users/me/blocks/pat", { mine: true })],
    ["has blocked the caller", (x) => x.store.put("users/me/blocks/pat", { mine: false })],
    ["already followed", (x) => x.store.put("users/me/follows/user_pat", { type: "user" })],
    ["already requested", (x) => x.store.put("profiles/pat/followRequests/me", { createdAt: new Date() })],
    ["moved away", (x) => x.store.put("profiles/pat", { name: "Pat", hometown: "Fairbanks, AK" })],
    ["cleared their Location", (x) => x.store.put("profiles/pat", { name: "Pat" })],
  ])("never suggests one: %s", async (_why, change) => {
    s.athlete("pat", "Denver, CO");
    s.athlete("sam", "Denver, CO");
    change(s);
    expect(await s.athleteIds()).toEqual(["sam"]);
  });

  it("suggests someone again once their mute has run out", async () => {
    s.athlete("pat", "Denver, CO");
    s.store.put("limits/pat", { mutedUntil: new Date(s.now() + 60_000) });
    expect(await s.athleteIds()).toEqual([]);
    s.pass(60_001);
    expect(await s.athleteIds()).toEqual(["pat"]);
  });

  it("never suggests the caller, who needn't be suggested to see others", async () => {
    s.athlete("me", "Denver, CO");
    s.athlete("pat", "Denver, CO");
    expect(await s.athleteIds()).toEqual(["pat"]);
    expect((await s.nearby(denver, 25, "someone")).athletes.map((a) => a.uid).sort()).toEqual(["me", "pat"]);
  });

  it("leaves everyone out when ages can't be checked", async () => {
    s.athlete("pat", "Denver, CO");
    s.users.broken = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await s.athleteIds()).toEqual([]);
    warn.mockRestore();
    const without = setup(new FakeUsers());
    without.athlete("pat", "Denver, CO");
    expect(await without.athleteIds()).toEqual([]);
  });

  it("takes effect at once: opting out, going private, deleting, and a team turning its page off", async () => {
    for (const uid of ["pat", "sam", "ana"]) s.athlete(uid, "Denver, CO");
    s.team("t1", "Denver, CO");
    s.team("t2", "Denver, CO");
    expect(await s.athleteIds()).toEqual(["ana", "pat", "sam"]);
    // No time passes: the candidates are cached, the checks are not.
    expect((await s.call("PUT", "/v1/me/suggest-nearby", { uid: "pat", payload: { on: false } })).statusCode).toBe(204);
    s.store.put("profiles/sam", { name: "Sam", hometown: "Denver, CO", private: true });
    s.store.docs.delete("profiles/ana");
    s.store.put("teams/t1", { ...s.store.doc("teams/t1"), publicPage: false });
    s.store.docs.delete("teamDirectory/t2");
    const page = await s.nearby();
    expect(page.athletes).toEqual([]);
    expect(page.teams).toEqual([]);
  });

  it("finds newcomers once the candidates are read again", async () => {
    expect(await s.athleteIds()).toEqual([]);
    s.athlete("pat", "Denver, CO");
    expect(await s.athleteIds()).toEqual([]);
    s.pass(nearbyCacheMs);
    expect(await s.athleteIds()).toEqual(["pat"]);
  });

  it("shows a member's own blocks to them alone", async () => {
    s.athlete("pat", "Denver, CO");
    s.store.put("users/me/blocks/pat", { mine: true });
    expect(await s.athleteIds()).toEqual([]);
    expect((await s.nearby(denver, 25, "other")).athletes).toHaveLength(1);
  });
});

describe("equally near athletes", () => {
  it("keep one order through a day and take turns from day to day, nearer ones first all the same", async () => {
    for (const uid of ["a", "b", "c", "d", "e"]) s.athlete(uid, "Denver, CO");
    s.athlete("aa", "Boulder, CO");
    const order = async () => (await s.nearby()).athletes.map((a) => a.uid);
    const today = await order();
    s.pass(60 * 60_000);
    expect(await order()).toEqual(today);
    const seen = new Set<string>();
    for (let day = 0; day < 10; day++) {
      const names = await order();
      expect(names[names.length - 1]).toBe("aa");
      seen.add(names.join());
      s.pass(24 * 60 * 60_000);
    }
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe("what an answer reads", () => {
  /** Documents asked for, by collection, from one more request once the candidates are cached. */
  async function reads() {
    await s.nearby();
    const counts: Record<string, number> = {};
    const getAll = s.store.getAll.bind(s.store);
    vi.spyOn(s.store, "getAll").mockImplementation((paths, fields) => {
      for (const path of paths) {
        const parts = path.split("/");
        const kind = parts.length === 2 ? parts[0]! : parts[2]!;
        counts[kind] = (counts[kind] ?? 0) + 1;
      }
      return getAll(paths, fields);
    });
    await s.nearby();
    return counts;
  }
  const many = (n: number, make: (id: string) => void) => {
    for (let i = 0; i < n; i++) make(`x${String(i).padStart(3, "0")}`);
  };

  it("one chunk fills a row where everything passes", async () => {
    many(200, (id) => s.team(id, "Denver, CO"));
    // One owner for them all.
    expect(await reads()).toEqual({ teamDirectory: 60, teams: 60, follows: 60, blocks: 1, limits: 1 });
  });

  it("stops at 150 candidates, and asks nothing about the caller for those ruled out first", async () => {
    many(200, (id) => s.team(id, "Denver, CO", { memberIds: ["me"] }));
    expect(await reads()).toEqual({ teamDirectory: 150, teams: 150 });
  });

  it("asks for join requests of passing communities only", async () => {
    many(10, (id) => s.community(id, "Denver, CO"));
    s.community("youth", "Denver, CO", { level: "youth" });
    expect(await reads()).toMatchObject({ teams: 11, follows: 10, joinRequests: 10 });
  });

  it("is the same for athletes", async () => {
    many(200, (uid) => s.athlete(uid, "Denver, CO"));
    expect(await reads()).toEqual({ users: 60, profiles: 60, limits: 60, follows: 60, followRequests: 60, blocks: 60 });
    vi.restoreAllMocks();
    many(200, (uid) => s.store.put(`limits/${uid}`, { suspended: true }));
    expect(await reads()).toEqual({ users: 150, profiles: 150, limits: 150 });
  });
});

describe("the caps", () => {
  it("logs a count, and nothing else, only when one is hit", async () => {
    s.athlete("pat", "Denver, CO");
    s.athlete("sam", "Denver, CO");
    s.team("t1", "Denver, CO");
    s.store.put("users/me", {});
    const events: Array<Record<string, unknown>> = [];
    const service = (caps: { listings: number; athletes: number }) =>
      new NearbyService(s.store, listDocQueries(s.store), undefined, undefined, places, (e) => events.push(e), caps);
    await service({ listings: 10, athletes: 10 }).nearby({ uid: "me" }, { place: denver, miles: 25 });
    expect(events).toEqual([]);
    await service({ listings: 1, athletes: 2 }).nearby({ uid: "me" }, { place: denver, miles: 25 });
    expect(events).toEqual([
      { severity: "WARNING", event: "nearby_cap_hit", what: "teamDirectory", count: 1 },
      { severity: "WARNING", event: "nearby_cap_hit", what: "users", count: 2 },
    ]);
  });
});

describe("PUT /v1/me/suggest-nearby", () => {
  it("writes the caller's own users document, and keeps the rest of it", async () => {
    s.store.put("users/me", { email: "me@x.test" });
    s.store.put("users/other", { email: "o" });
    expect((await s.call("PUT", "/v1/me/suggest-nearby", { payload: { on: true } })).statusCode).toBe(204);
    expect(s.store.doc("users/me")).toEqual({ email: "me@x.test", suggestNearby: true });
    await s.call("PUT", "/v1/me/suggest-nearby", { payload: { on: false } });
    expect(s.store.doc("users/me")!.suggestNearby).toBe(false);
    expect(s.store.doc("users/other")).toEqual({ email: "o" });
  });

  it("leaves a new account with no document yet as it is when it turns the setting off", async () => {
    expect((await s.call("PUT", "/v1/me/suggest-nearby", { kind: "bare", payload: { on: false } })).statusCode).toBe(204);
    expect(s.store.docs.size).toBe(0);
  });

  it.each([[{}], [{ on: "true" }], [{ on: 1 }], [{ on: true, uid: "other" }], [undefined]])("refuses %j", async (payload) => {
    expect((await s.call("PUT", "/v1/me/suggest-nearby", { payload })).statusCode).toBe(400);
    expect(s.store.docs.size).toBe(0);
  });

  it("needs a complete account to turn on, and none to turn off", async () => {
    expect(termsVersion).toBeGreaterThan(0);
    s.store.put("users/me", {});
    for (const kind of ["noage", "unverified", "noterms"]) {
      expect((await s.call("PUT", "/v1/me/suggest-nearby", { kind, payload: { on: true } })).statusCode, kind).toBe(403);
      expect(s.store.doc("users/me")?.suggestNearby).not.toBe(true);
      expect((await s.call("PUT", "/v1/me/suggest-nearby", { kind, payload: { on: false } })).statusCode, kind).toBe(204);
    }
  });
});
