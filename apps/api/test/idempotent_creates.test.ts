// Duplicate prevention on the create routes (owner rule: no duplicates from a
// double tap, a retry after a lost response or an outbox replay). Each route
// takes an optional client `id` (clientIdSchema, ^[A-Za-z0-9]{1,40}$), the way
// POST /v1/teams/:id/events does (phase1_ids.test.ts): tx.create makes a
// replay a 409 already_exists that changes nothing. Ids only: the same title or
// time with a different id is a new record (overlaps stay allowed).
//
// Teams, linked teams and calendars have their own cases in teams.test.ts,
// membership.test.ts and calendar.test.ts.
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.UTC(2026, 10, 14, 12);
const iso = (y: number, m: number, d: number, h = 0) => new Date(Date.UTC(y, m, d, h)).toISOString();

type Method = "POST" | "PUT" | "PATCH";
let store: FakeStore;
let call: (method: Method, url: string, body?: object, uid?: string | null) => Promise<{ status: number; json: () => any }>;

const hostSettings = {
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
const tournament = {
  hostId: "g1",
  kind: "tournament",
  entryType: "teams",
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
  format: { settings: hostSettings, level: "club", maxTeams: 8, minRoster: null },
  divisions: ["mixed"],
};
const gTeam = (id: string, players: string[]) => ({
  id,
  name: `Team ${id}`,
  captainId: players[0] ?? null,
  playerIds: players,
  playerNames: Object.fromEntries(players.map((u) => [u, `Name ${u}`])),
});
const groupTournament = {
  name: "Fall Hat",
  settings: { startsAt: "2026-11-21T14:00:00.000Z", format: "singleElim", fields: 2, laterDays: ["2026-11-22T15:00:00.000Z"] },
  teams: [gTeam("t1", ["a1", "a2"]), gTeam("t2", ["b1"]), gTeam("t3", ["c1"]), gTeam("t4", ["d1"])],
};
const everyone = { readRoles: ["everyone"], writeRoles: ["everyone"] };
const play = {
  name: "Ho stack",
  category: "offense",
  notes: "Swing it",
  elements: [{ id: "a1", kind: "offense", position: { x: 0.5, y: 0.5 }, label: "1" }],
  arrows: [],
  steps: [],
};
const statsGame = { opponent: "Rival", date: "2026-11-14T18:00:00.000Z", gameTo: 15, tournamentId: null, eventId: null, points: [], finished: false, lines: [] };
const statsTournament = { name: "Regionals", startDate: "2026-10-01T00:00:00.000Z", location: "Field 3", eventId: null, roster: [], lines: [] };
const youtube = "dQw4w9WgXcQ";

interface Case {
  name: string;
  url: string;
  body: Record<string, unknown>;
  /** The created document's path. */
  path: (id: string) => string;
  /** A field the replay changes, to prove the stored document isn't overwritten. */
  field: string;
  /** Who is allowed (default "owner"), another who is allowed too, and who is refused. */
  who?: string;
  other?: string;
  denied?: string;
  /** The same document's edit route, which accepts only its own id. */
  edit?: { method: Method; url: (id: string) => string; ok: number };
}

const M = "/v1/teams/t1/meetings";
const cases: Case[] = [
  { name: "hosted tournament", url: "/v1/tournaments", body: tournament, path: (id) => `tournaments/${id}`, field: "name", other: "deputy", denied: "player" },
  {
    name: "group tournament",
    url: "/v1/teams/g1/group-tournaments",
    body: groupTournament,
    path: (id) => `teams/g1/groupTournaments/${id}`,
    field: "name",
    other: "deputy",
    denied: "player",
    edit: { method: "PUT", url: (id) => `/v1/teams/g1/group-tournaments/${id}`, ok: 204 },
  },
  {
    name: "meeting",
    url: M,
    body: { title: "Film session", startsAt: "2026-11-20T19:00:00.000Z" },
    path: (id) => `teams/t1/meetings/${id}`,
    field: "title",
    other: "deputy",
    denied: "player",
    edit: { method: "PATCH", url: (id) => `${M}/${id}`, ok: 204 },
  },
  {
    name: "meeting chat message",
    url: `${M}/live1/messages`,
    body: { text: "hello" },
    path: (id) => `teams/t1/meetings/live1/messages/${id}`,
    field: "text",
    who: "player",
    other: "p2",
    denied: "outsider",
  },
  {
    name: "team-post comment",
    url: "/v1/teams/t1/posts/p1/comments",
    body: { body: "See you there" },
    path: (id) => `teams/t1/posts/p1/comments/${id}`,
    field: "body",
    who: "player",
    other: "owner",
    denied: "outsider",
  },
  {
    name: "video comment",
    url: "/v1/teams/t1/videos/v1/comments",
    body: { body: "Great D" },
    path: (id) => `teams/t1/videos/v1/comments/${id}`,
    field: "body",
    who: "player",
    other: "owner",
    denied: "outsider",
  },
  {
    name: "video",
    url: "/v1/teams/t1/videos",
    body: { youtubeId: youtube, title: "Pull plays" },
    path: (id) => `teams/t1/videos/${id}`,
    field: "title",
    other: "deputy",
    denied: "player",
  },
  {
    name: "video folder",
    url: "/v1/teams/t1/video-folders",
    body: { name: "Highlights" },
    path: (id) => `teams/t1/videoFolders/${id}`,
    field: "name",
    other: "deputy",
    denied: "player",
    edit: { method: "PATCH", url: (id) => `/v1/teams/t1/video-folders/${id}`, ok: 204 },
  },
  {
    name: "chat room",
    url: "/v1/teams/t1/chat-rooms",
    body: { name: "Lines", access: everyone },
    path: (id) => `teams/t1/chats/${id}`,
    field: "name",
    other: "deputy",
    denied: "player",
    edit: { method: "PATCH", url: (id) => `/v1/teams/t1/chat-rooms/${id}`, ok: 204 },
  },
  {
    name: "chat folder",
    url: "/v1/teams/t1/chat-folders",
    body: { name: "Staff", access: everyone },
    path: (id) => `teams/t1/chatFolders/${id}`,
    field: "name",
    other: "deputy",
    denied: "player",
    edit: { method: "PATCH", url: (id) => `/v1/teams/t1/chat-folders/${id}`, ok: 204 },
  },
  {
    name: "play",
    url: "/v1/teams/t1/plays",
    body: play,
    path: (id) => `teams/t1/plays/${id}`,
    field: "name",
    other: "deputy",
    denied: "player",
    edit: { method: "PUT", url: (id) => `/v1/teams/t1/plays/${id}`, ok: 204 },
  },
  {
    name: "stats game",
    url: "/v1/teams/t1/stats-games",
    body: statsGame,
    path: (id) => `teams/t1/statsGames/${id}`,
    field: "opponent",
    other: "deputy",
    denied: "player",
    edit: { method: "PUT", url: (id) => `/v1/teams/t1/stats-games/${id}`, ok: 204 },
  },
  {
    name: "stats tournament",
    url: "/v1/teams/t1/stats-tournaments",
    body: statsTournament,
    path: (id) => `teams/t1/statsTournaments/${id}`,
    field: "name",
    other: "deputy",
    denied: "player",
    edit: { method: "PUT", url: (id) => `/v1/teams/t1/stats-tournaments/${id}`, ok: 204 },
  },
];

beforeEach(() => {
  store = new FakeStore(() => now);
  const users = new FakeUsers();
  const teams = new FakeTeamRepository();
  teams.store = store;
  const app = buildApp({ verifier: new FakeVerifier(), users, teams, store, media: new FakeMediaStorage(), now: () => now, writeLimits: false });
  call = async (method, url, body, uid = "owner") => {
    const res = await app.inject({ method, url, ...(body && { payload: body }), headers: uid ? { authorization: `Bearer token:${uid}` } : {} });
    return { status: res.statusCode, json: () => res.json() };
  };
  for (const u of ["owner", "deputy", "player", "p2", "outsider"]) {
    users.records.set(u, { name: u });
    store.put(`profiles/${u}`, { name: u, adult: true });
  }
  const members = ["owner", "deputy", "player", "p2"];
  const extra = ["a1", "a2", "b1", "c1", "d1"];
  const team = (kind: string) => ({
    name: "Haze",
    kind,
    ownerId: "owner",
    members: { owner: "owner", deputy: "player", player: "player", p2: "player", ...(kind === "community" && Object.fromEntries(extra.map((u) => [u, "player"]))) },
    memberIds: kind === "community" ? [...members, ...extra] : members,
    memberNames: { owner: "owner", deputy: "deputy", player: "player", p2: "p2" },
    memberPerms: { deputy: ["manageEvents", "manageTeam", "manageChats", "keepStats", "manageMembers"] },
  });
  store.put("teams/t1", team("team"));
  store.put("teams/g1", team("community"));
  store.put("teams/t1/posts/p1", { title: "Post", body: "x", public: false, authorId: "owner" });
  store.put("teams/t1/videos/v1", { youtubeId: youtube, file: null, folderId: "", title: "Film", description: "", authorId: "owner", authorName: "owner" });
  store.put("teams/t1/meetings/live1", {
    title: "Film",
    startsAt: new Date(Date.UTC(2026, 10, 20, 19)),
    endsAt: null,
    notes: "",
    inviteRoles: ["player"],
    inviteUsers: [],
    requireApproval: false,
    status: "live",
    rsvps: { player: "attending", p2: "attending" },
    createdBy: "owner",
  });
});

/** The documents directly under [path]'s collection. */
const siblings = (path: string) => {
  const prefix = path.slice(0, path.lastIndexOf("/") + 1);
  return [...store.docs.keys()].filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"));
};

describe.each(cases)("$name: a client-chosen id", (c) => {
  const who = c.who ?? "owner";
  const body = (id?: string, o: Record<string, unknown> = {}) => ({ ...c.body, ...(id && { id }), ...o });
  const changed = (id: string) => body(id, { [c.field]: "Changed" });

  it("creates the document under the id, once", async () => {
    const before = siblings(c.path("X")).length;
    const res = await call("POST", c.url, body("cli1abc"), who);
    expect(res.status).toBe(201);
    expect(res.json().id).toBe("cli1abc");
    expect(store.doc(c.path("cli1abc"))).toBeDefined();
    // The id names the document; it is not a new field in it.
    expect(store.doc(c.path("cli1abc"))).not.toHaveProperty("id");
    expect(siblings(c.path("X")).length).toBe(before + 1);
  });

  it("answers a replay 409 already_exists and changes nothing", async () => {
    expect((await call("POST", c.url, body("cli1abc"), who)).status).toBe(201);
    const stored = structuredClone(store.doc(c.path("cli1abc")));
    const snapshot = new Map(store.docs);
    const replay = await call("POST", c.url, changed("cli1abc"), who);
    expect(replay.status).toBe(409);
    expect(replay.json().error.code).toBe("already_exists");
    expect(store.doc(c.path("cli1abc"))).toEqual(stored);
    expect(store.docs).toEqual(snapshot);
  });

  it("leaves exactly one document when two requests with the same id race", async () => {
    const before = siblings(c.path("X")).length;
    const both = await Promise.all([call("POST", c.url, body("race1"), who), call("POST", c.url, body("race1"), who)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)!.json().error.code).toBe("already_exists");
    expect(siblings(c.path("X")).length).toBe(before + 1);
    expect(store.doc(c.path("race1"))).toBeDefined();
  });

  it("mints an id when none is given, as before, and a second post is a second document", async () => {
    const before = siblings(c.path("X")).length;
    const a = await call("POST", c.url, body(), who);
    const b = await call("POST", c.url, body(), who);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.json().id).not.toBe(b.json().id);
    expect(store.doc(c.path(a.json().id))).toBeDefined();
    expect(siblings(c.path("X")).length).toBe(before + 2);
  });

  it("refuses a bad id", async () => {
    for (const id of ["", "has space", "a/b", "x".repeat(41), "under_score", "dash-ed", 12]) {
      expect((await call("POST", c.url, body(undefined, { id }), who)).status, String(id)).toBe(400);
    }
    expect(siblings(c.path("X")).filter((k) => k.includes("x".repeat(41)))).toEqual([]);
  });

  it("refuses another person's replay without overwriting or returning anything", async () => {
    expect((await call("POST", c.url, body("mine1"), who)).status).toBe(201);
    const snapshot = new Map(store.docs);
    // Someone else who may create here gets the plain 409; someone who may not, the usual refusal.
    const other = await call("POST", c.url, changed("mine1"), c.other ?? "deputy");
    expect(other.status).toBe(409);
    expect(JSON.stringify(other.json())).not.toContain("Changed");
    const stranger = await call("POST", c.url, changed("mine1"), c.denied ?? "outsider");
    expect([401, 403]).toContain(stranger.status);
    expect(Object.keys(stranger.json())).toEqual(["error"]);
    expect(store.docs).toEqual(snapshot);
  });

  it("still denies a caller who may not create, and creates nothing", async () => {
    const before = siblings(c.path("X")).length;
    const denied = await call("POST", c.url, body("nope1"), c.denied ?? "outsider");
    expect(denied.status).toBe(403);
    expect(await call("POST", c.url, body("nope1"), null)).toMatchObject({ status: 401 });
    expect(store.doc(c.path("nope1"))).toBeUndefined();
    expect(siblings(c.path("X")).length).toBe(before);
  });

  it("does not dedupe by content: the same fields under a new id is a new document", async () => {
    const before = siblings(c.path("X")).length;
    expect((await call("POST", c.url, body("same1"), who)).status).toBe(201);
    expect((await call("POST", c.url, body("same2"), who)).status).toBe(201);
    expect(siblings(c.path("X")).length).toBe(before + 2);
  });

  if (c.edit) {
    const edit = c.edit;
    it("lets an edit name only its own id", async () => {
      expect((await call("POST", c.url, body("edit1"), who)).status).toBe(201);
      const other = await call(edit.method, edit.url("edit1"), body("different1", { [c.field]: "Renamed" }), who);
      expect(other.status).toBe(400);
      expect(store.doc(c.path("edit1"))?.[c.field]).not.toBe("Renamed");
      expect((await call(edit.method, edit.url("edit1"), body("edit1", { [c.field]: "Renamed" }), who)).status).toBe(edit.ok);
      expect(store.doc(c.path("edit1"))?.[c.field]).toBe("Renamed");
      // Still the one document.
      expect(store.doc(c.path("edit1"))).toBeDefined();
    });
  }
});

