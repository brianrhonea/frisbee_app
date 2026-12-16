// GET /v1/me/suggested (contract section 3.5): popular public posts the member doesn't already
// see, best first, each exclusion tested. FakeStore for profiles, blocks, limits, teams and
// reactions; a fake for the ordered and collection-group queries.
import { suggestedMax, suggestedScore, suggestedWindowDays } from "@stall10/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { Data, Doc } from "../src/browse/repository.js";
import type { MeRepository } from "../src/me/repository.js";
import type { SuggestedQueries, TeamPostDoc } from "../src/me/suggested.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.UTC(2026, 11, 9, 12);
const hour = 3_600_000;
const iso = (agoHours: number) => new Date(now - agoHours * hour).toISOString();

class Queries implements SuggestedQueries {
  posts: Doc[] = [];
  teamPosts: TeamPostDoc[] = [];
  follow = { users: [] as string[], teams: [] as string[], tournaments: [] as string[] };
  member: string[] = [];
  calls = { posts: 0, teamPosts: 0 };
  async recentPosts(since: number, limit: number) {
    this.calls.posts++;
    return this.posts.filter((p) => Date.parse(String(p.data.createdAt)) >= since && p.data.private === false).slice(0, limit);
  }
  async recentTeamPosts(since: number, limit: number) {
    this.calls.teamPosts++;
    return this.teamPosts.filter((p) => Date.parse(String(p.data.createdAt)) >= since && p.data.public === true).slice(0, limit);
  }
  async follows() {
    return this.follow;
  }
  async memberTeams() {
    return this.member;
  }
}

class Users extends FakeUsers {
  /** Accounts without the ageOk claim. */
  minors = new Set<string>();
  async ageOkOf(uids: string[]) {
    return new Set(uids.filter((u) => !this.minors.has(u)));
  }
}

function setup() {
  const store = new FakeStore(() => now);
  const users = new Users();
  const queries = new Queries();
  const repo = {} as MeRepository;
  const app = buildApp({
    verifier: new FakeVerifier(),
    users,
    teams: new FakeTeamRepository(),
    store,
    now: () => now,
    accountGateMode: "enforce",
    me: { repo, imageUrl: (p) => `https://img.test/${p}`, suggested: queries },
  });
  const get = (uid: string | null = "me", kind = "token") =>
    app.inject({ method: "GET", url: "/v1/me/suggested", headers: uid ? { authorization: `Bearer ${kind}:${uid}` } : {} });
  /** Seeds a public author with a profile. */
  const author = (uid: string, extra: Data = {}) => store.put(`profiles/${uid}`, { name: uid.toUpperCase(), ...extra });
  const post = (id: string, authorId: string, extra: Data = {}) => {
    const doc = { id, data: { kind: "text", body: id, authorId, authorName: authorId, private: false, createdAt: iso(2), reactionCount: 5, commentCount: 1, ...extra } };
    queries.posts.push(doc);
    return doc;
  };
  const teamPost = (teamId: string, id: string, authorId: string, extra: Data = {}) => {
    const doc = { id, teamId, data: { title: id, body: id, authorId, authorName: authorId, public: true, createdAt: iso(2), reactionCounts: { like: 3 }, commentCount: 0, ...extra } };
    queries.teamPosts.push(doc);
    return doc;
  };
  /** Seeds a public adult team (listing and team doc). */
  const team = (teamId: string, extra: Data = {}) => {
    store.put(`teamDirectory/${teamId}`, { name: `Team ${teamId}`, kind: "team", level: "club", ...extra });
    store.put(`teams/${teamId}`, { kind: "team", level: "club", ...extra });
  };
  const ids = async (uid = "me") => ((await get(uid)).json().items as Array<{ kind: string; post: { id: string } }>).map((i) => i.post.id);
  return { store, users, queries, get, author, post, teamPost, team, ids };
}

let s: ReturnType<typeof setup>;
beforeEach(() => {
  s = setup();
  for (const a of ["pat", "sam", "ana", "zed"]) s.author(a);
});

