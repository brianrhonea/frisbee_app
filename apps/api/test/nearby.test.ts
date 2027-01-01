// "Near you" (docs/specifications/contracts/near-you.md): GET /v1/places, POST /v1/places/nearest,
// GET /v1/me/nearby and PUT /v1/me/suggest-nearby, with every exclusion of contract section 2. The real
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

function setup(users: FakeUsers = new Users()) {
  let time = Date.UTC(2027, 0, 1, 12);
  const now = () => time;
  const store = new FakeStore(now);
  const app = buildApp({ verifier: new FakeVerifier(), users, teams: new FakeTeamRepository(), store, now, accountGateMode: "enforce" });
  const call = (method: "GET" | "POST" | "PUT", url: string, options: { uid?: string | null; kind?: string; payload?: unknown } = {}) => {
    const { uid = "me", kind = "token", payload } = options;
    return app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }), headers: uid ? { authorization: `Bearer ${kind}:${uid}` } : {} });
  };
  const nearby = async (place = denver, miles: number | string = 25, uid = "me") => {
    const res = await call("GET", `/v1/me/nearby?place=${place}&miles=${miles}`, { uid });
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
  const athleteIds = async (place = denver, miles = 25) => (await nearby(place, miles)).athletes.map((a) => a.uid);
  return { app, store, users: users as Users, call, nearby, team, community, athlete, teamIds, athleteIds, now, pass: (ms: number) => (time += ms) };
}

let s: ReturnType<typeof setup>;
beforeEach(() => {
  configurePhotoTrust([]);
  s = setup();
});

describe("who may ask", () => {
  it.each([
    ["GET", "/v1/places?q=den", undefined],
    ["POST", "/v1/places/nearest", { lat: 39.74, lng: -104.99 }],
    ["GET", `/v1/me/nearby?place=${denver}&miles=25`, undefined],
    ["PUT", "/v1/me/suggest-nearby", { on: true }],
  ] as const)("%s %s needs a signed-in caller", async (method, url, payload) => {
    expect((await s.call(method, url, { uid: null, payload })).statusCode).toBe(401);
    expect((await s.call(method, url, { payload })).statusCode).toBeLessThan(300);
  });

  it("nearby is for complete accounts; search and a position are for any signed-in one", async () => {
    for (const kind of ["noage", "unverified", "noterms"]) {
      const res = await s.call("GET", `/v1/me/nearby?place=${denver}&miles=25`, { kind });
      expect(res.statusCode, kind).toBe(403);
      expect(res.json().error.code).toBe("account_incomplete");
      expect((await s.call("GET", "/v1/places?q=den", { kind })).statusCode).toBe(200);
      expect((await s.call("POST", "/v1/places/nearest", { kind, payload: { lat: 1, lng: 1 } })).statusCode).toBe(200);
    }
  });

  it("no answer is ever cached", async () => {
    for (const res of [
      await s.call("GET", "/v1/places?q=den"),
      await s.call("POST", "/v1/places/nearest", { payload: { lat: 39.74, lng: -104.99 } }),
      await s.call("GET", `/v1/me/nearby?place=${denver}&miles=25`),
      await s.call("PUT", "/v1/me/suggest-nearby", { payload: { on: true } }),
    ]) {
      expect(res.headers["cache-control"]).toBe("private, no-store");
    }
  });

  it.each([
    ["GET", "/v1/places?q=den", undefined, 120],
    ["POST", "/v1/places/nearest", { lat: 1, lng: 1 }, 30],
    ["GET", `/v1/me/nearby?place=${denver}&miles=25`, undefined, 60],
    ["PUT", "/v1/me/suggest-nearby", { on: false }, 10],
  ] as const)("%s %s is limited to its count a minute, per member", async (method, url, payload, max) => {
    for (let i = 0; i < max; i++) expect((await s.call(method, url, { payload })).statusCode).toBeLessThan(300);
    expect((await s.call(method, url, { payload })).statusCode).toBe(429);
    expect((await s.call(method, url, { uid: "other", payload })).statusCode).toBeLessThan(300);
  });
});

describe("GET /v1/places", () => {
  it("answers cities and ZIP codes", async () => {
    const byName = (await s.call("GET", "/v1/places?q=boulder")).json();
    expect(byName.places[0]).toEqual({ id: boulder, label: "Boulder, CO", detail: "United States" });
    const byZip = (await s.call("GET", "/v1/places?q=80302")).json();
    expect(byZip.places).toEqual([{ id: boulder, label: "Boulder, CO", detail: "ZIP code 80302" }]);
    expect((await s.call("GET", "/v1/places?q=%F0%9F%A5%8F%F0%9F%A5%8F")).json()).toEqual({ places: [] });
  });

  it.each(["", "?q=", "?q=a", "?q=%20%20a%20%20", `?q=${"a".repeat(61)}`, "?q=ab&q=cd"])("refuses %s", async (query) => {
    const res = await s.call("GET", `/v1/places${query}`);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("invalid_argument");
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

  it.each(["", "?place=1", "?miles=25", `?place=${denver}&miles=30`, `?place=${denver}&miles=abc`, `?place=&miles=25`, `?place=${"1".repeat(41)}&miles=25`])(
    "refuses %s",
    async (query) => {
      expect((await s.call("GET", `/v1/me/nearby${query}`)).statusCode).toBe(400);
    },
  );

  it.each(["999999999999", "__proto__", "..%2F..", "t000000000000"])("answers 400 unknown_place, never 404, to %s", async (place) => {
    const res = await s.call("GET", `/v1/me/nearby?place=${place}&miles=25`);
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
    expect((await s.nearby(denver, 25, "someone")).athletes.map((a) => a.uid)).toEqual(["me", "pat"]);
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

describe("the caps", () => {
  it("logs a count, and nothing else, only when one is hit", async () => {
    s.athlete("pat", "Denver, CO");
    s.athlete("sam", "Denver, CO");
    s.team("t1", "Denver, CO");
    const events: Array<Record<string, unknown>> = [];
    const service = (caps: { listings: number; athletes: number }) =>
      new NearbyService(s.store, listDocQueries(s.store), undefined, undefined, places, (e) => events.push(e), caps);
    await service({ listings: 10, athletes: 10 }).nearby({ uid: "me" }, { place: denver, miles: "25" });
    expect(events).toEqual([]);
    await service({ listings: 1, athletes: 2 }).nearby({ uid: "me" }, { place: denver, miles: "25" });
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

  it.each([[{}], [{ on: "true" }], [{ on: 1 }], [{ on: true, uid: "other" }], [undefined]])("refuses %j", async (payload) => {
    expect((await s.call("PUT", "/v1/me/suggest-nearby", { payload })).statusCode).toBe(400);
    expect(s.store.docs.size).toBe(0);
  });

  it("needs a complete account to turn on, and none to turn off", async () => {
    expect(termsVersion).toBeGreaterThan(0);
    for (const kind of ["noage", "unverified", "noterms"]) {
      expect((await s.call("PUT", "/v1/me/suggest-nearby", { kind, payload: { on: true } })).statusCode, kind).toBe(403);
      expect(s.store.doc("users/me")?.suggestNearby).not.toBe(true);
      expect((await s.call("PUT", "/v1/me/suggest-nearby", { kind, payload: { on: false } })).statusCode, kind).toBe(204);
    }
  });
});
