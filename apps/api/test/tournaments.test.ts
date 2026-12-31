// Hosted tournaments and leagues, following `match /tournaments/{id}` in
// firestore.rules (one case per conjunct) and the app's own checks.
import { type EngineGame, scheduleFor, engineSettings } from "@stall10/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { type DocQueries, listDocQueries } from "../src/queries.js";
import { FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const registrationDay = Date.UTC(2026, 10, 14, 12);
/** The event day, after its first game (9:00): the gate refuses scores and going live before. */
const eventDay = Date.UTC(2026, 11, 5, 12);
let now = registrationDay;
let store: FakeStore;
/** Collections the service queried, to check callers are authorized before any list. */
let queried: string[];
type Res = { status: number; json: () => any };
let call: (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: object, uid?: string) => Promise<Res>;

const iso = (y: number, m: number, d: number, h = 0) => new Date(Date.UTC(y, m, d, h)).toISOString();
const settings = {
  format: "roundRobin",
  playersOnField: 7,
  poolCount: 2,
  gameMinutes: 60,
  breakMinutes: 10,
  scoreCap: 15,
  timeoutsPerHalf: 2,
  fields: 2,
  startsAt: iso(2026, 11, 5, 9),
  idealEndsAt: null,
  laterDays: [],
  scoring: "points",
};
const details = (o: Record<string, unknown> = {}) => ({
  name: "Spring Fling",
  description: "",
  location: "Park",
  startsOn: iso(2026, 11, 5),
  endsOn: null,
  visibility: "public",
  bidFee: null,
  teamEntry: false,
  teamFee: null,
  season: null,
  draftMode: "balanced",
  format: { settings, level: "club", maxTeams: 8, minRoster: null },
  divisions: ["mixed"],
  ...o,
});
const hosting = (o: Record<string, unknown> = {}) => ({ hostId: "host", kind: "tournament", entryType: "teams", ...details(), ...o });

const code = (r: Res) => r.json().error?.code;
const team = (name: string, captain: string, o: Record<string, unknown> = {}) => ({
  name,
  kind: "team",
  division: "mixed",
  level: "club",
  ownerId: captain,
  members: { [captain]: "owner", [`${captain}2`]: "player" },
  memberIds: [captain, `${captain}2`],
  ...o,
});

beforeEach(() => {
  now = registrationDay;
  store = new FakeStore(() => now);
  queried = [];
  const list = listDocQueries(store);
  const queries: DocQueries = {
    ids: (c, limit, where) => (queried.push(c), list.ids(c, limit, where)),
    fields: (c, f, limit, where) => (queried.push(c), list.fields(c, f, limit, where)),
  };
  const app = buildApp({
    verifier: new FakeVerifier(),
    users: new FakeUsers(),
    teams: new FakeTeamRepository(),
    store,
    queries,
    media: new FakeMediaStorage(),
    now: () => now,
    writeLimits: false,
  });
  call = async (method, url, body, uid = "mgr") => {
    const res = await app.inject({ method, url, ...(body && { payload: body }), headers: { authorization: `Bearer token:${uid}` } });
    return { status: res.statusCode, json: () => res.json() };
  };
  store.put("teams/host", {
    name: "Host Club",
    kind: "community",
    ownerId: "owner",
    members: { owner: "owner", mgr: "player", fan: "player" },
    memberIds: ["owner", "mgr", "fan"],
    memberPerms: { mgr: ["manageEvents"] },
  });
  store.put("teams/red", team("Red", "cap"));
  store.put("teams/blue", team("Blue", "bcap"));
  store.put("teams/green", team("Green", "gcap"));
  for (const t of ["red", "blue", "green"]) for (let i = 0; i < 7; i++) store.put(`teams/${t}/roster/p${i}`, { name: `P${i}` });
});

async function host(o: Record<string, unknown> = {}) {
  const res = await call("POST", "/v1/tournaments", hosting(o));
  expect(res.status).toBe(201);
  const id = res.json().id as string;
  return { id, div: (store.doc(`tournaments/${id}`)?.divisions as Array<{ id: string }>)[0].id };
}
async function open(o: Record<string, unknown> = {}) {
  const t = await host(o);
  expect((await call("PUT", `/v1/tournaments/${t.id}/status`, { status: "registration" })).status).toBe(204);
  return t;
}
async function enter(id: string, div: string, teamId: string, captain: string) {
  return call("PUT", `/v1/tournaments/${id}/entries/${teamId}`, { divisionId: div, captainIds: [captain] }, captain);
}
async function accepted(teams: Array<[string, string]>) {
  const t = await open();
  for (const [teamId, cap] of teams) {
    expect((await enter(t.id, t.div, teamId, cap)).status).toBe(200);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/${teamId}/status`, { status: "accepted" })).status).toBe(204);
  }
  return t;
}
const gameBody = (g: EngineGame) => ({
  id: g.id,
  order: g.order,
  stage: g.stage,
  round: g.round,
  label: g.label,
  pool: g.pool,
  field: g.field,
  startsAt: g.startsAt?.toISOString() ?? null,
  teamA: g.teamA,
  teamB: g.teamB,
  sourceA: g.sourceA,
  sourceB: g.sourceB,
  ifNeeded: g.ifNeeded,
  ...(g.place != null && { place: g.place }),
});
const plan = (seeds: string[], format = "roundRobin") =>
  scheduleFor(seeds, engineSettings({ ...settings, format })).games.map(gameBody);

describe("hosting (create: manages, createdBy, createdAt, validHosted, officialHost)", () => {
  it("manages(): only the host's members with Manage events", async () => {
    expect((await call("POST", "/v1/tournaments", hosting(), "fan")).status).toBe(403);
    expect((await call("POST", "/v1/tournaments", hosting(), "stranger")).status).toBe(403);
    expect((await call("POST", "/v1/tournaments", hosting({ hostId: "ghost" }))).status).toBe(404);
  });

  it("writes the app's document: createdBy the caller, createdAt the server's time, host details from the team, a draft", async () => {
    const { id, div } = await host();
    const t = store.doc(`tournaments/${id}`) as Record<string, unknown>;
    expect(Object.keys(t).sort()).toEqual(
      [
        "hostId", "hostName", "hostKind", "hostOfficial", "name", "startsOn", "endsOn", "description", "location", "visibility",
        "entryType", "status", "bidFee", "teamEntry", "teamFee", "kind", "season", "draftMode", "inviteReplyDays", "entryDeadline", "director", "divisions", "format", "createdBy", "createdAt",
      ].sort(),
    );
    expect(t).toMatchObject({ createdBy: "mgr", createdAt: new Date(now), hostName: "Host Club", hostKind: "community", hostOfficial: false, status: "draft" });
    expect(t.startsOn).toBeInstanceOf(Date);
    expect(store.doc(`tournaments/${id}/divisions/${div}`)).toMatchObject({ division: "mixed", level: "club", maxTeams: 8, seeds: [], captains: {}, placements: [], teams: [] });
  });

  it("a team hosting can enter itself: accepted and seeded in its own division, the creator its captain", async () => {
    store.put("teams/red", { ...team("Red", "cap", { division: "open" }), memberPerms: { cap2: ["manageEvents"] } });
    const res = await call("POST", "/v1/tournaments", hosting({ hostId: "red", enterHost: true, divisions: ["mixed", "open"] }), "cap2");
    expect(res.status).toBe(201);
    const id = res.json().id as string;
    const divs = store.doc(`tournaments/${id}`)?.divisions as Array<{ id: string; division: string }>;
    const open = divs.find((d) => d.division === "open")!;
    const mixed = divs.find((d) => d.division === "mixed")!;
    expect(store.doc(`tournaments/${id}/divisions/${open.id}`)).toMatchObject({ seeds: ["red"], captains: { red: ["cap2"] } });
    expect(store.doc(`tournaments/${id}/divisions/${mixed.id}`)).toMatchObject({ seeds: [], captains: {} });
    expect(store.doc(`tournaments/${id}/entries/red`)).toMatchObject({ teamId: "red", teamName: "Red", divisionId: open.id, status: "accepted", captainIds: ["cap2"] });
  });

  it("without enterHost, for groups, and for player sign-up events, the host isn't entered", async () => {
    store.put("teams/red", { ...team("Red", "cap"), memberPerms: { cap2: ["manageEvents"] } });
    const plain = (await call("POST", "/v1/tournaments", hosting({ hostId: "red" }), "cap2")).json().id as string;
    expect(store.doc(`tournaments/${plain}/entries/red`)).toBeUndefined();
    const group = (await host({ enterHost: true })).id;
    expect(store.doc(`tournaments/${group}/entries/host`)).toBeUndefined();
    const hat = await call("POST", "/v1/tournaments", hosting({ hostId: "red", enterHost: true, entryType: "players" }), "cap2");
    if (hat.status === 201) expect(store.doc(`tournaments/${hat.json().id}/entries/red`)).toBeUndefined();
  });

  it("extra keys in the body are refused (hasOnly), so createdBy can't be forged", async () => {
    expect((await call("POST", "/v1/tournaments", { ...hosting(), createdBy: "owner" })).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", { ...hosting(), status: "live" })).status).toBe(400);
  });

  it("officialHost(): the badge comes only from an official host team", async () => {
    const { id } = await host();
    expect(store.doc(`tournaments/${id}`)?.hostOfficial).toBe(false);
    store.put("teams/host", { ...store.doc("teams/host"), official: true });
    const b = await host();
    expect(store.doc(`tournaments/${b.id}`)?.hostOfficial).toBe(true);
  });

  it("teamEntry only when players sign up", async () => {
    expect((await call("POST", "/v1/tournaments", hosting({ teamEntry: true }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ teamEntry: true, entryType: "players" }))).status).toBe(201);
  });

  it("validBidFee(): amount 0 to 10,000,000 cents, a three-letter currency, instructions up to 500, dueAt a date", async () => {
    const fee = { amountCents: 25000, currency: "USD", instructions: "Venmo", dueAt: iso(2026, 11, 1) };
    expect((await call("POST", "/v1/tournaments", hosting({ bidFee: fee }))).status).toBe(201);
    expect((await call("POST", "/v1/tournaments", hosting({ bidFee: { ...fee, amountCents: 10_000_001 } }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ bidFee: { ...fee, amountCents: -1 } }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ bidFee: { ...fee, amountCents: 1.5 } }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ bidFee: { ...fee, currency: "usd" } }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ bidFee: { ...fee, instructions: "x".repeat(501) } }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ bidFee: { ...fee, dueAt: "soon" } }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ bidFee: { ...fee, extra: 1 } }))).status).toBe(400);
  });

  it("the team spot fee follows the same rules and is needed with a fee", async () => {
    const fee = { amountCents: 1000, currency: "USD", instructions: "", dueAt: null };
    const players = { entryType: "players", teamEntry: true, bidFee: fee };
    expect((await call("POST", "/v1/tournaments", hosting(players))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ ...players, teamFee: { ...fee, currency: "X" } }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ ...players, teamFee: { ...fee, amountCents: 30000 } }))).status).toBe(201);
  });

  it("validSeason(): leagues only; weeks 1-26, playoff weeks 0-3 and no more than the weeks, playoffs of 0, 2, 4 or 8, 1-2 games a night, up to 10 skipped dates", async () => {
    const season = { weeks: 8, playoffWeeks: 1, playoffTeams: 4, gamesPerNight: 1, skipDates: [] };
    const league = (s: Record<string, unknown>) => hosting({ kind: "league", season: { ...season, ...s } });
    expect((await call("POST", "/v1/tournaments", hosting({ season }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", league({}))).status).toBe(201);
    expect((await call("POST", "/v1/tournaments", league({ weeks: 0 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", league({ weeks: 27 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", league({ playoffWeeks: 4 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", league({ weeks: 2, playoffWeeks: 3 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", league({ weeks: 2, playoffWeeks: 2 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", league({ playoffTeams: 3 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", league({ gamesPerNight: 3 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", league({ skipDates: Array.from({ length: 11 }, (_, i) => iso(2027, 0, i + 1)) }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", league({ playoffTeams: 4, playoffWeeks: 0 }))).status).toBe(400);
  });

  it("validFormat(): a settings map, a level, 2-64 teams, roster minimum 2-30", async () => {
    const format = (f: Record<string, unknown>) => hosting({ format: { settings, level: "club", maxTeams: 8, minRoster: null, ...f } });
    expect((await call("POST", "/v1/tournaments", format({ level: "pro" }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", format({ maxTeams: 1 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", format({ maxTeams: 65 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", format({ minRoster: 1 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", format({ minRoster: 31 }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", format({ settings: { ...settings, format: "swiss" } }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", format({ extra: true }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", format({ minRoster: 5 }))).status).toBe(201);
  });

  it("names, text and choices: name 1-100, description 2000, location 200, visibility, kind, entry type, draft mode, dates", async () => {
    expect((await call("POST", "/v1/tournaments", hosting({ name: "" }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ name: "x".repeat(101) }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ description: "x".repeat(2001) }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ location: "x".repeat(201) }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ visibility: "secret" }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ kind: "camp" }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ entryType: "both" }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ draftMode: "random" }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ startsOn: "tomorrow" }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ endsOn: iso(2026, 11, 1) }))).status).toBe(400);
  });

  it("divisions: at least one, each once", async () => {
    expect((await call("POST", "/v1/tournaments", hosting({ divisions: [] }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ divisions: ["mixed", "mixed"] }))).status).toBe(400);
    expect((await call("POST", "/v1/tournaments", hosting({ divisions: ["coed"] }))).status).toBe(400);
    const res = await call("POST", "/v1/tournaments", hosting({ divisions: ["women", "mixed"] }));
    expect((store.doc(`tournaments/${res.json().id}`)?.divisions as Array<{ division: string }>).map((d) => d.division)).toEqual(["mixed", "women"]);
  });
});

describe("editing (update: manages, hostId/createdBy/createdAt kept, validHosted)", () => {
  it("only managers; a draft is hidden from everyone else", async () => {
    const { id } = await host();
    expect((await call("PATCH", `/v1/tournaments/${id}`, details(), "fan")).status).toBe(404);
    await call("PUT", `/v1/tournaments/${id}/status`, { status: "registration" });
    expect((await call("PATCH", `/v1/tournaments/${id}`, details(), "fan")).status).toBe(403);
    expect((await call("PATCH", "/v1/tournaments/ghost", details())).status).toBe(404);
  });

  it("keeps hostId, createdBy, createdAt, kind and entry type; can't take them in the body", async () => {
    const { id } = await host();
    expect((await call("PATCH", `/v1/tournaments/${id}`, { ...details(), hostId: "red" })).status).toBe(400);
    expect((await call("PATCH", `/v1/tournaments/${id}`, { ...details(), kind: "league" })).status).toBe(400);
    expect((await call("PATCH", `/v1/tournaments/${id}`, details({ name: "Fall Fling" }), "owner")).status).toBe(204);
    expect(store.doc(`tournaments/${id}`)).toMatchObject({ name: "Fall Fling", hostId: "host", createdBy: "mgr", createdAt: new Date(now), kind: "tournament" });
  });

  it("validHosted() on update too", async () => {
    const { id } = await host();
    expect((await call("PATCH", `/v1/tournaments/${id}`, details({ season: { weeks: 8, playoffWeeks: 0, playoffTeams: 0, gamesPerNight: 1, skipDates: [] } }))).status).toBe(400);
    expect((await call("PATCH", `/v1/tournaments/${id}`, details({ teamEntry: true }))).status).toBe(400);
  });

  it("opens and closes divisions; a division with teams stays; the format follows until schedules are out", async () => {
    const t = await accepted([["red", "cap"]]);
    expect((await call("PATCH", `/v1/tournaments/${t.id}`, details({ divisions: ["women"], format: { settings, level: "club", maxTeams: 12, minRoster: null } }))).status).toBe(204);
    const list = store.doc(`tournaments/${t.id}`)?.divisions as Array<{ id: string; division: string }>;
    expect(list.map((d) => d.division)).toEqual(["mixed", "women"]);
    // Unticked but locked: it stays, as it was.
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.maxTeams).toBe(8);
    expect(store.doc(`tournaments/${t.id}/divisions/${list[1].id}`)?.maxTeams).toBe(12);
    expect((await call("PATCH", `/v1/tournaments/${t.id}`, details({ divisions: ["mixed", "women"], format: { settings, level: "club", maxTeams: 12, minRoster: null } }))).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.maxTeams).toBe(12);
    const women = list[1].id;
    expect((await call("PATCH", `/v1/tournaments/${t.id}`, details({ divisions: ["mixed"] }))).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/divisions/${women}`)).toBeUndefined();
    // Publishing a schedule makes it scheduled (it isn't set by hand).
    store.put(`tournaments/${t.id}`, { ...store.doc(`tournaments/${t.id}`)!, status: "scheduled" });
    expect((await call("PATCH", `/v1/tournaments/${t.id}`, details({ format: { settings, level: "club", maxTeams: 16, minRoster: null } }))).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.maxTeams).toBe(8);
  });
});