describe("the basics", () => {
  it("needs a signed-in caller, and is never cached", async () => {
    expect((await s.get(null)).statusCode).toBe(401);
    const res = await s.get();
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.json()).toEqual({ items: [] });
  });

  it("is off without the queries (a deployment that doesn't give them)", async () => {
    const app = buildApp({ verifier: new FakeVerifier(), users: new FakeUsers(), teams: new FakeTeamRepository(), store: new FakeStore(() => now), now: () => now, me: { repo: {} as MeRepository, imageUrl: (p) => p } });
    const res = await app.inject({ method: "GET", url: "/v1/me/suggested", headers: { authorization: "Bearer token:me" } });
    expect(res.statusCode).toBe(404);
  });

  it("is capped at 60 reads a minute", async () => {
    for (let i = 0; i < 60; i++) expect((await s.get()).statusCode).toBe(200);
    expect((await s.get()).statusCode).toBe(429);
  });

  it("reads the last 7 days only", async () => {
    s.post("fresh", "pat", { createdAt: iso(24 * suggestedWindowDays - 1) });
    s.post("stale", "pat", { createdAt: iso(24 * suggestedWindowDays + 1) });
    expect(await s.ids()).toEqual(["fresh"]);
  });

  it("gives a player post as the browse view: counts and reactions, never who liked it", async () => {
    s.post("p1", "pat", { likedBy: ["x", "y"], repostedBy: ["z"], reactionCounts: { like: 1, fire: 1 }, reactionCount: 2, images: [{ path: "a/b.jpg" }] });
    const [item] = (await s.get()).json().items;
    expect(item.kind).toBe("user");
    expect(item.post).toMatchObject({ id: "p1", authorId: "pat", body: "p1", likeCount: 2, repostCount: 1 });
    expect(item.post.reactions).toEqual({ counts: { like: 1, fire: 1 }, total: 2, top: ["like", "fire"] });
    expect(item.post).not.toHaveProperty("likedBy");
    expect(item.post.images[0].url).toBe("https://img.test/a/b.jpg");
  });

  it("gives a team post with its team, as the team's page shows it (no uid, no public flag)", async () => {
    s.team("t1");
    s.teamPost("t1", "tp1", "pat", { images: [{ path: "t/x.jpg" }] });
    const [item] = (await s.get()).json().items;
    expect(item).toMatchObject({ kind: "team", teamId: "t1", teamName: "Team t1" });
    expect(item.post).toMatchObject({ id: "tp1", title: "tp1", commentCount: 0, reactions: { total: 3, counts: { like: 3 }, top: ["like"] } });
    expect(item.post).not.toHaveProperty("authorId");
    expect(item.post).not.toHaveProperty("public");
    expect(item.post.images[0].url).toBe("https://img.test/t/x.jpg");
  });
});

describe("ranking", () => {
  it("orders by suggestedScore, best first, mixing both kinds", async () => {
    s.team("t1");
    s.post("low", "pat", { reactionCount: 1, commentCount: 0, createdAt: iso(2) });
    s.post("high", "pat", { reactionCount: 20, commentCount: 5, repostedBy: ["a", "b"], createdAt: iso(2) });
    s.post("old", "sam", { reactionCount: 20, commentCount: 5, createdAt: iso(100) });
    s.teamPost("t1", "tp", "ana", { reactionCounts: { like: 30 }, createdAt: iso(1) });
    // tp: 30 over 1h (5.8); high: 20 + 2*5 + 2*2 = 34 over 2h (4.3); low: 1 over 2h (0.13); old: 30 over 100h (0.03).
    expect(await s.ids()).toEqual(["tp", "high", "low", "old"]);
    expect(suggestedScore({ reactionCount: 30, commentCount: 0, repostCount: 0, hoursOld: 1 })).toBeGreaterThan(
      suggestedScore({ reactionCount: 20, commentCount: 5, repostCount: 2, hoursOld: 2 }),
    );
  });

  it("breaks ties by newest, then id", async () => {
    s.post("b", "pat", { createdAt: iso(3), reactionCount: 3 });
    s.post("a", "sam", { createdAt: iso(3), reactionCount: 3 });
    expect(await s.ids()).toEqual(["a", "b"]);
  });

  it("returns at most 30, the best ones", async () => {
    for (let i = 0; i < 45; i++) s.post(`p${String(i).padStart(2, "0")}`, "pat", { reactionCount: 10 + i, createdAt: iso(5) });
    const got = await s.ids();
    expect(got).toHaveLength(suggestedMax);
    expect(got[0]).toBe("p44");
    expect(got[29]).toBe("p15");
  });

  it("keeps filling to 30 past excluded candidates, from the next in rank", async () => {
    s.store.put("users/me/blocks/zed", { blockedAt: new Date(now) });
    for (let i = 0; i < 100; i++) s.post(`z${String(i).padStart(3, "0")}`, "zed", { reactionCount: 1000 + i });
    for (let i = 0; i < 35; i++) s.post(`p${String(i).padStart(2, "0")}`, "pat", { reactionCount: 5 + i });
    const got = await s.ids();
    expect(got).toHaveLength(30);
    expect(got.every((id) => id.startsWith("p"))).toBe(true);
  });
});

