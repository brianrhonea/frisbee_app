// The hidden official organization (isHidden in teams/access.ts, isHiddenTeam
// in packages/shared): `official` and `hidden` are set only by
// firebase/scripts/set-official.mjs. It can't be joined, requested, invited
// to, coded or linked, has no listing, and still hosts events, whose
// documents carry hostHidden. Each refusal is the plain not-found a missing
// team gives, and each has a control against an ordinary organization so a
// blanket refusal can't pass.
import { searchKeywords } from "@stall10/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.UTC(2026, 10, 14, 12);
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

let store: FakeStore;
let call: (method: Method, url: string, uid: string, body?: object) => Promise<{ statusCode: number; json: () => any }>;

const org = (over: Record<string, unknown> = {}) => ({
  name: "Hylite",
  division: "mixed",
  level: "pickup",
  city: "",
  kind: "organization",
  description: "",
  requiresApproval: false,
  location: null,
  ownerId: "owner",
  members: { owner: "owner", staff: "coach" },
  memberIds: ["owner", "staff"],
  memberNames: { owner: "Olive", staff: "Sam" },
  createdAt: new Date(now - 1000),
  ...over,
});
const hostStaff = {
  members: { owner: "owner", staff: "player" },
  memberGrants: { staff: ["manageEvents"] },
  memberPerms: { staff: ["manageEvents"] },
};
const unchanged = () => expect(store.doc("teams/hy1")).toMatchObject({ memberIds: ["owner", "staff"] });

beforeEach(() => {
  store = new FakeStore(() => now);
  const app = buildApp({
    verifier: new FakeVerifier(),
    users: new FakeUsers(),
    teams: new FakeTeamRepository(),
    store,
    media: new FakeMediaStorage(),
    now: () => now,
    writeLimits: false,
  });
  call = (method, url, uid, body) =>
    app.inject({ method, url, headers: { authorization: `Bearer token:${uid}:Name ${uid}` }, ...(body !== undefined && { payload: body }) }) as never;
  // Staff are players with the manageEvents grant, as set-staff.mjs --host adds them (not coaches).
  store.put("teams/hy1", org({ official: true, hidden: true, ...hostStaff }));
  store.put("teams/plain1", org({ name: "Plain Org" }));
});