describe("closing a division with many games", () => {
  it("deletes every game, a page at a time, then the division", async () => {
    const t = await host({ divisions: ["mixed", "women"] });
    const women = (store.doc(`tournaments/${t.id}`)?.divisions as Array<{ id: string; division: string }>).find((d) => d.division === "women")!.id;
    for (let i = 0; i < 1000; i++) store.put(`tournaments/${t.id}/divisions/${women}/games/g${String(i).padStart(4, "0")}`, { order: i });
    let biggest = 0;
    const transact = store.transact.bind(store);
    store.transact = (fn) =>
      transact((tx) => {
        let writes = 0;
        const count = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => (writes++, (biggest = Math.max(biggest, writes)), f(...a));
        return fn({ ...tx, create: count(tx.create), set: count(tx.set), update: count(tx.update), merge: count(tx.merge), delete: count(tx.delete) });
      });
    expect((await call("PATCH", `/v1/tournaments/${t.id}`, details({ divisions: ["mixed"] }))).status).toBe(204);
    expect([...store.docs.keys()].filter((k) => k.includes(`/divisions/${women}`))).toEqual([]);
    expect(biggest).toBeLessThanOrEqual(500);
  });

  it("deletes nothing when the request is refused", async () => {
    const t = await host({ divisions: ["mixed", "women"] });
    const women = (store.doc(`tournaments/${t.id}`)?.divisions as Array<{ id: string; division: string }>).find((d) => d.division === "women")!.id;
    store.put(`tournaments/${t.id}/divisions/${women}/games/g1`, { order: 1 });
    const bad = details({ divisions: ["mixed"], season: { weeks: 4, playoffTeams: 0, playoffWeeks: 0 } });
    expect((await call("PATCH", `/v1/tournaments/${t.id}`, bad)).status).toBe(400);
    expect(store.doc(`tournaments/${t.id}/divisions/${women}/games/g1`)).toBeDefined();
  });
});

describe("status and delete", () => {
  it("registration opens only within 60 days of the start (the location can come later)", async () => {
    const far = iso(2027, 1, 1);
    const { id } = await host({ startsOn: far, location: "", format: { settings: { ...settings, startsAt: far }, level: "club", maxTeams: 8, minRoster: null } });
    const r = await call("PUT", `/v1/tournaments/${id}/status`, { status: "registration" });
    expect(r.status).toBe(412);
    expect(r.json().error.message).toContain("Registration opens 60 days before the event, on Dec 3, 2026");
    expect(store.doc(`tournaments/${id}`)?.status).toBe("draft");
    // Open (no location yet), it can't be moved out of the window.
    const near = await open({ location: "" });
    const moved = await call("PATCH", `/v1/tournaments/${near.id}`, details({ startsOn: far }));
    expect(moved.status).toBe(412);
    expect(moved.json().error.message).toContain("Move it back to a draft first");
  });

  it("managers set any listed status", async () => {
    const { id } = await host();
    expect((await call("PUT", `/v1/tournaments/${id}/status`, { status: "registration" }, "fan")).status).toBe(404);
    await call("PUT", `/v1/tournaments/${id}/status`, { status: "registration" });
    expect((await call("PUT", `/v1/tournaments/${id}/status`, { status: "draft" }, "fan")).status).toBe(403);
    expect((await call("PUT", `/v1/tournaments/${id}/status`, { status: "over" })).status).toBe(400);
    expect((await call("PUT", `/v1/tournaments/${id}/status`, { status: "seeding" })).status).toBe(204);
    expect(store.doc(`tournaments/${id}`)?.status).toBe("seeding");
  });

  it("delete: managers only, with every subcollection", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games: plan(["red", "blue"]) });
    store.put(`tournaments/${t.id}/payments/red`, { paid: true });
    store.put(`tournaments/${t.id}/signups/u1`, { name: "U" });
    store.put(`tournaments/${t.id}/drafts/${t.div}`, { captainIds: [] });
    store.put(`tournaments/${t.id}/drafts/${t.div}/details/pool`, {});
    expect((await call("DELETE", `/v1/tournaments/${t.id}`, undefined, "cap")).status).toBe(403);
    expect((await call("DELETE", `/v1/tournaments/${t.id}`)).status).toBe(204);
    expect([...store.docs.keys()].filter((k) => k.startsWith(`tournaments/${t.id}`))).toEqual([]);
  });

  it("delete takes the event's automatic score posts with it, and no one else's posts", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    const other = await accepted([["red", "cap"], ["blue", "bcap"]]);
    const host = store.doc(`tournaments/${t.id}`)?.hostId as string;
    const key = `tournament_${host}_${t.id}`;
    const score = (tid: string, k: string) => ({ kind: "score", score: { tournamentId: tid, divisionId: "d", gameId: "g" }, tournamentKey: k, body: "A 1–0 B" });
    store.put(`teams/${host}/posts/score_${t.id}_d_g1`, score(t.id, key));
    store.put(`teams/${host}/posts/score_${t.id}_d_g2`, score(t.id, key));
    // An ordinary post about the event, another event's score post, a post of another host.
    store.put(`teams/${host}/posts/plain`, { body: "See you there", tournamentKey: key });
    store.put(`teams/${host}/posts/score_${other.id}_d_g1`, score(other.id, `tournament_${host}_${other.id}`));
    store.put(`teams/elsewhere/posts/score_${t.id}_d_g1`, score(t.id, key));
    // A post claiming this key but for another event isn't ours to delete.
    store.put(`teams/${host}/posts/odd`, score("someone-else", key));
    expect((await call("DELETE", `/v1/tournaments/${t.id}`)).status).toBe(204);
    expect(store.doc(`teams/${host}/posts/score_${t.id}_d_g1`)).toBeUndefined();
    expect(store.doc(`teams/${host}/posts/score_${t.id}_d_g2`)).toBeUndefined();
    expect(store.doc(`teams/${host}/posts/plain`)).toBeDefined();
    expect(store.doc(`teams/${host}/posts/odd`)).toBeDefined();
    expect(store.doc(`teams/${host}/posts/score_${other.id}_d_g1`)).toBeDefined();
    expect(store.doc(`teams/elsewhere/posts/score_${t.id}_d_g1`)).toBeDefined();
  });

  it("a division with accepted teams can't be removed; an empty one goes with its games and its place in the list", async () => {
    const t = await accepted([["red", "cap"]]);
    expect(code(await call("DELETE", `/v1/tournaments/${t.id}/divisions/${t.div}`))).toBe("failed_precondition");
    const b = await host({ divisions: ["mixed", "open"] });
    const open = (store.doc(`tournaments/${b.id}`)?.divisions as Array<{ id: string }>)[1].id;
    expect((await call("DELETE", `/v1/tournaments/${b.id}/divisions/${open}`, undefined, "fan")).status).toBe(404);
    expect((await call("DELETE", `/v1/tournaments/${b.id}/divisions/${open}`)).status).toBe(204);
    expect(store.doc(`tournaments/${b.id}/divisions/${open}`)).toBeUndefined();
    expect(store.doc(`tournaments/${b.id}`)?.divisions).toHaveLength(1);
  });
});