describe("exclusions (each one)", () => {
  it("the caller's own posts", async () => {
    s.author("me");
    s.post("mine", "me");
    s.post("theirs", "pat");
    expect(await s.ids()).toEqual(["theirs"]);
    s.team("t1");
    s.teamPost("t1", "tmine", "me");
    expect(await s.ids()).toEqual(["theirs"]);
  });

  it("authors the caller follows", async () => {
    s.queries.follow.users = ["pat"];
    s.post("fol", "pat");
    s.post("other", "sam");
    expect(await s.ids()).toEqual(["other"]);
    s.team("t1");
    s.teamPost("t1", "tfol", "pat");
    expect(await s.ids()).toEqual(["other"]);
  });

  it("teams the caller follows or is a member of", async () => {
    s.team("t1");
    s.team("t2");
    s.team("t3");
    s.queries.follow.teams = ["t1"];
    s.queries.member = ["t2"];
    s.teamPost("t1", "followed", "pat");
    s.teamPost("t2", "member", "pat");
    s.teamPost("t3", "stranger", "pat");
    expect(await s.ids()).toEqual(["stranger"]);
  });

  it("posts tagged with a tournament the caller follows", async () => {
    s.queries.follow.tournaments = ["tournament_host_x"];
    s.post("tagged", "pat", { tournamentKey: "tournament_host_x" });
    s.post("other-tag", "pat", { tournamentKey: "tournament_host_y" });
    s.team("t1");
    s.teamPost("t1", "ttagged", "pat", { tournamentKey: "tournament_host_x" });
    expect(await s.ids()).toEqual(["other-tag"]);
  });

  it("authors blocked either way (the block record exists on both sides)", async () => {
    s.store.put("users/me/blocks/pat", { blockedAt: new Date(now) });
    s.post("blocked", "pat");
    s.post("fine", "sam");
    expect(await s.ids()).toEqual(["fine"]);
    s.team("t1");
    s.teamPost("t1", "tblocked", "pat");
    expect(await s.ids()).toEqual(["fine"]);
  });

  it("muted and suspended authors", async () => {
    s.store.put("limits/pat", { mutedUntil: new Date(now + 60_000) });
    s.store.put("limits/sam", { suspended: true });
    s.store.put("limits/ana", { mutedUntil: new Date(now - 60_000) });
    s.post("muted", "pat");
    s.post("suspended", "sam");
    s.post("mute-over", "ana");
    expect(await s.ids()).toEqual(["mute-over"]);
  });

  it("private profiles, deleted accounts (no profile), and private posts", async () => {
    s.author("hush", { private: true });
    s.post("priv", "hush");
    s.post("gone", "nobody");
    s.post("flagged-private", "pat", { private: true });
    s.post("ok", "sam");
    expect(await s.ids()).toEqual(["ok"]);
  });

  it("authors under 18 or without the ageOk claim", async () => {
    s.users.minors.add("zed");
    s.post("minor", "zed");
    s.post("adult", "pat");
    expect(await s.ids()).toEqual(["adult"]);
  });

  it("posts of youth-level teams, private groups, teams with the public page off, and hidden or deleting teams", async () => {
    s.team("youth", { level: "youth" });
    s.team("private", { kind: "community", requiresApproval: true });
    s.team("off", { publicPage: false });
    s.team("hidden", { official: true, hidden: true });
    s.team("open");
    s.store.put("teams/deleting", { kind: "team", level: "club", deletingAt: new Date(now) });
    s.store.put("teamDirectory/deleting", { name: "D", kind: "team", level: "club" });
    for (const t of ["youth", "private", "off", "hidden", "open", "deleting", "nolisting"]) s.teamPost(t, `post-${t}`, "pat");
    s.store.put("teams/nolisting", { kind: "team", level: "club" });
    expect(await s.ids()).toEqual(["post-open"]);
    // A youth listing with an adult-looking team doc is still youth.
    s.team("mixed", { level: "club" });
    s.store.put("teamDirectory/mixed", { name: "M", kind: "team", level: "youth" });
    s.teamPost("mixed", "post-mixed", "pat");
    expect(await s.ids()).toEqual(["post-open"]);
  });

  it("HF1 M1: a player post sharing an event of a youth, private, page-off, hidden, deleting, drafted-league or missing team is never suggested to non-members", async () => {
    s.team("youth", { level: "youth" });
    s.team("private", { kind: "community", requiresApproval: true });
    s.team("off", { publicPage: false });
    s.team("hidden", { official: true, hidden: true });
    s.team("open");
    s.team("league_x1");
    s.store.put("teams/deleting", { kind: "team", level: "club", deletingAt: new Date(now) });
    s.store.put("teamDirectory/deleting", { name: "D", kind: "team", level: "club" });
    s.store.put("teams/nolisting", { kind: "team", level: "club" });
    const ev = (teamId: string) => ({ event: { eventId: "e1", title: "Practice", type: "practice", startsAt: new Date(now), location: "123 Field Rd", teamId, teamName: teamId } });
    for (const t of ["youth", "private", "off", "hidden", "open", "league_x1", "deleting", "nolisting", "missing"]) s.post(`ev-${t}`, "pat", ev(t));
    // An ordinary post, and one sharing a personal event (no team), are unaffected.
    s.post("plain", "sam");
    s.post("personal", "ana", { event: { eventId: "e2", title: "Pickup", type: "other", startsAt: new Date(now) } });
    expect((await s.ids()).sort()).toEqual(["ev-open", "personal", "plain"]);
  });

  it("HF1 M1: members of the host team still get the shared event post; people who only follow it do not", async () => {
    s.team("youth", { level: "youth" });
    s.team("private", { kind: "community", requiresApproval: true });
    for (const t of ["youth", "private"]) s.post(`ev-${t}`, "pat", { event: { eventId: "e1", title: "Practice", type: "practice", startsAt: new Date(now), location: "Field", teamId: t, teamName: t } });
    s.queries.member = ["youth"];
    s.queries.follow.teams = ["private"];
    expect(await s.ids()).toEqual(["ev-youth"]);
  });

  it("score posts and reposts", async () => {
    s.post("score", "pat", { kind: "score" });
    s.post("repost", "pat", { kind: "repost", repostOf: { postId: "x", authorId: "sam" } });
    s.post("repost-by-field", "pat", { repostOf: { postId: "x", authorId: "sam" } });
    s.post("fine", "pat");
    s.team("t1");
    s.teamPost("t1", "tscore", "pat", { kind: "score" });
    expect(await s.ids()).toEqual(["fine"]);
  });

  it("posts with no engagement", async () => {
    s.post("none", "pat", { reactionCount: 0, commentCount: 0 });
    s.post("only-in-likedBy", "sam", { reactionCount: undefined, likedBy: ["q"], commentCount: 0 });
    s.post("comments", "ana", { reactionCount: 0, commentCount: 1 });
    s.post("reposted", "zed", { reactionCount: 0, commentCount: 0, repostedBy: ["q"] });
    s.team("t1");
    s.teamPost("t1", "tnone", "pat", { reactionCounts: {}, commentCount: 0 });
    const got = await s.ids();
    expect(got).not.toContain("none");
    expect(got).not.toContain("tnone");
    // likedBy is retired: it is not engagement.
    expect(got.sort()).toEqual(["comments", "reposted"]);
  });

  it("posts the caller has already reacted to (a reaction document; a stale likedBy is ignored)", async () => {
    s.post("reacted", "pat");
    s.store.put("posts/reacted/reactions/me", { uid: "me", type: "fire" });
    s.post("liked", "sam", { likedBy: ["me", "q"] });
    s.post("not-yet", "ana");
    s.team("t1");
    s.teamPost("t1", "treacted", "pat");
    s.store.put("teams/t1/posts/treacted/reactions/me", { uid: "me", type: "like" });
    s.teamPost("t1", "tnot", "pat");
    expect((await s.ids()).sort()).toEqual(["liked", "not-yet", "tnot"]);
    // Someone else's reaction doesn't exclude it.
    s.store.put("posts/not-yet/reactions/sam", { uid: "sam", type: "like" });
    expect((await s.ids()).sort()).toEqual(["liked", "not-yet", "tnot"]);
  });

  it("a deleted team post author's account, and a post whose author is missing from a team post", async () => {
    s.team("t1");
    s.teamPost("t1", "gone", "nobody");
    s.teamPost("t1", "system", "", { authorId: undefined, authorName: undefined });
    expect(await s.ids()).toEqual(["system"]);
  });
});

describe("access and cost", () => {
  it("an incomplete account can still read (the gate guards writes only)", async () => {
    s.post("p", "pat");
    const res = await s.get("me", "noterms");
    expect(res.statusCode).toBe(200);
  });

  it("asks each query once", async () => {
    s.post("p", "pat");
    await s.get();
    expect(s.queries.calls).toEqual({ posts: 1, teamPosts: 1 });
  });
});