describe("ids a new team already holds", () => {
  it("never go to a client id, even on a team that lacks them", async () => {
    expect((await call("POST", "/v1/teams/t1/chat-rooms", { name: "Mine", access: everyone, id: "general" })).status).toBe(409);
    expect(store.doc("teams/t1/chats/general")).toBeUndefined();
    // The voice rooms use hyphens, which a client id can't.
    expect((await call("POST", "/v1/teams/t1/chat-rooms", { name: "Mine", access: everyone, id: "voice-lounge" })).status).toBe(400);
    expect((await call("POST", "/v1/teams/t1/chat-folders", { name: "Mine", access: everyone, id: "voice" })).status).toBe(409);
    expect(store.doc("teams/t1/chatFolders/voice")).toBeUndefined();
  });
});

describe("a replay at a cap", () => {
  it("is a 409, not the cap's 412, for rooms and folders", async () => {
    // The team already holds its limit once the first one exists.
    for (let i = 0; i < 199; i++) store.put(`teams/t1/chats/r${i}`, { name: `R${i}`, kind: "text" });
    expect((await call("POST", "/v1/teams/t1/chat-rooms", { name: "Last", access: everyone, id: "lastroom" })).status).toBe(201);
    expect((await call("POST", "/v1/teams/t1/chat-rooms", { name: "Last", access: everyone, id: "lastroom" })).status).toBe(409);
    expect((await call("POST", "/v1/teams/t1/chat-rooms", { name: "Over", access: everyone, id: "overroom" })).status).toBe(412);
    for (let i = 0; i < 49; i++) store.put(`teams/t1/chatFolders/f${i}`, { name: `F${i}` });
    expect((await call("POST", "/v1/teams/t1/chat-folders", { name: "Last", access: everyone, id: "lastfolder" })).status).toBe(201);
    expect((await call("POST", "/v1/teams/t1/chat-folders", { name: "Last", access: everyone, id: "lastfolder" })).status).toBe(409);
  });
});