describe("joining, requests, invites, codes and links", () => {
  it("an open join is not found; the ordinary organization's still works", async () => {
    const res = await call("POST", "/v1/teams/hy1/members", "new", {});
    expect(res.statusCode).toBe(404);
    unchanged();
    expect((await call("POST", "/v1/teams/plain1/members", "new", {})).statusCode).toBe(200);
  });

  it("official without hidden, and hidden without official, behave as ordinary organizations", async () => {
    store.put("teams/off1", org({ official: true }));
    store.put("teams/odd1", org({ hidden: true }));
    expect((await call("POST", "/v1/teams/off1/members", "new", {})).statusCode).toBe(200);
    expect((await call("POST", "/v1/teams/odd1/members", "new", {})).statusCode).toBe(200);
  });

  it("a live code or link doesn't join it, and says what an unknown code says", async () => {
    store.put("inviteCodes/ABC234", { teamId: "hy1", createdBy: "owner", createdAt: new Date(now - 10_000), ttl: 3600, expiresAt: new Date(now + 3_000_000) });
    const res = await call("POST", "/v1/teams/join", "new", { code: "ABC234" });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.message).toBe("No team found for that invite code.");
    unchanged();
    expect(store.doc("teams/hy1/joins/new")).toBeUndefined();
    const unknown = await call("POST", "/v1/teams/join", "new", { code: "ZZZZZZ" });
    expect(unknown.json().error.message).toBe("No team found for that invite code.");
  });

  it("no join request, even for an organization that asks for approval; none is approved", async () => {
    store.put("teams/hy1", org({ official: true, hidden: true, requiresApproval: true }));
    expect((await call("POST", "/v1/teams/hy1/join-requests", "new", {})).statusCode).toBe(404);
    expect(store.doc("teams/hy1/joinRequests/new")).toBeUndefined();
    // A request left from before it was hidden is never approved into membership.
    store.put("teams/hy1/joinRequests/old", { name: "Old", createdAt: new Date(now) });
    expect((await call("POST", "/v1/teams/hy1/join-requests/old/approve", "owner", {})).statusCode).toBe(404);
    unchanged();
    store.put("teams/plain1", org({ requiresApproval: true }));
    expect((await call("POST", "/v1/teams/plain1/join-requests", "new", {})).statusCode).toBe(200);
  });

  it("no invite is sent, listed or accepted", async () => {
    expect((await call("POST", "/v1/teams/hy1/invites", "owner", { uid: "new" })).statusCode).toBe(404);
    expect((await call("POST", "/v1/teams/hy1/invites", "stranger", { uid: "new" })).statusCode).toBe(404);
    expect((await call("GET", "/v1/teams/hy1/invites", "owner")).statusCode).toBe(404);
    expect(store.doc("users/new/teamInvites/hy1")).toBeUndefined();
    store.put("users/new/teamInvites/hy1", { teamId: "hy1", teamName: "Hylite", kind: "organization", invitedBy: "owner", invitedByName: "O", createdAt: new Date(now) });
    expect((await call("POST", "/v1/me/team-invites/hy1/accept", "new", {})).statusCode).toBe(404);
    unchanged();
    store.put("profiles/new", { adult: true, name: "New" });
    expect((await call("POST", "/v1/teams/plain1/invites", "owner", { uid: "new" })).statusCode).toBe(200);
  });

  it("no invite code or link is minted for it", async () => {
    expect((await call("POST", "/v1/invite-codes", "owner", { teamId: "hy1", ttl: 3600 })).statusCode).toBe(404);
    expect((await call("POST", "/v1/invite-codes", "owner", { teamId: "plain1", ttl: 3600 })).statusCode).toBe(201);
  });

  it("a team can't ask to join it as a community, and it can't manage links", async () => {
    store.put("teams/club1", { name: "Club", division: "mixed", level: "college", ownerId: "capt", members: { capt: "owner" }, memberIds: ["capt"], memberNames: { capt: "C" } });
    expect((await call("PUT", "/v1/teams/club1/community", "capt", { orgId: "hy1" })).statusCode).toBe(404);
    expect(store.doc("teams/hy1/linkRequests/club1")).toBeUndefined();
    store.put("teams/hy1/linkRequests/club1", { teamName: "Club", division: "mixed", requestedBy: "capt", requestedByName: "C", createdAt: new Date(now) });
    expect((await call("POST", "/v1/teams/hy1/link-requests/club1/accept", "owner", { roles: [] })).statusCode).toBe(404);
    expect((await call("PUT", "/v1/teams/club1/community", "capt", { orgId: "plain1" })).statusCode).toBe(200);
  });
});

describe("other by-id reads", () => {
  it("the signed-in roster is its members' only: not found for anyone else; ordinary organizations answer", async () => {
    expect((await call("GET", "/v1/teams/hy1/roster", "new")).statusCode).toBe(404);
    expect((await call("GET", "/v1/teams/hy1/roster", "staff")).statusCode).toBe(200);
    expect((await call("GET", "/v1/teams/plain1/roster", "new")).statusCode).toBe(200);
  });

  it("it can't be followed as a team (not found); an event it hosts can be followed", async () => {
    expect((await call("PUT", "/v1/follows", "new", { type: "team", targetId: "hy1" })).statusCode).toBe(404);
    expect(store.doc("users/new/follows/team_hy1")).toBeUndefined();
    expect((await call("PUT", "/v1/follows", "new", { type: "team", targetId: "plain1" })).statusCode).toBe(200);
    store.put("tournaments/ev1", { hostId: "hy1", hostName: "Hylite", hostOfficial: true, hostHidden: true, name: "Hylite Open", status: "registration" });
    const res = await call("PUT", "/v1/follows", "new", { type: "tournament", targetId: "ev1", groupId: "hy1" });
    expect(res.statusCode).toBe(200);
  });
});