describe("authorized before anything is listed", () => {
  it("strangers and fans are refused before a query, and every chunked write is re-checked", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    const games = plan(["red", "blue"]);
    expect((await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games })).status).toBe(204);
    store.put(`tournaments/${t.id}/divisions/${t.div}/games/${games[0].id}`, {
      ...(store.doc(`tournaments/${t.id}/divisions/${t.div}/games/${games[0].id}`) as object),
      status: "reported",
      report: { scoreA: 11, scoreB: 5, byTeam: games[0].teamA },
    });
    const d = `/v1/tournaments/${t.id}/divisions/${t.div}`;
    const g = `${d}/games/${games[0].id}`;
    for (const [method, url, body, uid, status] of [
      ["POST", `${d}/reconcile`, undefined, "fan", 403],
      ["POST", `${d}/reconcile`, undefined, "stranger", 403],
      ["PATCH", `/v1/tournaments/${t.id}`, details(), "fan", 403],
      ["DELETE", d, undefined, "fan", 403],
      ["PUT", `${d}/schedule`, { games }, "fan", 403],
      ["PUT", `${g}/score`, { scoreA: 11, scoreB: 5 }, "fan", 403],
      ["POST", `${d}/seed-bracket`, undefined, "fan", 403],
      ["POST", `${g}/confirm`, { scoreA: 11, scoreB: 5 }, "fan", 403],
      // The reporting captain can't confirm their own report.
      ["POST", `${g}/confirm`, { scoreA: 11, scoreB: 5 }, games[0].teamA === "red" ? "cap" : "bcap", 403],
      ["PUT", `/v1/tournaments/${t.id}/entries/green`, { divisionId: t.div, captainIds: ["gcap"] }, "fan", 403],
    ] as const) {
      queried = [];
      const res = await call(method, url, body as object | undefined, uid);
      expect([res.status, url]).toEqual([status, url]);
      expect([queried, url]).toEqual([[], url]);
    }
  });

  it("a schedule body past the 64 KB default reaches the checks (its own bodyLimit)", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    const [g] = plan(["red", "blue"]);
    const games = Array.from({ length: 300 }, (_, i) => ({ ...g, id: `g${String(i + 1).padStart(3, "0")}`, order: i, teamA: "x".repeat(128) }));
    expect(JSON.stringify({ games }).length).toBeGreaterThan(64 * 1024);
    const res = await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games });
    expect(res.status).toBe(400);
    expect(res.json().error.message).toMatch(/doesn't match the division's teams/);
  });

  it("delete pages through subcollections bigger than one list", async () => {
    const t = await host();
    for (let i = 0; i < 2300; i++) store.put(`tournaments/${t.id}/entries/team${String(i).padStart(4, "0")}`, { status: "applied" });
    for (let i = 0; i < 500; i++) store.put(`tournaments/${t.id}/divisions/${t.div}/games/g${String(i).padStart(4, "0")}`, { order: i });
    store.put(`tournaments/${t.id}/drafts/${t.div}`, { status: "finished" });
    store.put(`tournaments/${t.id}/drafts/${t.div}/details/pool`, {});
    store.put(`tournaments/${t.id}/drafts/${t.div}/details/extra`, {});
    expect((await call("DELETE", `/v1/tournaments/${t.id}`)).status).toBe(204);
    expect([...store.docs.keys()].filter((k) => k.startsWith(`tournaments/${t.id}`))).toEqual([]);
  });
});

describe("entries (validEntry, teamApplies, teamEdits, teamWithdraws, manages)", () => {
  it("teamApplies(): teamAdmin, status applied, registration open, a team, written with the server's time", async () => {
    const t = await host();
    expect(code(await enter(t.id, t.div, "red", "cap"))).toBe("not_found");
    await call("PUT", `/v1/tournaments/${t.id}/status`, { status: "registration" });
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: t.div, captainIds: ["cap"] }, "cap2")).status).toBe(403);
    expect((await enter(t.id, t.div, "red", "cap")).status).toBe(200);
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toEqual({ teamName: "Red", divisionId: t.div, status: "applied", captainIds: ["cap"], teamId: "red", replyBy: null, roster: [], rosterSetAt: null, reason: null, updatedAt: new Date(now) });
    await call("PUT", `/v1/tournaments/${t.id}/status`, { status: "seeding" });
    expect(code(await enter(t.id, t.div, "blue", "bcap"))).toBe("failed_precondition");
    store.put("teams/group", { ...team("Group", "gl"), kind: "community" });
    await call("PUT", `/v1/tournaments/${t.id}/status`, { status: "registration" });
    expect(code(await call("PUT", `/v1/tournaments/${t.id}/entries/group`, { divisionId: t.div, captainIds: ["gl"] }, "gl"))).toBe("invalid_argument");
  });

  it("player-entry events take teams only when they reserve spots", async () => {
    const t = await open({ entryType: "players" });
    expect(code(await enter(t.id, t.div, "red", "cap"))).toBe("failed_precondition");
    const m = await open({ entryType: "players", teamEntry: true });
    store.put("teams/new", team("New", "nc"));
    expect((await enter(m.id, m.div, "new", "nc")).status).toBe(200);
  });

  it("invite only: a team enters by accepting the host's invite, straight in (seeded, its captains reporting)", async () => {
    const t = await open({ visibility: "inviteOnly" });
    expect(code(await enter(t.id, t.div, "red", "cap"))).toBe("permission_denied");
    expect((await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div }, "cap")).status).toBe(403);
    expect((await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div })).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toMatchObject({ status: "invited", captainIds: [] });
    expect(code(await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div }))).toBe("already_exists");
    const res = await enter(t.id, t.div, "red", "cap");
    expect(res.status).toBe(200);
    expect(res.json()).toEqual({ status: "accepted" });
    expect(store.doc(`tournaments/${t.id}/entries/red`)?.status).toBe("accepted");
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)).toMatchObject({ seeds: ["red"], captains: { red: ["cap"] } });
  });

  it("an invite taken up when the division is full goes on the waitlist", async () => {
    const t = await open({ visibility: "inviteOnly", format: { settings, level: "club", maxTeams: 2, minRoster: null } });
    for (const team of ["red", "blue", "green"]) await call("POST", `/v1/tournaments/${t.id}/entries/${team}/invite`, { divisionId: t.div });
    expect((await enter(t.id, t.div, "red", "cap")).json()).toEqual({ status: "accepted" });
    expect((await enter(t.id, t.div, "blue", "bcap")).json()).toEqual({ status: "accepted" });
    expect((await enter(t.id, t.div, "green", "gcap")).json()).toEqual({ status: "waitlisted" });
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.seeds).toEqual(["red", "blue"]);
  });

  it("an application still waits for the host", async () => {
    const t = await open();
    expect((await enter(t.id, t.div, "red", "cap")).json()).toEqual({ status: "applied" });
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.seeds).toEqual([]);
  });

  it("declining an invite: the team withdraws saying why; the reason goes if it enters again", async () => {
    const t = await open({ visibility: "inviteOnly" });
    await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div });
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "withdrawn", reason: "declined" }, "cap")).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toMatchObject({ status: "withdrawn", reason: "declined" });
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "withdrawn", reason: "bored" }, "cap")).status).toBe(400);
    await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div });
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toMatchObject({ status: "invited", reason: null });
  });

  it("validEntry(): 1-4 captains, every one on the team; a real division", async () => {
    const t = await open();
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: t.div, captainIds: [] }, "cap")).status).toBe(400);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: t.div, captainIds: ["a", "b", "c", "d", "e"] }, "cap")).status).toBe(400);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: t.div, captainIds: ["bcap"] }, "cap")).status).toBe(400);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: "nope", captainIds: ["cap"] }, "cap")).status).toBe(404);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: t.div, captainIds: ["cap", "cap2"] }, "cap")).status).toBe(200);
  });

  it("entering doesn't need the roster yet: it's named for the event later", async () => {
    const t = await open({ format: { settings, level: "club", maxTeams: 8, minRoster: 10 } });
    expect((await enter(t.id, t.div, "red", "cap")).status).toBe(200);
  });

  it("the event roster: the team's admins or captains, players from its roster, at least the minimum (any where teams reserve spots), until play starts", async () => {
    const t = await open({ format: { settings, level: "club", maxTeams: 8, minRoster: 3 } });
    const url = `/v1/tournaments/${t.id}/entries/red/roster`;
    expect((await call("PUT", url, { playerIds: ["p0", "p1", "p2"] }, "cap"))).toMatchObject({ status: 404 });
    await enter(t.id, t.div, "red", "cap");
    // Not a stranger, another team's captain or a player.
    expect((await call("PUT", url, { playerIds: ["p0", "p1", "p2"] }, "bcap")).status).toBe(403);
    expect((await call("PUT", url, { playerIds: ["p0", "p1", "p2"] }, "fan")).status).toBe(403);
    // Too few, someone not on the roster, twice the same.
    expect(code(await call("PUT", url, { playerIds: ["p0", "p1"] }, "cap"))).toBe("invalid_argument");
    expect(code(await call("PUT", url, { playerIds: ["p0", "p1", "ghost"] }, "cap"))).toBe("invalid_argument");
    expect((await call("PUT", url, { playerIds: ["p0", "p0", "p1"] }, "cap")).status).toBe(400);
    expect((await call("PUT", url, { playerIds: ["p0", "p1", "p2"] }, "cap")).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toMatchObject({ roster: ["p0", "p1", "p2"], rosterSetAt: new Date(now) });
    // A captain named for the event (not an admin of the team) can change it too.
    await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: t.div, captainIds: ["cap2"] }, "cap");
    expect((await call("PUT", url, { playerIds: ["p3", "p4", "p5"] }, "cap2")).status).toBe(204);
    // The roster stays through the host's decision.
    await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "accepted" });
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toMatchObject({ status: "accepted", roster: ["p3", "p4", "p5"] });
    // Locked once play starts.
    store.put(`tournaments/${t.id}`, { ...store.doc(`tournaments/${t.id}`)!, status: "live" });
    expect(code(await call("PUT", url, { playerIds: ["p0", "p1", "p2"] }, "cap"))).toBe("failed_precondition");
    // Teams reserving spots fill theirs as they go.
    const m = await open({ entryType: "players", teamEntry: true });
    await enter(m.id, m.div, "blue", "bcap");
    expect((await call("PUT", `/v1/tournaments/${m.id}/entries/blue/roster`, { playerIds: ["p0"] }, "bcap")).status).toBe(204);
  });

  it("a league division takes teams of its division and level", async () => {
    const season = { weeks: 8, playoffWeeks: 0, playoffTeams: 0, gamesPerNight: 1, skipDates: [] };
    const t = await open({ kind: "league", season, format: { settings, level: "college", maxTeams: 8, minRoster: null } });
    expect(code(await enter(t.id, t.div, "red", "cap"))).toBe("failed_precondition");
    store.put("teams/red", { ...store.doc("teams/red"), level: "college" });
    expect((await enter(t.id, t.div, "red", "cap"))?.status).toBe(200);
  });

  it("teamEdits(): captains change, status and division stay", async () => {
    const t = await accepted([["red", "cap"]]);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: t.div, captainIds: ["cap2"] }, "cap")).status).toBe(200);
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toMatchObject({ status: "accepted", captainIds: ["cap2"] });
    expect(code(await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: "other", captainIds: ["cap"] }, "cap"))).toBe("not_found");
  });

  it("a declined team doesn't apply again on its own", async () => {
    const t = await open();
    await enter(t.id, t.div, "red", "cap");
    await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "declined" });
    expect(code(await enter(t.id, t.div, "red", "cap"))).toBe("failed_precondition");
  });

  it("teamWithdraws(): the team's admins withdraw, only that", async () => {
    const t = await open();
    await enter(t.id, t.div, "red", "cap");
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "accepted" }, "cap")).status).toBe(403);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "withdrawn" }, "cap2")).status).toBe(403);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "withdrawn" }, "cap")).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toMatchObject({ status: "withdrawn", captainIds: ["cap"], teamName: "Red" });
    expect((await enter(t.id, t.div, "red", "cap")).status).toBe(200);
  });

  it("the host accepts (seeded last, captains report), unless the division is full; anything else unseeds", async () => {
    const t = await open({ format: { settings, level: "club", maxTeams: 2, minRoster: null } });
    for (const [id, c] of [["red", "cap"], ["blue", "bcap"], ["green", "gcap"]]) await enter(t.id, t.div, id, c);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "accepted" })).status).toBe(204);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/blue/status`, { status: "accepted" })).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)).toMatchObject({ seeds: ["red", "blue"], captains: { red: ["cap"], blue: ["bcap"] } });
    expect(code(await call("PUT", `/v1/tournaments/${t.id}/entries/green/status`, { status: "accepted" }))).toBe("failed_precondition");
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "waitlisted" })).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)).toMatchObject({ seeds: ["blue"], captains: { blue: ["bcap"] } });
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/ghost/status`, { status: "accepted" })).status).toBe(404);
  });

  it("seeds: the host reorders the accepted teams, not adds or drops them, until the schedule is out", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    const url = `/v1/tournaments/${t.id}/divisions/${t.div}/seeds`;
    expect((await call("PUT", url, { seeds: ["blue", "red"] }, "cap")).status).toBe(403);
    expect(code(await call("PUT", url, { seeds: ["blue", "green"] }))).toBe("failed_precondition");
    expect((await call("PUT", url, { seeds: ["blue", "red"] })).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.seeds).toEqual(["blue", "red"]);
    await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games: plan(["blue", "red"]) });
    expect(code(await call("PUT", url, { seeds: ["red", "blue"] }))).toBe("failed_precondition");
  });
});

