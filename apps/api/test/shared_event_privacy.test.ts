// HF1 follow-up F1/F3/F6: a post's shared team event is read only by that team's members unless
// the host is public (not youth, not private, not a drafted league team, not deleting), on every
// read path; sharing such events is refused; feeds, players and single posts honour blocks.
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { BrowseRepository, Data, Doc } from "../src/browse/repository.js";
import { type EventHost } from "../src/browse/event_hosts.js";
import type { MeRepository } from "../src/me/repository.js";
import { commentPostPath } from "../src/reactions/reactors.js";
import { FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.parse("2026-11-11T12:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

const pub = { kind: "team", level: "open", publicPage: true };
const hosts = new Map<string, EventHost>();
const host = (id: string, listing: Data | null, team: Data | null, members: string[] = ["m"]) =>
  hosts.set(id, { listing: listing && { name: id, ...listing }, team: team && { ...team, memberIds: members } });
host("tpub", pub, pub);
host("tyouth", { ...pub, level: "youth" }, { ...pub, level: "youth" });
host("tyouth2", pub, { ...pub, level: "youth" }); // only the team doc says youth
host("tpriv", { kind: "community", requiresApproval: true }, { kind: "community", requiresApproval: true });
host("toff", { ...pub, publicPage: false }, { ...pub, publicPage: false });
host("league_x", pub, pub);
host("tgone", pub, { ...pub, deletingAt: new Date(now) });
host("tnolisting", null, pub);
// Not "tmissing": no docs at all.
const hostIds = ["tpub", "tyouth", "tyouth2", "tpriv", "toff", "league_x", "tgone", "tnolisting", "tmissing"];
const readHosts = async (ids: string[]) => new Map(ids.flatMap((id) => (hosts.has(id) ? [[id, hosts.get(id)!] as const] : [])));

const ev = (teamId: string) => ({ eventId: "e1", title: "Practice", type: "practice", startsAt: iso(now + 1e6), location: "Field 2", teamId, teamName: "Haze" });
const evPost = (id: string, authorId: string, teamId: string, extra: Data = {}): Doc => ({
  id,
  data: { authorId, authorName: authorId, kind: "event", body: "", event: ev(teamId), createdAt: iso(now - 1000), ...extra },
});

describe("browse: shared events on public and member reads", () => {
  class Repo {
    postsList: Doc[] = [];
    eventHosts: ((ids: string[]) => Promise<Map<string, EventHost>>) | undefined = readHosts;
    async posts(_b: number | null, authorId?: string) {
      return this.postsList.filter((p) => !authorId || p.data.authorId === authorId);
    }
    async post(id: string) {
      return this.postsList.find((p) => p.id === id) ?? null;
    }
    async profiles(ids: string[]) {
      return new Map(ids.map((id) => [id, { name: id, private: false }] as const));
    }
    async teams() {
      return new Map();
    }
    async listings() {
      return new Map();
    }
  }
  function setup() {
    const repo = new Repo();
    const store = new FakeStore(() => now);
    const app = buildApp({
      verifier: new FakeVerifier(),
      users: new FakeUsers(),
      teams: new FakeTeamRepository(),
      now: () => now,
      store,
      writeLimits: false,
      browse: { repo: repo as unknown as BrowseRepository, limiter: { admit: async () => true }, imageUrl: (p) => p, photoBuckets: [] },
    });
    const get = (url: string, uid?: string) => app.inject({ method: "GET", url, headers: uid ? { authorization: `Bearer token:${uid}` } : {} });
    return { repo, store, get };
  }

  it("visitors get the event only of a public host; every other host's is dropped", async () => {
    const t = setup();
    t.repo.postsList = hostIds.map((h) => evPost(`p_${h}`, "a", h));
    const body = (await t.get("/v1/public/feed")).json();
    const byId = new Map<string, Data>(body.posts.map((p: Data) => [p.id as string, p]));
    expect(byId.get("p_tpub")!.event).toMatchObject({ teamId: "tpub", location: "Field 2" });
    for (const h of hostIds.filter((x) => x !== "tpub")) {
      expect(byId.get(`p_${h}`)!.event, h).toBeUndefined();
      expect(JSON.stringify(byId.get(`p_${h}`))).not.toContain("Field 2");
    }
    for (const h of hostIds) {
      const one = (await t.get(`/v1/public/posts/p_${h}`)).json();
      expect(one.event === undefined, h).toBe(h !== "tpub");
    }
    // The player page too.
    const player = (await t.get("/v1/public/players/a", "m")).json();
    expect(player.posts.find((p: Data) => p.id === "p_tyouth").event).toBeUndefined();
  });

  it("a repost's embedded original is redacted too", async () => {
    const t = setup();
    t.repo.postsList = [evPost("o1", "a", "tyouth"), { id: "r1", data: { authorId: "b", kind: "repost", body: "", repostOf: { postId: "o1", authorId: "a", authorName: "a" }, createdAt: iso(now - 500) } }];
    const r = (await t.get("/v1/public/posts/r1")).json();
    expect(r.original.id).toBe("o1");
    expect(r.original.event).toBeUndefined();
  });

  it("members of the team see its event on /v1/feed; non-members and a missing lookup don't", async () => {
    const t = setup();
    t.repo.postsList = hostIds.map((h) => evPost(`p_${h}`, "a", h));
    const events = async (uid: string) => new Map<string, Data>(((await t.get("/v1/feed", uid)).json().posts as Data[]).map((p) => [p.id as string, p.event as Data]));
    const mine = await events("m"); // member of every host that exists
    for (const h of hosts.keys()) expect(mine.get(`p_${h}`), h).toMatchObject({ teamId: h });
    expect(mine.get("p_tmissing")).toBeUndefined();
    const other = await events("z");
    expect(other.get("p_tpub")).toBeDefined();
    for (const h of hostIds.filter((x) => x !== "tpub")) expect(other.get(`p_${h}`), h).toBeUndefined();
    t.repo.eventHosts = undefined;
    expect([...(await events("z")).values()].filter(Boolean)).toHaveLength(0);
  });

  it("F3: /v1/feed leaves out posts blocked either way, and reposts of them", async () => {
    const t = setup();
    t.repo.postsList = [
      { id: "ok", data: { authorId: "a", body: "ok", createdAt: iso(now - 1) } },
      { id: "byBlocked", data: { authorId: "x", body: "x", createdAt: iso(now - 2) } },
      { id: "byBlocker", data: { authorId: "y", body: "y", createdAt: iso(now - 3) } },
      { id: "rep", data: { authorId: "a", kind: "repost", body: "", repostOf: { postId: "byBlocked", authorId: "x" }, createdAt: iso(now - 4) } },
    ];
    t.store.put("users/m/blocks/x", { mine: true, blockedAt: new Date(now) });
    t.store.put("users/m/blocks/y", { mine: false, blockedAt: new Date(now) });
    const ids = ((await t.get("/v1/feed", "m")).json().posts as Data[]).map((p) => p.id);
    expect(ids).toEqual(["ok"]);
    // Someone not involved still sees them all.
    expect(((await t.get("/v1/feed", "q")).json().posts as Data[]).map((p) => p.id)).toHaveLength(4);
  });
});

describe("me: shared events and blocks on /v1/me/home, /v1/players/:uid, /v1/posts/:id", () => {
  class Me {
    posts: Doc[] = [];
    follows = ["a"];
    eventHosts: ((ids: string[]) => Promise<Map<string, EventHost>>) | undefined = readHosts;
    async profile() {
      return { name: "Me" };
    }
    async privateDetails() {
      return null;
    }
    async teamsOf() {
      return [];
    }
    async upcomingEvents() {
      return [];
    }
    async startedEvents() {
      return [];
    }
    async followedUsers() {
      return this.follows;
    }
    async postsBy(authors: string[]) {
      return this.posts.filter((p) => authors.includes(String(p.data.authorId)));
    }
    async post(id: string) {
      return this.posts.find((p) => p.id === id) ?? null;
    }
    async profiles(ids: string[]) {
      return new Map(ids.map((id) => [id, { name: id }] as const));
    }
  }
  function setup() {
    const repo = new Me();
    const store = new FakeStore(() => now);
    const app = buildApp({ store, verifier: new FakeVerifier(), users: new FakeUsers(), teams: new FakeTeamRepository(), now: () => now, writeLimits: false, me: { repo: repo as unknown as MeRepository, imageUrl: (p) => p } });
    const get = (url: string, uid: string) => app.inject({ method: "GET", url, headers: { authorization: `Bearer token:${uid}:Pat` } });
    return { repo, store, get };
  }

  it("home, player and single post drop a hidden host's event for non-members and keep it for members", async () => {
    const t = setup();
    t.repo.posts = hostIds.map((h) => evPost(`p_${h}`, "a", h));
    for (const uid of ["z", "m"]) {
      const member = uid === "m";
      const home = new Map<string, Data>(((await t.get("/v1/me/home", uid)).json().feed.posts as Data[]).map((p) => [p.id as string, p]));
      const player = new Map<string, Data>(((await t.get("/v1/players/a", uid)).json().posts as Data[]).map((p) => [p.id as string, p]));
      for (const h of hostIds) {
        const shown = h === "tpub" || (member && hosts.has(h));
        expect(home.get(`p_${h}`)!.event !== undefined, `home ${uid} ${h}`).toBe(shown);
        expect(player.get(`p_${h}`)!.event !== undefined, `player ${uid} ${h}`).toBe(shown);
        const one = (await t.get(`/v1/posts/p_${h}`, uid)).json();
        expect(one.event !== undefined, `post ${uid} ${h}`).toBe(shown);
      }
    }
    t.repo.eventHosts = undefined;
    expect((await t.get("/v1/posts/p_tpub", "z")).json().event).toBeUndefined();
  });

  it("the tournament-tagged source is held to the same check", async () => {
    const t = setup();
    t.repo.follows = [];
    (t.repo as unknown as { followedTournaments: () => Promise<string[]> }).followedTournaments = async () => ["tournament_k"];
    (t.repo as unknown as { postsWhereIn: () => Promise<Doc[]> }).postsWhereIn = async () => [evPost("tag", "q", "tyouth", { tournamentKey: "tournament_k" })];
    const feed = (await t.get("/v1/me/home", "z")).json().feed.posts as Data[];
    expect(feed.map((p) => p.id)).toEqual(["tag"]);
    expect(feed[0]!.event).toBeUndefined();
  });

  it("F3: a blocked player's posts are left out of their page, and a blocked post answers as deleted, both directions", async () => {
    const t = setup();
    t.repo.posts = [
      { id: "px", data: { authorId: "x", body: "x", createdAt: iso(now - 1) } },
      { id: "py", data: { authorId: "y", body: "y", createdAt: iso(now - 1) } },
      { id: "rp", data: { authorId: "a", kind: "repost", body: "", repostOf: { postId: "px", authorId: "x" }, createdAt: iso(now - 2) } },
      { id: "pa", data: { authorId: "a", body: "a", createdAt: iso(now - 3) } },
    ];
    t.store.put("users/m/blocks/x", { mine: true, blockedAt: new Date(now) });
    t.store.put("users/m/blocks/y", { mine: false, blockedAt: new Date(now) });
    for (const id of ["x", "y"]) expect(((await t.get(`/v1/players/${id}`, "m")).json().posts as Data[]).map((p) => p.id), id).toEqual([]);
    expect(((await t.get("/v1/players/a", "m")).json().posts as Data[]).map((p) => p.id)).toEqual(["pa"]);
    for (const id of ["px", "py", "rp"]) {
      const r = await t.get(`/v1/posts/${id}`, "m");
      expect(r.statusCode, id).toBe(404);
      expect(r.json().message ?? r.json().error?.message ?? JSON.stringify(r.json())).toContain("This post was deleted.");
    }
    expect((await t.get("/v1/posts/pa", "m")).statusCode).toBe(200);
    // Others still see them.
    expect((await t.get("/v1/posts/px", "q")).statusCode).toBe(200);
    expect(((await t.get("/v1/players/x", "q")).json().posts as Data[]).map((p) => p.id)).toEqual(["px"]);
  });
});

describe("sharing a team event (POST /v1/posts shareEvent)", () => {
  async function share(teamId: string, team: Data) {
    const store = new FakeStore(() => now);
    const users = new FakeUsers();
    users.records.set("me", { name: "Pat", email: "p@x.test" });
    const app = buildApp({ verifier: new FakeVerifier(), users, teams: new FakeTeamRepository(), store, media: new FakeMediaStorage(), now: () => now });
    store.put(`teams/${teamId}`, { name: "Haze", kind: "team", memberIds: ["me"], members: { me: "player" }, memberPerms: { me: ["manageEvents"] }, ...team });
    store.put(`teams/${teamId}/events/e1`, { title: "Practice", type: "practice", startsAt: new Date(now + 86_400_000), location: "Field 2" });
    const res = await app.inject({ method: "POST", url: "/v1/posts", payload: { body: "", shareEvent: { eventId: "e1", teamId } }, headers: { authorization: "Bearer token:me" } });
    return res.statusCode;
  }
  it("refuses a youth team's and a league-drafted team's events, still allows a public team's", async () => {
    expect(await share("t1", {})).toBe(201);
    expect(await share("t1", { level: "youth" })).toBe(412);
    expect(await share("league_abc", {})).toBe(412);
  });
});

describe("commentPostPath (F6)", () => {
  it("parses by position, so ids may be 'comments' or 'posts'", () => {
    expect(commentPostPath("posts/p1/comments/c1")).toBe("posts/p1");
    expect(commentPostPath("posts/comments/comments/comments")).toBe("posts/comments");
    expect(commentPostPath("posts/posts/comments/posts")).toBe("posts/posts");
    expect(commentPostPath("teams/t/posts/p/comments/c")).toBe("teams/t/posts/p");
    expect(commentPostPath("teams/comments/posts/comments/comments/comments")).toBe("teams/comments/posts/comments");
    expect(commentPostPath("teams/posts/posts/posts/comments/posts")).toBe("teams/posts/posts/posts");
  });
  it("is null for a post, a team post and anything malformed", () => {
    expect(commentPostPath("posts/comments")).toBeNull();
    expect(commentPostPath("posts/p1")).toBeNull();
    expect(commentPostPath("teams/t/posts/comments")).toBeNull();
    expect(commentPostPath("teams/t/posts/p")).toBeNull();
    expect(commentPostPath("posts/p1/notes/c1")).toBeNull();
    expect(commentPostPath("posts/p1/comments/c1/extra")).toBeNull();
  });
});