describe("no listing", () => {
  const edit = { level: "pickup", city: "", description: "", requiresApproval: false, location: null };

  it("editing or publishing never leaves one (a stale one is deleted); an ordinary organization is listed", async () => {
    store.put("teamDirectory/hy1", { name: "Hylite", keywords: ["hylite"] });
    expect((await call("PATCH", "/v1/teams/hy1", "owner", { name: "Hylite", ...edit })).statusCode).toBe(200);
    expect(store.doc("teamDirectory/hy1")).toBeUndefined();
    expect((await call("PUT", "/v1/teams/hy1/listing", "owner", {})).statusCode).toBe(200);
    expect(store.doc("teamDirectory/hy1")).toBeUndefined();
    expect((await call("PUT", "/v1/teams/plain1/listing", "owner", {})).statusCode).toBe(200);
    expect(store.doc("teamDirectory/plain1")).toMatchObject({ name: "Plain Org", keywords: searchKeywords("Plain Org") });
  });

  it("the API can't set or clear hidden or official: an edit leaves them, and a body carrying them is refused", async () => {
    await call("PATCH", "/v1/teams/hy1", "owner", { name: "Hylite 2", ...edit });
    expect(store.doc("teams/hy1")).toMatchObject({ name: "Hylite 2", official: true, hidden: true });
    const forged = await call("PATCH", "/v1/teams/plain1", "owner", { name: "Plain Org", ...edit, hidden: true, official: true });
    expect(forged.statusCode).toBe(400);
    expect(store.doc("teams/plain1")?.hidden).toBeUndefined();
    expect(store.doc("teams/plain1")?.official).toBeUndefined();
  });

  it("its members still manage it as before: an owner removes a coach", async () => {
    expect((await call("DELETE", "/v1/teams/hy1/members/staff", "owner")).statusCode).toBe(200);
    expect(store.doc("teams/hy1")).toMatchObject({ memberIds: ["owner"] });
  });
});

describe("no public events or shared events", () => {
  const ev = { title: "Practice", type: "practice", startsAt: "2026-12-20T18:00:00Z", location: "Field 3" };

  it("create with public: true is stored private and writes no publicEvents doc; an ordinary organization still does", async () => {
    const res = await call("POST", "/v1/teams/hy1/events", "staff", { ...ev, public: true });
    expect(res.statusCode).toBe(201);
    const id = res.json().id as string;
    expect(store.doc(`teams/hy1/events/${id}`)).toMatchObject({ public: false });
    expect(store.doc(`teams/hy1/publicEvents/${id}`)).toBeUndefined();
    const ok = await call("POST", "/v1/teams/plain1/events", "staff", { ...ev, public: true });
    expect(ok.statusCode).toBe(201);
    expect(store.doc(`teams/plain1/publicEvents/${ok.json().id}`)).toBeDefined();
  });

  it("edit with public: true writes none and deletes a leftover public copy", async () => {
    const id = (await call("POST", "/v1/teams/hy1/events", "staff", ev)).json().id as string;
    store.put(`teams/hy1/publicEvents/${id}`, { title: "Practice" });
    const res = await call("PATCH", `/v1/teams/hy1/events/${id}`, "staff", { ...ev, public: true, notes: "x" });
    expect(res.statusCode).toBe(200);
    expect(store.doc(`teams/hy1/publicEvents/${id}`)).toBeUndefined();
    expect(store.doc(`teams/hy1/events/${id}`)).toMatchObject({ public: false, notes: "x" });
  });

  it("its events can't be shared into a post; an ordinary organization's can", async () => {
    const id = (await call("POST", "/v1/teams/hy1/events", "staff", ev)).json().id as string;
    const post = (teamId: string, eventId: string) =>
      call("POST", "/v1/posts", "staff", { body: "Come", shareEvent: { eventId, teamId } });
    const res = await post("hy1", id);
    expect(res.statusCode).toBe(412);
    const plainId = (await call("POST", "/v1/teams/plain1/events", "staff", { ...ev, public: true })).json().id as string;
    store.put("teams/plain1", org({ name: "Plain Org", publicPage: true }));
    expect((await post("plain1", plainId)).statusCode).not.toBe(412);
  });
});