describe("invites: reply-by time, expiry, the team's list and declining", () => {
  const day = 24 * 60 * 60 * 1000;
  // The event starts 2026-12-05; `now` is 2026-11-14 12:00 UTC.
  it("an invite carries the event's reply-by time and the team id", async () => {
    const t = await open({ visibility: "inviteOnly", inviteReplyDays: 14 });
    expect(store.doc(`tournaments/${t.id}`)?.inviteReplyDays).toBe(14);
    expect((await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div })).status).toBe(204);
    const entry = store.doc(`tournaments/${t.id}/entries/red`)!;
    expect(entry).toMatchObject({ status: "invited", teamId: "red" });
    expect((entry.replyBy as Date).toISOString()).toBe(new Date(Date.UTC(2026, 11, 5) - 14 * day).toISOString());
  });

  it("no deadline without inviteReplyDays; only the choices are taken", async () => {
    const t = await open({ visibility: "inviteOnly" });
    await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div });
    expect(store.doc(`tournaments/${t.id}/entries/red`)?.replyBy).toBeNull();
    expect(code(await call("POST", "/v1/tournaments", hosting({ inviteReplyDays: 10 })))).toBe("invalid_argument");
  });

  it("past its reply-by time an invite can't be accepted; the host can invite again", async () => {
    const t = await open({ visibility: "inviteOnly", inviteReplyDays: 14 });
    await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div });
    store.put(`tournaments/${t.id}/entries/red`, { ...store.doc(`tournaments/${t.id}/entries/red`)!, replyBy: new Date(now - day) });
    const late = await enter(t.id, t.div, "red", "cap");
    expect(code(late)).toBe("failed_precondition");
    expect(late.json().error.message).toMatch(/expired/);
    expect((await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div })).status).toBe(204);
    expect((await enter(t.id, t.div, "red", "cap")).status).toBe(200);
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toMatchObject({ status: "accepted", replyBy: null });
  });

  it("a late invite still gets two days to answer", async () => {
    const soon = new Date(now + 5 * day).toISOString();
    const t = await open({ visibility: "inviteOnly", inviteReplyDays: 14, startsOn: soon, format: { settings: { ...settings, startsAt: soon }, level: "club", maxTeams: 8, minRoster: null } });
    await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div });
    expect((store.doc(`tournaments/${t.id}/entries/red`)!.replyBy as Date).getTime()).toBe(now + 2 * day);
  });

  // The team's record of the entry, as the entrySchedule trigger keeps it.
  const record = (id: string, status = "invited") => store.put(`teams/red/tournamentEntries/${id}`, { name: "Spring Fling", status });

  it("a team's admins list its invites, and decline one", async () => {
    const t = await open({ visibility: "inviteOnly", inviteReplyDays: 14 });
    await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div });
    record(t.id);
    const res = await call("GET", "/v1/teams/red/tournament-invites", undefined, "cap");
    expect(res.status).toBe(200);
    expect(res.json().invites).toEqual([
      expect.objectContaining({ tournamentId: t.id, name: "Spring Fling", hostName: "Host Club", divisionId: t.div, divisionLabel: expect.any(String), expired: false }),
    ]);
    // Not for the team's players, nor other teams' admins.
    expect((await call("GET", "/v1/teams/red/tournament-invites", undefined, "cap2")).status).toBe(403);
    expect((await call("GET", "/v1/teams/red/tournament-invites", undefined, "bcap")).status).toBe(403);
    // Declining: the team withdraws.
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "withdrawn" }, "cap")).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/entries/red`)).toMatchObject({ status: "withdrawn", replyBy: null });
    // Before the trigger catches up, the entry itself has the last word.
    expect((await call("GET", "/v1/teams/red/tournament-invites", undefined, "cap")).json().invites).toEqual([]);
  });

  it("an expired invite is listed as expired", async () => {
    const t = await open({ visibility: "inviteOnly", inviteReplyDays: 14 });
    await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div });
    record(t.id);
    store.put(`tournaments/${t.id}/entries/red`, { ...store.doc(`tournaments/${t.id}/entries/red`)!, replyBy: new Date(now - day) });
    expect((await call("GET", "/v1/teams/red/tournament-invites", undefined, "cap")).json().invites[0]).toMatchObject({ expired: true });
  });
});

describe("schedule (games create: manages, validGame)", () => {
  it("publishes the generated games: managers only, at least two teams, teams from the seeds", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    const url = `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`;
    expect((await call("PUT", url, { games: plan(["red", "blue"]) }, "cap")).status).toBe(403);
    expect((await call("PUT", url, { games: plan(["red", "green"]) })).status).toBe(400);
    expect((await call("PUT", url, { games: plan(["red", "blue"]) })).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}/games/g001`)).toMatchObject({
      teamA: "red", teamB: "blue", status: "scheduled", scoreA: null, scoreB: null, report: null, ifNeeded: false,
    });
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}/games/g001`)?.startsAt).toBeInstanceOf(Date);
    expect(store.doc(`tournaments/${t.id}`)?.status).toBe("scheduled");
    const one = await accepted([["green", "gcap"]]);
    expect(code(await call("PUT", `/v1/tournaments/${one.id}/divisions/${one.div}/schedule`, { games: plan(["green", "x"]) }))).toBe("failed_precondition");
  });

  it("validGame(): stages, statuses, a label up to 60, places 1-64, ids once, in order", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    const url = `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`;
    const [g] = plan(["red", "blue"]);
    expect((await call("PUT", url, { games: [{ ...g, stage: "semis" }] })).status).toBe(400);
    expect((await call("PUT", url, { games: [{ ...g, label: "x".repeat(61) }] })).status).toBe(400);
    expect((await call("PUT", url, { games: [{ ...g, place: 65 }] })).status).toBe(400);
    expect((await call("PUT", url, { games: [{ ...g, status: "done" }] })).status).toBe(400);
    expect((await call("PUT", url, { games: [g, g] })).status).toBe(400);
    expect((await call("PUT", url, { games: [{ ...g, order: 3 }] })).status).toBe(400);
    expect((await call("PUT", url, { games: [{ ...g, sourceA: { type: "winner", game: "g099" } }] })).status).toBe(400);
  });

  it("republishing replaces the games and clears the division's results", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"], ["green", "gcap"]]);
    const url = `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`;
    await call("PUT", url, { games: plan(["red", "blue", "green"]) });
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}/games/g003`)).toBeDefined();
    store.put(`tournaments/${t.id}/divisions/${t.div}`, { ...store.doc(`tournaments/${t.id}/divisions/${t.div}`), placements: ["red"] });
    await call("PUT", url, { games: plan(["red", "blue"]) });
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}/games/g003`)).toBeUndefined();
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.placements).toEqual([]);
  });
});

describe("scores (report, confirm, advance, managers)", () => {
  async function bracket() {
    const t = await accepted([["red", "cap"], ["blue", "bcap"], ["green", "gcap"]]);
    await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games: plan(["red", "blue", "green"], "singleElim") });
    now = eventDay;
    // 3 teams: red has a bye; g001 is blue v green, g002 red v its winner.
    const g = (id: string) => store.doc(`tournaments/${t.id}/divisions/${t.div}/games/${id}`) as Record<string, unknown>;
    return { ...t, g, url: (id: string, what: string) => `/v1/tournaments/${t.id}/divisions/${t.div}/games/${id}/${what}` };
  }

  it("report(): a captain of either team, both teams known, not final, scores 0-99 and no tie", async () => {
    const b = await bracket();
    expect(b.g("g001")).toMatchObject({ teamA: "blue", teamB: "green" });
    expect((await call("POST", b.url("g001", "report"), { scoreA: 15, scoreB: 10 }, "cap")).status).toBe(403);
    expect((await call("POST", b.url("g001", "report"), { scoreA: 15, scoreB: 15 }, "bcap")).status).toBe(400);
    expect((await call("POST", b.url("g001", "report"), { scoreA: 100, scoreB: 1 }, "bcap")).status).toBe(400);
    expect(code(await call("POST", b.url("g002", "report"), { scoreA: 15, scoreB: 1 }, "cap"))).toBe("failed_precondition");
    expect((await call("POST", b.url("g001", "report"), { scoreA: 15, scoreB: 10 }, "bcap")).status).toBe(204);
    expect(b.g("g001")).toMatchObject({ status: "reported", report: { scoreA: 15, scoreB: 10, byTeam: "blue" } });
  });

  it("confirm(): only the other team's captain; the result moves the winner on", async () => {
    const b = await bracket();
    const seen = { scoreA: 15, scoreB: 10 };
    expect(code(await call("POST", b.url("g001", "confirm"), seen, "gcap"))).toBe("failed_precondition");
    await call("POST", b.url("g001", "report"), { scoreA: 15, scoreB: 10 }, "bcap");
    expect((await call("POST", b.url("g001", "confirm"), seen, "bcap")).status).toBe(403);
    expect((await call("POST", b.url("g001", "confirm"), seen, "cap")).status).toBe(403);
    // The score being confirmed is required and must be the one reported.
    expect((await call("POST", b.url("g001", "confirm"), undefined, "gcap")).status).toBe(400);
    expect(code(await call("POST", b.url("g001", "confirm"), { scoreA: 15, scoreB: 9 }, "gcap"))).toBe("failed_precondition");
    expect(code(await call("POST", b.url("g001", "confirm"), { scoreA: 14, scoreB: 10 }, "gcap"))).toBe("failed_precondition");
    expect(b.g("g001")).toMatchObject({ status: "reported" });
    expect((await call("POST", b.url("g001", "confirm"), seen, "gcap")).status).toBe(204);
    expect(b.g("g001")).toMatchObject({ status: "done", scoreA: 15, scoreB: 10, report: null });
    expect(b.g("g002")).toMatchObject({ teamA: "red", teamB: "blue" });
    expect(code(await call("POST", b.url("g001", "report"), { scoreA: 1, scoreB: 15 }, "gcap"))).toBe("failed_precondition");
  });

  it("the host sets or corrects a final score, until later games depend on it", async () => {
    const b = await bracket();
    expect((await call("PUT", b.url("g001", "score"), { scoreA: 15, scoreB: 10 }, "bcap")).status).toBe(403);
    expect((await call("PUT", b.url("g002", "score"), { scoreA: 15, scoreB: 10 })).status).toBe(412);
    expect((await call("PUT", b.url("g001", "score"), { scoreA: 15, scoreB: 10 })).status).toBe(204);
    expect(b.g("g002")?.teamB).toBe("blue");
    expect((await call("PUT", b.url("g001", "score"), { scoreA: 10, scoreB: 15 })).status).toBe(204);
    expect(b.g("g002")?.teamB).toBe("green");
    await call("PUT", b.url("g002", "score"), { scoreA: 15, scoreB: 3 });
    expect(code(await call("PUT", b.url("g001", "score"), { scoreA: 15, scoreB: 10 }))).toBe("failed_precondition");
  });

  it("the host seeds a bracket from the pools once they're done", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"], ["green", "gcap"]]);
    store.put("teams/gold", team("Gold", "ycap"));
    for (let i = 0; i < 7; i++) store.put(`teams/gold/roster/p${i}`, {});
    await enter(t.id, t.div, "gold", "ycap");
    await call("PUT", `/v1/tournaments/${t.id}/entries/gold/status`, { status: "accepted" });
    const seeds = ["red", "blue", "green", "gold"];
    const games = plan(seeds, "poolsSingleElim");
    await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games });
    now = eventDay;
    const url = `/v1/tournaments/${t.id}/divisions/${t.div}/seed-bracket`;
    expect(code(await call("POST", url))).toBe("failed_precondition");
    for (const g of games.filter((x) => x.stage === "pool")) {
      await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/games/${g.id}/score`, { scoreA: 15, scoreB: 10 });
    }
    expect((await call("POST", url, undefined, "cap")).status).toBe(403);
    expect((await call("POST", url)).status).toBe(204);
    const final = games.find((g) => g.stage === "winners") as { id: string };
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}/games/${final.id}`)?.teamA).not.toBeNull();
  });
});

describe("live running scores (setLive, clearLive)", () => {
  async function live() {
    const t = await accepted([["red", "cap"], ["blue", "bcap"], ["green", "gcap"]]);
    await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games: plan(["red", "blue", "green"], "singleElim") });
    expect((await call("PUT", `/v1/tournaments/${t.id}/status`, { status: "scheduled" })).status).toBe(204);
    now = eventDay;
    const path = (id: string) => `tournaments/${t.id}/divisions/${t.div}/games/${id}`;
    const g = (id: string) => store.doc(path(id)) as Record<string, unknown>;
    // Played today: g001 (blue v green) starts now.
    for (const id of ["g001", "g002"]) store.put(path(id), { ...g(id), startsAt: new Date(now) });
    const url = (id: string) => `/v1/tournaments/${t.id}/divisions/${t.div}/games/${id}/live`;
    return { ...t, g, path, url };
  }

  it("either team's captain or a host manager; not other captains, members or outsiders", async () => {
    const b = await live();
    for (const uid of ["cap", "fan", "stranger"]) {
      expect((await call("POST", b.url("g001"), { scoreA: 1, scoreB: 0 }, uid)).status).toBe(403);
    }
    expect(b.g("g001").live).toBeUndefined();
    expect((await call("POST", b.url("g001"), { scoreA: 0, scoreB: 0 }, "bcap")).status).toBe(204);
    expect(b.g("g001").live).toEqual({ scoreA: 0, scoreB: 0, startedAt: new Date(now), updatedAt: new Date(now), by: "bcap" });
    expect((await call("POST", b.url("g001"), { scoreA: 1, scoreB: 0 }, "gcap")).status).toBe(204);
    expect((await call("POST", b.url("g001"), { scoreA: 2, scoreB: 0 }, "mgr")).status).toBe(204);
    expect(b.g("g001").live).toMatchObject({ scoreA: 2, scoreB: 0, by: "mgr" });
  });

  it("is never the final: the game stays scheduled, nothing moves on, the final is still reported and confirmed", async () => {
    const b = await live();
    await call("POST", b.url("g001"), { scoreA: 7, scoreB: 5 }, "bcap");
    expect(b.g("g001")).toMatchObject({ status: "scheduled", scoreA: null, scoreB: null, report: null });
    expect(b.g("g002").teamB).toBeNull();
    const game = `/v1/tournaments/${b.id}/divisions/${b.div}/games/g001`;
    expect((await call("POST", `${game}/report`, { scoreA: 15, scoreB: 10 }, "bcap")).status).toBe(204);
    expect((await call("POST", `${game}/confirm`, { scoreA: 15, scoreB: 10 }, "gcap")).status).toBe(204);
    expect(b.g("g001")).toMatchObject({ status: "done", scoreA: 15, scoreB: 10 });
    expect(b.g("g002").teamB).toBe("blue");
  });

  it("scores are whole numbers 0-99 (ties fine); only the two scores", async () => {
    const b = await live();
    for (const body of [{ scoreA: -1, scoreB: 0 }, { scoreA: 100, scoreB: 0 }, { scoreA: 1.5, scoreB: 0 }, { scoreA: 1 }, { scoreA: 1, scoreB: 1, by: "x" }]) {
      expect((await call("POST", b.url("g001"), body, "bcap")).status).toBe(400);
    }
    expect((await call("POST", b.url("g001"), { scoreA: 99, scoreB: 99 }, "bcap")).status).toBe(204);
  });

  it("only scheduled games with both teams, on the day, in an event being played", async () => {
    const b = await live();
    // g002 waits on g001's winner.
    expect(code(await call("POST", b.url("g002"), { scoreA: 0, scoreB: 0 }, "cap"))).toBe("failed_precondition");
    expect((await call("POST", b.url("nope"), { scoreA: 0, scoreB: 0 }, "bcap")).status).toBe(404);
    // Too early (more than 2 hours before) and too late (a day after).
    store.put(b.path("g001"), { ...b.g("g001"), startsAt: new Date(now + 3 * 3600_000) });
    expect(code(await call("POST", b.url("g001"), { scoreA: 0, scoreB: 0 }, "bcap"))).toBe("failed_precondition");
    store.put(b.path("g001"), { ...b.g("g001"), startsAt: new Date(now - 25 * 3600_000) });
    expect(code(await call("POST", b.url("g001"), { scoreA: 0, scoreB: 0 }, "bcap"))).toBe("failed_precondition");
    store.put(b.path("g001"), { ...b.g("g001"), startsAt: new Date(now - 3600_000) });
    expect((await call("POST", b.url("g001"), { scoreA: 0, scoreB: 0 }, "bcap")).status).toBe(204);
    // Reported or final: no more running score.
    store.put(b.path("g001"), { ...b.g("g001"), status: "reported", report: { scoreA: 15, scoreB: 3, byTeam: "blue" } });
    expect(code(await call("POST", b.url("g001"), { scoreA: 1, scoreB: 0 }, "bcap"))).toBe("failed_precondition");
    store.put(b.path("g001"), { ...b.g("g001"), status: "done", scoreA: 15, scoreB: 3, report: null });
    expect(code(await call("POST", b.url("g001"), { scoreA: 1, scoreB: 0 }, "bcap"))).toBe("failed_precondition");
    // A finished event.
    store.put(b.path("g001"), { ...b.g("g001"), status: "scheduled", scoreA: null, scoreB: null });
    store.put(`tournaments/${b.id}`, { ...store.doc(`tournaments/${b.id}`), status: "finished" });
    expect(code(await call("POST", b.url("g001"), { scoreA: 1, scoreB: 0 }, "bcap"))).toBe("failed_precondition");
  });

  it("the first live game makes a scheduled event live; startedAt is kept", async () => {
    const b = await live();
    expect(store.doc(`tournaments/${b.id}`)?.status).toBe("scheduled");
    await call("POST", b.url("g001"), { scoreA: 0, scoreB: 0 }, "bcap");
    expect(store.doc(`tournaments/${b.id}`)?.status).toBe("live");
    const started = b.g("g001").live as Record<string, unknown>;
    store.put(b.path("g001"), { ...b.g("g001"), live: { ...started, startedAt: new Date(now - 600_000) } });
    await call("POST", b.url("g001"), { scoreA: 1, scoreB: 0 }, "bcap");
    expect(b.g("g001").live).toMatchObject({ scoreA: 1, startedAt: new Date(now - 600_000), updatedAt: new Date(now) });
  });

  it("DELETE takes it off, for the same people", async () => {
    const b = await live();
    await call("POST", b.url("g001"), { scoreA: 3, scoreB: 2 }, "bcap");
    expect((await call("DELETE", b.url("g001"), undefined, "cap")).status).toBe(403);
    expect((await call("DELETE", b.url("g001"), undefined, "gcap")).status).toBe(204);
    expect(b.g("g001").live).toBeUndefined();
    expect((await call("DELETE", b.url("g001"), undefined, "mgr")).status).toBe(204);
  });

  it("a draft event is hidden from captains", async () => {
    const b = await live();
    store.put(`tournaments/${b.id}`, { ...store.doc(`tournaments/${b.id}`), status: "draft" });
    expect((await call("POST", b.url("g001"), { scoreA: 0, scoreB: 0 }, "bcap")).status).toBe(404);
  });
});

describe("the host's view keeps things in step (reconcile)", () => {
  it("goes live with the first result, records places when the division is done, then final", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games: plan(["red", "blue"]) });
    now = eventDay;
    const url = `/v1/tournaments/${t.id}/divisions/${t.div}/reconcile`;
    expect((await call("POST", url, undefined, "cap")).status).toBe(403);
    expect((await call("POST", url)).json().changed).toEqual([]);
    await call("POST", `/v1/tournaments/${t.id}/divisions/${t.div}/games/g001/report`, { scoreA: 15, scoreB: 9 }, "cap");
    await call("POST", `/v1/tournaments/${t.id}/divisions/${t.div}/games/g001/confirm`, { scoreA: 15, scoreB: 9 }, "bcap");
    // Done by the server with the confirmed final: nothing left for the host's look.
    expect((await call("POST", url)).json().changed).toEqual([]);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.placements).toEqual(["red", "blue"]);
    expect(store.doc(`tournaments/${t.id}`)?.status).toBe("finished");
  });

  it("reads only what it may change: no transaction when nothing changes; a fill re-reads just its games", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"], ["green", "gcap"]]);
    await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games: plan(["red", "blue", "green"], "singleElim") });
    now = eventDay;
    const games = `tournaments/${t.id}/divisions/${t.div}/games`;
    // A game the fill doesn't touch, and another division's entry.
    store.put(`${games}/x900`, { order: 900, stage: "consolation", teamA: "red", teamB: "green", status: "scheduled" });
    store.put(`tournaments/${t.id}/entries/elsewhere`, { status: "accepted", divisionId: "other", captainIds: ["z"] });
    const reads: string[] = [];
    let txs = 0;
    const transact = store.transact.bind(store);
    store.transact = (fn) =>
      transact((tx) => {
        txs++;
        return fn({ ...tx, get: (path: string) => (reads.push(path), tx.get(path)) });
      });
    const url = `/v1/tournaments/${t.id}/divisions/${t.div}/reconcile`;
    expect((await call("POST", url)).json().changed).toEqual([]);
    expect(txs).toBe(0);
    // g001's result landed but g002 wasn't filled (blue v green, the winner meets red).
    store.put(`${games}/g001`, { ...(store.doc(`${games}/g001`) as object), status: "done", scoreA: 15, scoreB: 7 });
    expect((await call("POST", url)).json().changed).toEqual(["fills", "live"]);
    expect(store.doc(`${games}/g002`)).toMatchObject({ teamA: "red", teamB: "blue" });
    expect(txs).toBe(1);
    expect(reads.filter((r) => r.startsWith(games)).sort()).toEqual([`${games}/g001`, `${games}/g002`]);
    expect(reads).not.toContain(`tournaments/${t.id}/entries/elsewhere`);
  });

  it("drops a seed whose entry moved to another division and withdrew", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    store.put(`tournaments/${t.id}/entries/red`, { ...(store.doc(`tournaments/${t.id}/entries/red`) as object), divisionId: "elsewhere", status: "withdrawn" });
    const res = await call("POST", `/v1/tournaments/${t.id}/divisions/${t.div}/reconcile`);
    expect(res.json().changed).toEqual(["withdrawn"]);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)).toMatchObject({ seeds: ["blue"] });
  });

  it("drops withdrawn teams from unpublished seeds and copies captains from entries", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "withdrawn" }, "cap");
    // The app changing captains straight in Firestore (through the API the division follows at once).
    store.put(`tournaments/${t.id}/entries/blue`, { ...store.doc(`tournaments/${t.id}/entries/blue`)!, captainIds: ["bcap2"] });
    const res = await call("POST", `/v1/tournaments/${t.id}/divisions/${t.div}/reconcile`);
    expect(res.json().changed).toEqual(["withdrawn", "captains"]);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)).toMatchObject({ seeds: ["blue"], captains: { blue: ["bcap2"] } });
  });
});

describe("the organizer's run sheet: status moves, confirmed seeds, publishing every division", () => {
  it("status moves one step at a time by hand; scheduled only by publishing", async () => {
    const t = await host();
    const set = (status: string) => call("PUT", `/v1/tournaments/${t.id}/status`, { status });
    expect(code(await set("seeding"))).toBe("failed_precondition");
    expect((await set("registration")).status).toBe(204);
    expect((await set("seeding")).status).toBe(204);
    expect((await set("registration")).status).toBe(204);
    expect(code(await set("scheduled"))).toBe("failed_precondition");
    expect(code(await set("finished"))).toBe("failed_precondition");
    expect((await set("draft")).status).toBe(204);
  });

  it("confirming seeds stamps them; a change unconfirms them, and so does a newly accepted team", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    const url = `/v1/tournaments/${t.id}/divisions/${t.div}/seeds`;
    const division = () => store.doc(`tournaments/${t.id}/divisions/${t.div}`)!;
    expect((await call("PUT", url, { seeds: ["blue", "red"], confirm: true })).status).toBe(204);
    expect(division()).toMatchObject({ seeds: ["blue", "red"], seedsConfirmedAt: new Date(now) });
    // Saving the same order keeps the confirmation; a new order drops it.
    expect((await call("PUT", url, { seeds: ["blue", "red"] })).status).toBe(204);
    expect(division().seedsConfirmedAt).toEqual(new Date(now));
    expect((await call("PUT", url, { seeds: ["red", "blue"] })).status).toBe(204);
    expect(division().seedsConfirmedAt).toBeNull();
    await call("PUT", url, { seeds: ["red", "blue"], confirm: true });
    await enter(t.id, t.div, "green", "gcap");
    await call("PUT", `/v1/tournaments/${t.id}/entries/green/status`, { status: "accepted" });
    expect(division()).toMatchObject({ seeds: ["red", "blue", "green"], seedsConfirmedAt: null });
  });

  it("one team isn't enough to confirm", async () => {
    const t = await accepted([["red", "cap"]]);
    expect(code(await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/seeds`, { seeds: ["red"], confirm: true }))).toBe("failed_precondition");
  });

  it("publishes every division at once, only with confirmed seeds, checking them all before writing any", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"]]);
    const url = `/v1/tournaments/${t.id}/schedule`;
    const body = (games = plan(["red", "blue"])) => ({ divisions: [{ divisionId: t.div, games }] });
    expect(code(await call("PUT", url, body()))).toBe("failed_precondition");
    await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/seeds`, { seeds: ["red", "blue"], confirm: true });
    expect((await call("PUT", url, body(), "cap")).status).toBe(403);
    expect(code(await call("PUT", url, body(plan(["red", "green"]))))).toBe("invalid_argument");
    expect(Object.keys(Object.fromEntries(store.docs)).some((k) => k.includes("/games/"))).toBe(false);
    expect(code(await call("PUT", url, { divisions: [{ divisionId: t.div, games: plan(["red", "blue"]) }, { divisionId: t.div, games: plan(["red", "blue"]) }] }))).toBe("invalid_argument");
    expect((await call("PUT", url, body())).status).toBe(204);
    expect(store.doc(`tournaments/${t.id}`)?.status).toBe("scheduled");
    expect([...store.docs.keys()].filter((k) => k.startsWith(`tournaments/${t.id}/divisions/${t.div}/games/`))).toHaveLength(1);
  });
});

describe("deleting a tournament deletes its chats", () => {
  it("the conversations behind its chats go, with their messages; other conversations stay", async () => {
    const t = await accepted([["red", "cap"]]);
    store.put(`tournaments/${t.id}/chats/captains`, { conversationId: "g-cap1", kind: "captains" });
    store.put(`tournaments/${t.id}/chats/team_red`, { conversationId: "g-red1", kind: "team", teamId: "red" });
    store.put("conversations/g-cap1", { kind: "tournament", tournamentId: t.id, participants: ["mgr", "cap"] });
    store.put("conversations/g-cap1/messages/m1", { text: "hi" });
    store.put("conversations/g-red1", { kind: "tournament", tournamentId: t.id, participants: ["mgr", "cap"] });
    store.put("conversations/g-red1/typing/cap", { at: new Date(now) });
    // A pointer at someone else's conversation doesn't delete it.
    store.put(`tournaments/${t.id}/chats/team_blue`, { conversationId: "g-other", kind: "team", teamId: "blue" });
    store.put("conversations/g-other", { kind: "group", participants: ["x"] });
    expect((await call("DELETE", `/v1/tournaments/${t.id}`, undefined, "cap")).status).toBe(403);
    expect(store.doc("conversations/g-cap1")).toBeDefined();
    expect((await call("DELETE", `/v1/tournaments/${t.id}`)).status).toBe(204);
    // The chat pointers stay for the tournamentDeleted function (it also deletes attachments).
    for (const gone of ["conversations/g-cap1", "conversations/g-cap1/messages/m1", "conversations/g-red1", "conversations/g-red1/typing/cap", `tournaments/${t.id}`]) {
      expect(store.doc(gone)).toBeUndefined();
    }
    expect(store.doc("conversations/g-other")).toBeDefined();
  });
});

describe("the tournament director and the entry deadline", () => {
  it("a director by name with optional contact details, or a member by uid", async () => {
    const director = { uid: null, name: "Dana Director", email: "dana@example.com", phone: "+1 (555) 010-0000" };
    const { id } = await host({ director });
    expect(store.doc(`tournaments/${id}`)?.director).toEqual(director);
    expect(code(await call("POST", "/v1/tournaments", hosting({ director: { name: "" } })))).toBe("invalid_argument");
    expect(code(await call("POST", "/v1/tournaments", hosting({ director: { name: "D", email: "nope" } })))).toBe("invalid_argument");
    expect(code(await call("POST", "/v1/tournaments", hosting({ director: { name: "D", phone: "call me" } })))).toBe("invalid_argument");
    expect(code(await call("POST", "/v1/tournaments", hosting({ director: { uid: "ghost", name: "Ghost" } })))).toBe("invalid_argument");
    store.put("users/dana", { name: "Dana" });
    expect((await call("POST", "/v1/tournaments", hosting({ director: { uid: "dana", name: "Dana" } }))).status).toBe(201);
  });

  it("the deadline is before the start, and the fees are due then", async () => {
    const fee = { amountCents: 25000, currency: "USD", instructions: "", dueAt: null, payerCoversFees: false };
    const deadline = iso(2026, 11, 1);
    const { id } = await host({ bidFee: fee, entryDeadline: deadline });
    const t = store.doc(`tournaments/${id}`)!;
    expect((t.entryDeadline as Date).toISOString()).toBe(deadline);
    expect(((t.bidFee as { dueAt: Date }).dueAt).toISOString()).toBe(deadline);
    expect(code(await call("POST", "/v1/tournaments", hosting({ entryDeadline: iso(2026, 11, 6) })))).toBe("invalid_argument");
  });
});

describe("finishing without the host on the page", () => {
  it("the last confirmed final records places and makes the event final; an earlier one only makes it live", async () => {
    const t = await accepted([["red", "cap"], ["blue", "bcap"], ["green", "gcap"]]);
    await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games: plan(["red", "blue", "green"]) });
    now = eventDay;
    const games = [...store.docs.keys()].filter((k) => k.startsWith(`tournaments/${t.id}/divisions/${t.div}/games/`)).sort();
    const play = async (path: string, i: number) => {
      const g = store.doc(path)!;
      const gameId = path.split("/").pop();
      const captain = (team: unknown) => ({ red: "cap", blue: "bcap", green: "gcap" })[String(team)]!;
      const score = { scoreA: 15, scoreB: 10 - i };
      await call("POST", `/v1/tournaments/${t.id}/divisions/${t.div}/games/${gameId}/report`, score, captain(g.teamA));
      expect((await call("POST", `/v1/tournaments/${t.id}/divisions/${t.div}/games/${gameId}/confirm`, score, captain(g.teamB))).status).toBe(204);
    };
    await play(games[0], 0);
    expect(store.doc(`tournaments/${t.id}`)?.status).toBe("live");
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.placements).toEqual([]);
    for (const [i, g] of games.slice(1).entries()) await play(g, i + 1);
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.placements).toHaveLength(3);
    expect(store.doc(`tournaments/${t.id}`)?.status).toBe("finished");
  });
});

describe("the team page's Finish entry (toFinish)", () => {
  it("lists entries missing a roster or fee before the event, for the team's admins; complete ones drop off", async () => {
    const fee = { amountCents: 25000, currency: "USD", instructions: "", dueAt: null, payerCoversFees: false };
    const t = await open({ bidFee: fee, format: { settings, level: "club", maxTeams: 8, minRoster: 3 } });
    await enter(t.id, t.div, "red", "cap");
    store.put(`teams/red/tournamentEntries/${t.id}`, { name: "Spring Fling", status: "applied" });
    const list = async () => (await call("GET", "/v1/teams/red/tournament-invites", undefined, "cap")).json().toFinish;
    expect(await list()).toEqual([expect.objectContaining({ tournamentId: t.id, status: "applied", rosterSet: false, paid: false, overdue: false })]);
    await call("PUT", `/v1/tournaments/${t.id}/entries/red/roster`, { playerIds: ["p0", "p1", "p2"] }, "cap");
    expect(await list()).toEqual([expect.objectContaining({ rosterSet: true, paid: false })]);
    store.put(`tournaments/${t.id}/payments/red`, { paid: true });
    expect(await list()).toEqual([]);
  });
});

// A team enters a division of its own division and level (entryFitProblem),
// whoever writes the entry: its own admins, the host's invite, the host's own
// team at create. An entry made before the check stays as it is.
describe("entry fit: a team's division and level match the division it enters", () => {
  const season = { weeks: 8, playoffWeeks: 0, playoffTeams: 0, gamesPerNight: 1, skipDates: [] };
  const entryDoc = (teamId: string, divisionId: string, status: string, extra: Record<string, unknown> = {}) => ({
    teamId,
    teamName: teamId,
    divisionId,
    status,
    captainIds: status === "invited" ? [] : ["cap"],
    ...extra,
  });
  const entryOf = (id: string, teamId = "red") => store.doc(`tournaments/${id}/entries/${teamId}`);
  const mismatched = () => store.put("teams/red", { ...store.doc("teams/red"), division: "open" });

  it("a team of another division can't apply; nothing is written", async () => {
    const t = await open();
    mismatched();
    const res = await enter(t.id, t.div, "red", "cap");
    expect(res.status).toBe(412);
    expect(code(res)).toBe("failed_precondition");
    expect(res.json().error.message).toMatch(/Club Mixed is for .*teams; Red plays /);
    expect(entryOf(t.id)).toBeUndefined();
  });

  it("a team of another level can't apply", async () => {
    const t = await open();
    store.put("teams/red", { ...store.doc("teams/red"), level: "college" });
    const res = await enter(t.id, t.div, "red", "cap");
    expect(res.status).toBe(412);
    expect(res.json().error.message).toMatch(/is for .*teams; Red is /);
    expect(entryOf(t.id)).toBeUndefined();
  });

  it("an exact match applies, and a team with no stored division or level reads as mixed and club", async () => {
    const t = await open();
    expect((await enter(t.id, t.div, "red", "cap")).status).toBe(200);
    const { division: _d, level: _l, ...bare } = store.doc("teams/blue")!;
    store.put("teams/blue", bare);
    expect((await enter(t.id, t.div, "blue", "bcap")).status).toBe(200);
    store.put("teams/green", { ...store.doc("teams/green"), division: "", level: "" });
    expect((await enter(t.id, t.div, "green", "gcap")).status).toBe(200);
  });

  it("the right division of several: the team applies where it fits only", async () => {
    const t = await open({ divisions: ["mixed", "open"] });
    const divs = store.doc(`tournaments/${t.id}`)?.divisions as Array<{ id: string; division: string }>;
    const open_ = divs.find((d) => d.division === "open")!.id;
    const mixed = divs.find((d) => d.division === "mixed")!.id;
    mismatched();
    expect(code(await enter(t.id, mixed, "red", "cap"))).toBe("failed_precondition");
    expect((await enter(t.id, open_, "red", "cap")).status).toBe(200);
  });

  it("a League-level division of a league takes any level of its division, and a tournament's doesn't", async () => {
    const lg = await open({ kind: "league", season, format: { settings, level: "league", maxTeams: 8, minRoster: null } });
    store.put("teams/red", { ...store.doc("teams/red"), level: "college" });
    expect((await enter(lg.id, lg.div, "red", "cap")).status).toBe(200);
    // Only the level is lifted: the division still has to match.
    store.put("teams/blue", { ...store.doc("teams/blue"), division: "open" });
    expect(code(await enter(lg.id, lg.div, "blue", "bcap"))).toBe("failed_precondition");
    const t = await open({ format: { settings, level: "league", maxTeams: 8, minRoster: null } });
    expect(code(await enter(t.id, t.div, "green", "gcap"))).toBe("failed_precondition");
  });

  it("the host can't invite a team that doesn't fit; one that fits is invited", async () => {
    const t = await open({ visibility: "inviteOnly" });
    mismatched();
    const res = await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div });
    expect(res.status).toBe(412);
    expect(code(res)).toBe("failed_precondition");
    expect(res.json().error.message).toMatch(/Club Mixed is for .*teams; Red plays /);
    expect(entryOf(t.id)).toBeUndefined();
    store.put("teams/red", { ...store.doc("teams/red"), division: "mixed", level: "college" });
    expect((await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div })).status).toBe(412);
    expect((await call("POST", `/v1/tournaments/${t.id}/entries/blue/invite`, { divisionId: t.div })).status).toBe(204);
  });

  it("a withdrawn team isn't invited again when it no longer fits", async () => {
    const t = await open({ visibility: "inviteOnly" });
    store.put(`tournaments/${t.id}/entries/red`, entryDoc("red", t.div, "withdrawn"));
    mismatched();
    expect(code(await call("POST", `/v1/tournaments/${t.id}/entries/red/invite`, { divisionId: t.div }))).toBe("failed_precondition");
    expect(entryOf(t.id)?.status).toBe("withdrawn");
  });

  it("an old invite can't be taken up by a team that doesn't fit; the invite stays", async () => {
    const t = await open({ visibility: "inviteOnly" });
    store.put(`tournaments/${t.id}/entries/red`, entryDoc("red", t.div, "invited"));
    mismatched();
    const res = await enter(t.id, t.div, "red", "cap");
    expect(res.status).toBe(412);
    expect(entryOf(t.id)?.status).toBe("invited");
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.seeds).toEqual([]);
  });

  it("applying again after a withdrawal is checked", async () => {
    const t = await open();
    expect((await enter(t.id, t.div, "red", "cap")).status).toBe(200);
    expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: "withdrawn" }, "cap")).status).toBe(204);
    mismatched();
    expect(code(await enter(t.id, t.div, "red", "cap"))).toBe("failed_precondition");
    expect(entryOf(t.id)?.status).toBe("withdrawn");
    store.put("teams/red", { ...store.doc("teams/red"), division: "mixed" });
    expect((await enter(t.id, t.div, "red", "cap")).status).toBe(200);
  });

  describe("an entry made before the check stays as it is (no migration)", () => {
    it("it can still change its captains, in any entered status", async () => {
      const t = await open();
      mismatched();
      for (const status of ["applied", "accepted", "waitlisted"]) {
        store.put(`tournaments/${t.id}/entries/red`, entryDoc("red", t.div, status));
        const res = await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: t.div, captainIds: ["cap2"] }, "cap");
        expect(res.status).toBe(200);
        expect(entryOf(t.id)).toMatchObject({ status, captainIds: ["cap2"] });
      }
    });

    it("the host can accept it, waitlist it and decline it; the team can withdraw", async () => {
      const t = await open();
      mismatched();
      store.put(`tournaments/${t.id}/entries/red`, entryDoc("red", t.div, "applied"));
      const status = (s: string, uid = "mgr") => call("PUT", `/v1/tournaments/${t.id}/entries/red/status`, { status: s }, uid);
      expect((await status("accepted")).status).toBe(204);
      expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.seeds).toEqual(["red"]);
      expect((await status("waitlisted")).status).toBe(204);
      expect((await status("declined")).status).toBe(204);
      expect((await status("accepted")).status).toBe(204);
      expect((await status("withdrawn", "cap")).status).toBe(204);
      expect(entryOf(t.id)?.status).toBe("withdrawn");
    });

    it("it can still set its roster", async () => {
      const t = await open();
      mismatched();
      store.put(`tournaments/${t.id}/entries/red`, entryDoc("red", t.div, "accepted"));
      const playerIds = ["p0", "p1", "p2", "p3", "p4", "p5", "p6"];
      expect((await call("PUT", `/v1/tournaments/${t.id}/entries/red/roster`, { playerIds }, "cap")).status).toBe(204);
    });

    it("it still can't change division", async () => {
      const t = await open({ divisions: ["mixed", "open"] });
      const divs = store.doc(`tournaments/${t.id}`)?.divisions as Array<{ id: string; division: string }>;
      const open_ = divs.find((d) => d.division === "open")!.id;
      const mixed = divs.find((d) => d.division === "mixed")!.id;
      mismatched();
      store.put(`tournaments/${t.id}/entries/red`, entryDoc("red", mixed, "accepted"));
      expect(code(await call("PUT", `/v1/tournaments/${t.id}/entries/red`, { divisionId: open_, captainIds: ["cap"] }, "cap"))).toBe("failed_precondition");
    });
  });

  describe("the host's own team at create (enterHost)", () => {
    const hostBody = (o: Record<string, unknown> = {}) => hosting({ hostId: "red", enterHost: true, ...o });
    const asHost = (body: object) => call("POST", "/v1/tournaments", body, "cap2");
    beforeEach(() => store.put("teams/red", { ...store.doc("teams/red"), memberPerms: { cap2: ["manageEvents"] } }));

    it("a fitting division is entered and seeded: hostEntered is true", async () => {
      const res = await asHost(hostBody());
      expect(res.status).toBe(201);
      expect(res.json().hostEntered).toBe(true);
      const id = res.json().id as string;
      const div = (store.doc(`tournaments/${id}`)?.divisions as Array<{ id: string }>)[0].id;
      expect(entryOf(id)).toMatchObject({ divisionId: div, status: "accepted", captainIds: ["cap2"] });
      expect(store.doc(`tournaments/${id}/divisions/${div}`)).toMatchObject({ seeds: ["red"], captains: { red: ["cap2"] } });
    });

    it("picks the opened division that fits, not the first one", async () => {
      store.put("teams/red", { ...store.doc("teams/red"), division: "open" });
      const res = await asHost(hostBody({ divisions: ["mixed", "open"] }));
      const id = res.json().id as string;
      const divs = store.doc(`tournaments/${id}`)?.divisions as Array<{ id: string; division: string }>;
      expect(res.json().hostEntered).toBe(true);
      expect(entryOf(id)?.divisionId).toBe(divs.find((d) => d.division === "open")!.id);
    });

    it("no fitting division (division): the event is made, the host isn't entered or seeded", async () => {
      store.put("teams/red", { ...store.doc("teams/red"), division: "women" });
      const res = await asHost(hostBody({ divisions: ["mixed", "open"] }));
      expect(res.status).toBe(201);
      expect(res.json().hostEntered).toBe(false);
      const id = res.json().id as string;
      expect(entryOf(id)).toBeUndefined();
      const divs = store.doc(`tournaments/${id}`)?.divisions as Array<{ id: string }>;
      for (const d of divs) expect(store.doc(`tournaments/${id}/divisions/${d.id}`)).toMatchObject({ seeds: [], captains: {} });
    });

    it("no fitting division (level): the same, with the first division no longer a fallback", async () => {
      store.put("teams/red", { ...store.doc("teams/red"), level: "college" });
      const res = await asHost(hostBody());
      expect(res.status).toBe(201);
      expect(res.json().hostEntered).toBe(false);
      expect(entryOf(res.json().id as string)).toBeUndefined();
    });

    it("a league the host doesn't fit is made without it (it used to refuse)", async () => {
      store.put("teams/red", { ...store.doc("teams/red"), division: "open" });
      const res = await asHost(hostBody({ kind: "league", season }));
      expect(res.status).toBe(201);
      expect(res.json().hostEntered).toBe(false);
      expect(entryOf(res.json().id as string)).toBeUndefined();
    });

    it("a league division at the League level takes the host at any level", async () => {
      store.put("teams/red", { ...store.doc("teams/red"), level: "college" });
      const res = await asHost(hostBody({ kind: "league", season, format: { settings, level: "league", maxTeams: 8, minRoster: null } }));
      expect(res.status).toBe(201);
      expect(res.json().hostEntered).toBe(true);
      expect(entryOf(res.json().id as string)?.status).toBe("accepted");
    });

    it("hostEntered is false when the host wasn't to be entered", async () => {
      expect((await asHost(hosting({ hostId: "red" }))).json().hostEntered).toBe(false);
      expect((await asHost(hostBody({ entryType: "players" }))).json().hostEntered).toBe(false);
      expect((await call("POST", "/v1/tournaments", hosting({ enterHost: true }))).json().hostEntered).toBe(false);
    });
  });
});

describe("a division's level can't change under the teams in it (M1), and only teams are accepted (M2)", () => {
  const saveWith = (id: string, level: string) =>
    call("PATCH", `/v1/tournaments/${id}`, details({ format: { settings, level, maxTeams: 8, minRoster: null } }));
  const entryDoc = (teamId: string, divisionId: string, status: string) => ({ teamId, teamName: teamId, divisionId, status, captainIds: ["cap"] });
  const levelOf = (id: string, div: string) => store.doc(`tournaments/${id}/divisions/${div}`)?.level;

  it("an accepted team in the division: a different level is 412 and nothing is written", async () => {
    const t = await accepted([["red", "cap"]]);
    const before = JSON.stringify(store.doc(`tournaments/${t.id}`));
    const res = await saveWith(t.id, "college");
    expect(res.status).toBe(412);
    expect(code(res)).toBe("failed_precondition");
    expect(res.json().error.message).toMatch(/Teams have entered .*; its level can't change\./);
    expect(levelOf(t.id, t.div)).toBe("club");
    expect(JSON.stringify(store.doc(`tournaments/${t.id}`))).toBe(before);
  });

  it("an applied team in the division: the same", async () => {
    const t = await open();
    expect((await enter(t.id, t.div, "red", "cap")).status).toBe(200);
    expect((await saveWith(t.id, "college")).status).toBe(412);
    expect(levelOf(t.id, t.div)).toBe("club");
  });

  it("the same level still saves, with teams in the division", async () => {
    const t = await accepted([["red", "cap"]]);
    expect((await saveWith(t.id, "club")).status).toBe(204);
    expect(levelOf(t.id, t.div)).toBe("club");
  });

  it("only withdrawn or declined entries, or none: the level can change", async () => {
    const t = await open();
    store.put(`tournaments/${t.id}/entries/red`, entryDoc("red", t.div, "withdrawn"));
    store.put(`tournaments/${t.id}/entries/blue`, entryDoc("blue", t.div, "declined"));
    expect((await saveWith(t.id, "college")).status).toBe(204);
    expect(levelOf(t.id, t.div)).toBe("college");
    const u = await open();
    expect((await saveWith(u.id, "college")).status).toBe(204);
    expect(levelOf(u.id, u.div)).toBe("college");
  });

  it("a team's entry in another division doesn't lock this one", async () => {
    const t = await open({ divisions: ["mixed", "open"] });
    const divs = store.doc(`tournaments/${t.id}`)?.divisions as Array<{ id: string; division: string }>;
    const open_ = divs.find((d) => d.division === "open")!.id;
    store.put(`tournaments/${t.id}/entries/red`, entryDoc("red", open_, "accepted"));
    const res = await call("PATCH", `/v1/tournaments/${t.id}`, details({ divisions: ["mixed", "open"], format: { settings, level: "college", maxTeams: 8, minRoster: null } }));
    expect(res.status).toBe(412);
    expect(levelOf(t.id, open_)).toBe("club");
  });

  it("the event's kind can't be changed through the API", async () => {
    const t = await open();
    const res = await call("PATCH", `/v1/tournaments/${t.id}`, { ...details(), kind: "league" });
    expect(res.status).toBe(400);
    expect(store.doc(`tournaments/${t.id}`)?.kind).toBe("tournament");
  });

  it("the host can't accept or waitlist a group's entry; declining it still works", async () => {
    const t = await open();
    store.put(`tournaments/${t.id}/entries/host`, { ...entryDoc("host", t.div, "applied"), captainIds: [] });
    for (const s of ["accepted", "waitlisted"]) {
      const res = await call("PUT", `/v1/tournaments/${t.id}/entries/host/status`, { status: s });
      expect(res.status).toBe(400);
    }
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.seeds).toEqual([]);
    const dec = await call("PUT", `/v1/tournaments/${t.id}/entries/host/status`, { status: "declined" });
    expect(dec.status).toBe(204);
  });
});

describe("a league players sign up for plays at the League or Youth level (M3)", () => {
  const season = { weeks: 8, playoffWeeks: 0, playoffTeams: 0, gamesPerNight: 1, skipDates: [] };
  const fmt = (level: string) => ({ settings, level, maxTeams: 8, minRoster: null });
  const create = (o: Record<string, unknown>) => call("POST", "/v1/tournaments", hosting(o));
  const signupLeague = (level: string, o: Record<string, unknown> = {}) => ({ kind: "league", season, entryType: "players", format: fmt(level), ...o });
  const save = (id: string, level: string, o: Record<string, unknown> = {}) =>
    call("PATCH", `/v1/tournaments/${id}`, details({ season, format: fmt(level), ...o }));

  it("create: a club-level signup league is 400, nothing is written", async () => {
    const res = await create(signupLeague("club"));
    expect(res.status).toBe(400);
    expect(code(res)).toBe("invalid_argument");
    expect(res.json().error.message).toBe("A league players sign up for plays at the League or Youth level.");
    expect(await store.list("tournaments", 10)).toHaveLength(0);
  });

  it("create: college and pickup-style levels are refused too; league and youth are fine", async () => {
    expect((await create(signupLeague("college"))).status).toBe(400);
    expect((await create(signupLeague("league"))).status).toBe(201);
    expect((await create(signupLeague("youth"))).status).toBe(201);
  });

  it("create: a team-entry league and a signup tournament can be club; teamEntry signup leagues follow the rule", async () => {
    expect((await create({ kind: "league", season, format: fmt("club") })).status).toBe(201);
    expect((await create({ entryType: "players", format: fmt("club") })).status).toBe(201);
    expect((await create(signupLeague("club", { teamEntry: true, teamFee: null }))).status).toBe(400);
    expect((await create(signupLeague("league", { teamEntry: true }))).status).toBe(201);
  });

  it("save: changing a signup league's level to club is 400 and nothing changes", async () => {
    const id = (await create(signupLeague("league"))).json().id as string;
    const div = (store.doc(`tournaments/${id}`)?.divisions as Array<{ id: string }>)[0].id;
    const res = await save(id, "club", { entryType: "players" });
    expect(res.status).toBe(400);
    expect(store.doc(`tournaments/${id}/divisions/${div}`)?.level).toBe("league");
    expect((await save(id, "youth")).status).toBe(204);
    expect(store.doc(`tournaments/${id}/divisions/${div}`)?.level).toBe("youth");
  });

  it("save: a legacy club-level signup league saves unchanged, but can't take a new division or a changed level", async () => {
    const id = (await create(signupLeague("league"))).json().id as string;
    const div = (store.doc(`tournaments/${id}`)?.divisions as Array<{ id: string }>)[0].id;
    store.put(`tournaments/${id}/divisions/${div}`, { ...store.doc(`tournaments/${id}/divisions/${div}`), level: "club" });
    expect((await save(id, "club", { name: "Renamed" })).status).toBe(204);
    expect(store.doc(`tournaments/${id}/divisions/${div}`)?.level).toBe("club");
    expect((await save(id, "club", { divisions: ["mixed", "open"] })).status).toBe(400);
    expect((await save(id, "college")).status).toBe(400);
    expect((await save(id, "league")).status).toBe(204);
  });

  it("save: a team-entry league or a tournament may still change to club", async () => {
    const lg = (await create({ kind: "league", season, format: fmt("league") })).json().id as string;
    expect((await save(lg, "club")).status).toBe(204);
  });
});

// The live gate (tournament-dashboard B1): firstGameAt is kept by the server;
// nothing goes live and no score is taken before its time.
describe("the live gate: firstGameAt and scoring before the game", () => {
  const startOfPlay = Date.UTC(2026, 11, 5, 9);
  const startsOn = Date.UTC(2026, 11, 5);
  const at = (ms: number) => new Date(ms).toISOString();
  async function published(timed = true, seeds: Array<[string, string]> = [["red", "cap"], ["blue", "bcap"], ["green", "gcap"]]) {
    const t = await accepted(seeds);
    const games = plan(seeds.map(([s]) => s), "singleElim").map((g) => (timed ? g : { ...g, startsAt: null }));
    expect((await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games })).status).toBe(204);
    const url = (g: string, what: string) => `/v1/tournaments/${t.id}/divisions/${t.div}/games/${g}/${what}`;
    return { ...t, games, url, doc: () => store.doc(`tournaments/${t.id}`) as Record<string, unknown> };
  }

  describe("firstGameAt is maintained", () => {
    it("publishing sets it to the earliest game; republishing and a new start date move it", async () => {
      const t = await published();
      expect(t.doc().firstGameAt).toEqual(new Date(startOfPlay));
      const later = t.games.map((g) => ({ ...g, startsAt: g.startsAt ? at(Date.parse(g.startsAt) + 2 * 3600_000) : null }));
      expect((await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games: later })).status).toBe(204);
      expect(t.doc().firstGameAt).toEqual(new Date(startOfPlay + 2 * 3600_000));
      // No game timed: the event's first day.
      const untimed = t.games.map((g) => ({ ...g, startsAt: null }));
      await call("PUT", `/v1/tournaments/${t.id}/divisions/${t.div}/schedule`, { games: untimed });
      expect(t.doc().firstGameAt).toEqual(new Date(startsOn));
      // A new start date moves the fallback.
      expect((await call("PATCH", `/v1/tournaments/${t.id}`, details({ startsOn: iso(2026, 11, 6) }))).status).toBe(204);
      expect(t.doc().firstGameAt).toEqual(new Date(Date.UTC(2026, 11, 6)));
    });

    it("is the earliest across divisions; removing a division moves it; no games left: null", async () => {
      const t = await host({ divisions: ["mixed", "women"] });
      const divs = store.doc(`tournaments/${t.id}`)?.divisions as Array<{ id: string; division: string }>;
      const put = (div: string, h: number) => store.put(`tournaments/${t.id}/divisions/${div}/games/x${h}`, { order: 0, startsAt: new Date(Date.UTC(2026, 11, 5, h)), status: "scheduled" });
      put(divs[0].id, 14);
      put(divs[1].id, 8);
      // Removing the empty-of-teams women's division runs the sync.
      expect((await call("DELETE", `/v1/tournaments/${t.id}/divisions/${divs[1].id}`)).status).toBe(204);
      expect((store.doc(`tournaments/${t.id}`) as Record<string, unknown>).firstGameAt).toEqual(new Date(Date.UTC(2026, 11, 5, 14)));
      expect((await call("DELETE", `/v1/tournaments/${t.id}/divisions/${divs[0].id}`)).status).toBe(204);
      expect((store.doc(`tournaments/${t.id}`) as Record<string, unknown>).firstGameAt).toBeNull();
    });

    it("closing a division in a save moves it", async () => {
      const t = await host({ divisions: ["mixed", "women"] });
      const divs = store.doc(`tournaments/${t.id}`)?.divisions as Array<{ id: string; division: string }>;
      const women = divs.find((d) => d.division === "women")!.id;
      store.put(`tournaments/${t.id}/divisions/${women}/games/x1`, { order: 0, startsAt: new Date(Date.UTC(2026, 11, 5, 8)), status: "scheduled" });
      store.put(`tournaments/${t.id}`, { ...store.doc(`tournaments/${t.id}`), firstGameAt: new Date(Date.UTC(2026, 11, 5, 8)) });
      expect((await call("PATCH", `/v1/tournaments/${t.id}`, details({ divisions: ["mixed"] }))).status).toBe(204);
      expect((store.doc(`tournaments/${t.id}`) as Record<string, unknown>).firstGameAt).toBeNull();
    });

    it("clients can't set it through a save", async () => {
      const t = await host();
      expect((await call("PATCH", `/v1/tournaments/${t.id}`, { ...details(), firstGameAt: iso(2026, 0, 1) })).status).toBe(400);
    });
  });

  describe("the event goes live at its first game", () => {
    it("PUT status live: refused before, allowed at the first game; managers only (403 before 412)", async () => {
      const t = await published();
      const put = (uid = "mgr") => call("PUT", `/v1/tournaments/${t.id}/status`, { status: "live" }, uid);
      now = startOfPlay - 1;
      expect((await put("fan")).status).toBe(403);
      const early = await put();
      expect(early.status).toBe(412);
      expect(early.json().error.message).toBe("The event goes live at its first game.");
      expect(t.doc().status).toBe("scheduled");
      now = startOfPlay;
      expect((await put()).status).toBe(204);
      expect(t.doc().status).toBe("live");
    });

    it("an older event without firstGameAt falls back on its start date", async () => {
      const t = await published(false);
      const { firstGameAt: _gone, ...legacy } = t.doc();
      store.put(`tournaments/${t.id}`, legacy);
      now = startsOn - 1;
      expect((await call("PUT", `/v1/tournaments/${t.id}/status`, { status: "live" })).status).toBe(412);
      now = startsOn;
      expect((await call("PUT", `/v1/tournaments/${t.id}/status`, { status: "live" })).status).toBe(204);
    });

    it("a result recorded before the first game doesn't flip the event live (settle, reconcile)", async () => {
      const t = await published();
      const g = `tournaments/${t.id}/divisions/${t.div}/games/g001`;
      store.put(g, { ...(store.doc(g) as object), status: "done", scoreA: 15, scoreB: 10 });
      now = startOfPlay - 1;
      const res = await call("POST", `/v1/tournaments/${t.id}/divisions/${t.div}/reconcile`);
      expect(res.json().changed).not.toContain("live");
      expect(t.doc().status).toBe("scheduled");
      now = startOfPlay;
      expect((await call("POST", `/v1/tournaments/${t.id}/divisions/${t.div}/reconcile`)).json().changed).toContain("live");
      expect(t.doc().status).toBe("live");
    });
  });

  it("reconcile doesn't finish the event (or release payouts) before its first game, even with every game done", async () => {
    const t = await published(true, [["red", "cap"], ["blue", "bcap"]]);
    const gamesPath = `tournaments/${t.id}/divisions/${t.div}/games`;
    for (const { id } of t.games) store.put(`${gamesPath}/${id}`, { ...(store.doc(`${gamesPath}/${id}`) as object), status: "done", scoreA: 15, scoreB: 10 });
    const url = `/v1/tournaments/${t.id}/divisions/${t.div}/reconcile`;
    now = startOfPlay - 1;
    const early = (await call("POST", url)).json().changed as string[];
    expect(early).not.toContain("finished");
    expect(early).not.toContain("live");
    expect(t.doc().status).toBe("scheduled");
    expect(t.doc().finishedAt).toBeUndefined();
    expect(store.doc(`tournaments/${t.id}/divisions/${t.div}`)?.placements ?? []).toEqual([]);
    now = startOfPlay;
    // Once play has begun it catches up, in as many looks as it takes.
    const later = [...((await call("POST", url)).json().changed as string[]), ...((await call("POST", url)).json().changed as string[])];
    expect(later).toContain("finished");
    expect(t.doc().status).toBe("finished");
  });

  describe("scores wait for the game", () => {
    const refused = (r: Res) => {
      expect(r.status).toBe(412);
      expect(r.json().error.message).toBe("This game hasn't started yet.");
    };

    it("report, confirm, host-set score and running score: refused before the start, allowed at it", async () => {
      const t = await published();
      const score = { scoreA: 15, scoreB: 10 };
      const path = `tournaments/${t.id}/divisions/${t.div}/games/g001`;
      now = startOfPlay - 1;
      refused(await call("POST", t.url("g001", "report"), score, "bcap"));
      refused(await call("PUT", t.url("g001", "score"), score));
      refused(await call("POST", t.url("g001", "live"), { scoreA: 0, scoreB: 0 }, "bcap"));
      refused(await call("POST", t.url("g001", "live"), { scoreA: 0, scoreB: 0 }, "mgr"));
      expect(store.doc(path)).toMatchObject({ status: "scheduled", report: null });
      expect(t.doc().status).toBe("scheduled");
      // A reported score waiting (older data): confirming it before the start is refused too.
      store.put(path, { ...(store.doc(path) as object), status: "reported", report: { ...score, byTeam: "blue" } });
      refused(await call("POST", t.url("g001", "confirm"), score, "gcap"));
      store.put(path, { ...(store.doc(path) as object), status: "scheduled", report: null });
      now = startOfPlay;
      expect((await call("POST", t.url("g001", "live"), { scoreA: 0, scoreB: 0 }, "bcap")).status).toBe(204);
      expect(t.doc().status).toBe("live");
    });

    it("report, confirm and the host's score are accepted from the start", async () => {
      const t = await published();
      const score = { scoreA: 15, scoreB: 10 };
      now = startOfPlay;
      expect((await call("POST", t.url("g001", "report"), score, "bcap")).status).toBe(204);
      expect((await call("POST", t.url("g001", "confirm"), score, "gcap")).status).toBe(204);
      now = startOfPlay + 3600_000;
      expect((await call("PUT", t.url("g001", "score"), { scoreA: 15, scoreB: 11 })).status).toBe(204);
    });

    it("authorization comes first: an outsider gets 403, not 412, before the game starts", async () => {
      const t = await published();
      const score = { scoreA: 15, scoreB: 10 };
      const path = `tournaments/${t.id}/divisions/${t.div}/games/g001`;
      now = startOfPlay - 3600_000;
      expect((await call("POST", t.url("g001", "report"), score, "cap")).status).toBe(403);
      expect((await call("POST", t.url("g001", "report"), score, "stranger")).status).toBe(403);
      expect((await call("PUT", t.url("g001", "score"), score, "bcap")).status).toBe(403);
      expect((await call("POST", t.url("g001", "live"), { scoreA: 0, scoreB: 0 }, "cap")).status).toBe(403);
      store.put(path, { ...(store.doc(path) as object), status: "reported", report: { ...score, byTeam: "blue" } });
      expect((await call("POST", t.url("g001", "confirm"), score, "bcap")).status).toBe(403);
    });

    it("a game keeps its own time: a later game isn't open because the first has started", async () => {
      const t = await published();
      const path = `tournaments/${t.id}/divisions/${t.div}/games/g001`;
      store.put(path, { ...(store.doc(path) as object), startsAt: new Date(startOfPlay + 5 * 3600_000) });
      now = startOfPlay + 3600_000;
      refused(await call("POST", t.url("g001", "live"), { scoreA: 0, scoreB: 0 }, "bcap"));
      refused(await call("PUT", t.url("g001", "score"), { scoreA: 15, scoreB: 1 }));
      now = startOfPlay + 5 * 3600_000;
      expect((await call("POST", t.url("g001", "live"), { scoreA: 0, scoreB: 0 }, "bcap")).status).toBe(204);
    });

    it("untimed games open with the event: the first game's time, else its start date", async () => {
      const t = await published(false);
      const score = { scoreA: 15, scoreB: 10 };
      now = startsOn - 1;
      refused(await call("PUT", t.url("g001", "score"), score));
      refused(await call("POST", t.url("g001", "live"), { scoreA: 0, scoreB: 0 }, "bcap"));
      now = startsOn;
      expect((await call("POST", t.url("g001", "live"), { scoreA: 0, scoreB: 0 }, "bcap")).status).toBe(204);
      expect((await call("PUT", t.url("g001", "score"), score)).status).toBe(204);
    });

    it("the running score still ends a day after the game", async () => {
      const t = await published();
      now = startOfPlay + 25 * 3600_000;
      const r = await call("POST", t.url("g001", "live"), { scoreA: 0, scoreB: 0 }, "bcap");
      expect(r.status).toBe(412);
      expect(r.json().error.message).toBe("Live scores are kept on the day the game is played.");
    });
  });
});