describe("hosting as it", () => {
  const settings = {
    format: "roundRobin", playersOnField: 7, poolCount: 2, gameMinutes: 60, breakMinutes: 10, scoreCap: 15,
    timeoutsPerHalf: 2, fields: 2, startsAt: "2026-12-05T09:00:00.000Z", idealEndsAt: null, laterDays: [], scoring: "points",
  };
  const body = (o: Record<string, unknown> = {}) => ({
    hostId: "hy1", kind: "tournament", entryType: "teams", name: "Hylite Open", description: "", location: "Park",
    startsOn: "2026-12-05T00:00:00.000Z", endsOn: null, visibility: "public", bidFee: null, teamEntry: false, teamFee: null,
    season: null, draftMode: "balanced", format: { settings, level: "club", maxTeams: 8, minRoster: null }, divisions: ["mixed"], ...o,
  });
  const make = async (hostId: string, uid = "staff") => {
    const res = await call("POST", "/v1/tournaments", uid, body({ hostId }));
    expect(res.statusCode).toBe(201);
    return res.json().id as string;
  };

  it("a member (staff added as a coach) hosts; the event carries the host's name, the badge and hostHidden", async () => {
    const id = await make("hy1");
    expect(store.doc(`tournaments/${id}`)).toMatchObject({ hostId: "hy1", hostName: "Hylite", hostKind: "organization", hostOfficial: true, hostHidden: true, createdBy: "staff" });
  });

  it("staff (a player with the manageEvents grant) host events but can't rename it or change its settings, members or roles", async () => {
    const id = await make("hy1");
    expect(store.doc(`tournaments/${id}`)).toMatchObject({ createdBy: "staff" });
    const edit = { division: "mixed", level: "pickup", city: "", description: "", requiresApproval: false, location: null };
    expect((await call("PATCH", "/v1/teams/hy1", "staff", { name: "Not Hylite", ...edit })).statusCode).toBe(403);
    expect(store.doc("teams/hy1")).toMatchObject({ name: "Hylite" });
    expect((await call("DELETE", "/v1/teams/hy1/members/staff", "owner")).statusCode).toBe(200);
    expect((await call("POST", "/v1/tournaments", "staff", body())).statusCode).toBe(403);
  });

  it("someone who isn't a member can't host as it", async () => {
    expect((await call("POST", "/v1/tournaments", "stranger", body())).statusCode).toBe(403);
  });

  it("hostHidden is never taken from the request", async () => {
    expect((await call("POST", "/v1/tournaments", "staff", { ...body({ hostId: "plain1" }), hostHidden: true })).statusCode).toBe(400);
    const id = await make("plain1", "owner");
    expect(store.doc(`tournaments/${id}`)?.hostHidden).toBeUndefined();
    expect(store.doc(`tournaments/${id}`)).toMatchObject({ hostOfficial: false });
  });

  it("ordinary and official-only hosts are unchanged: no hostHidden at all", async () => {
    store.put("teams/off1", org({ name: "Official Org", official: true }));
    const id = await make("off1", "owner");
    const t = store.doc(`tournaments/${id}`) as Record<string, unknown>;
    expect(t).toMatchObject({ hostOfficial: true });
    expect("hostHidden" in t).toBe(false);
  });

  it("saving the event re-reads the host: it stays marked, and a stale marker is dropped once the host is visible", async () => {
    const id = await make("hy1");
    const patch = () => call("PATCH", `/v1/tournaments/${id}`, "staff", (({ hostId: _h, kind: _k, entryType: _e, ...rest }) => rest)(body({ name: "Hylite Open 2027" })));
    expect((await patch()).statusCode).toBe(204);
    expect(store.doc(`tournaments/${id}`)).toMatchObject({ name: "Hylite Open 2027", hostHidden: true });
    store.put("teams/hy1", org({ official: true, ...hostStaff }));
    expect((await patch()).statusCode).toBe(204);
    expect("hostHidden" in (store.doc(`tournaments/${id}`) as Record<string, unknown>)).toBe(false);
    // And an event made while it was visible picks the marker up when it is hidden.
    // Staff are players with the manageEvents grant, as set-staff.mjs --host adds them (not coaches).
  store.put("teams/hy1", org({ official: true, hidden: true, ...hostStaff }));
    expect((await patch()).statusCode).toBe(204);
    expect(store.doc(`tournaments/${id}`)).toMatchObject({ hostHidden: true });
  });
});
