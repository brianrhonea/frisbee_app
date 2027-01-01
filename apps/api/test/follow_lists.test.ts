// Followers and following lists (docs/specifications/contracts/follow-lists.md):
// who may see them, who is never shown or counted, paging, search and limits.
import type { FollowedBy, FollowListPage, FollowPerson } from "@stall10/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { FollowerQueries } from "../src/follows/list_queries.js";
import type { MeRepository } from "../src/me/repository.js";
import type { DocQueries } from "../src/queries.js";
import type { Data } from "../src/store.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

/** Firestore's order (by character code), which `localeCompare` isn't. */
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Every account is a confirmed adult unless named in [minors]; [broken] makes the lookup fail. */
class Users extends FakeUsers {
  minors = new Set<string>();
  broken = false;
  async ageOkOf(uids: string[]) {
    if (this.broken) throw new Error("auth is down");
    return new Set(uids.filter((u) => !this.minors.has(u)));
  }
}

const pad = (i: number) => String(i).padStart(3, "0");
/** fan000, fan001, … : the list order. */
const fans = (n: number, prefix = "fan") => Array.from({ length: n }, (_, i) => `${prefix}${pad(i)}`);

function setup(options: { mode?: "enforce" | "report"; users?: FakeUsers } = {}) {
  let at = Date.parse("2026-12-31T12:00:00Z");
  const now = () => at;
  const store = new FakeStore(now);
  const users = new Users();
  const reads = { followerPaths: 0, followingDocs: 0 };
  const follows = (uid: string) =>
    [...store.docs.keys()].filter((k) => k.startsWith(`users/${uid}/follows/`)).sort(order);

  const followerQueries: FollowerQueries = {
    async followerPaths(key, after, limit) {
      const paths = [...store.docs.entries()]
        .filter(([path, d]) => path.split("/").at(-2) === "follows" && d.key === key)
        .map(([path]) => path)
        .sort(order)
        .filter((path) => after === null || order(path, after) > 0)
        .slice(0, limit);
      reads.followerPaths += paths.length;
      return paths;
    },
  };
  const queries: DocQueries = {
    async ids(collection, limit, where = {}) {
      return [...store.docs.entries()]
        .filter(([path, d]) => path.startsWith(`${collection}/`) && Object.entries(where).every(([k, v]) => d[k] === v))
        .map(([path]) => path.slice(collection.length + 1))
        .slice(0, limit);
    },
    async fields(collection, _fields, limit, where = {}, after) {
      const out = [...store.docs.entries()]
        .filter(([path, d]) => path.startsWith(`${collection}/`) && Object.entries(where).every(([k, v]) => d[k] === v))
        .map(([path, data]) => ({ id: path.slice(collection.length + 1), data }))
        .sort((a, b) => order(a.id, b.id))
        .filter((d) => after === undefined || order(d.id, after) > 0)
        .slice(0, limit);
      reads.followingDocs += out.length;
      return out;
    },
  };
  const repo = {
    async followedUsers(uid: string) {
      return follows(uid)
        .map((k) => store.doc(k)!)
        .filter((d) => d.type === "user")
        .slice(0, 300)
        .map((d) => String(d.targetId));
    },
    async followsPerson(uid: string, other: string) {
      return store.doc(`users/${uid}/follows/user_${other}`) != null;
    },
    async profiles(ids: string[]) {
      return new Map(ids.filter((id) => store.doc(`profiles/${id}`)).map((id) => [id, store.doc(`profiles/${id}`)!] as const));
    },
    async privateDetails() {
      return null;
    },
    async postsBy() {
      return [];
    },
    async post() {
      return null;
    },
  } as unknown as MeRepository;

  const app = buildApp({
    store,
    queries,
    verifier: new FakeVerifier(),
    users: options.users ?? users,
    teams: new FakeTeamRepository(),
    now,
    accountGateMode: options.mode ?? "enforce",
    me: { repo, imageUrl: (p) => p, followers: followerQueries },
  });

  const person = (uid: string, data: Data = {}) => store.put(`profiles/${uid}`, { name: `Name ${uid}`, username: `u_${uid}`, ...data });
  const people = (ids: string[], data: Data = {}) => ids.forEach((id) => person(id, data));
  const follow = (from: string, to: string) => store.put(`users/${from}/follows/user_${to}`, { key: `user_${to}`, type: "user", targetId: to });
  const unfollow = (from: string, to: string) => store.docs.delete(`users/${from}/follows/user_${to}`);
  const block = (a: string, b: string) => {
    store.put(`users/${a}/blocks/${b}`, { mine: true });
    store.put(`users/${b}/blocks/${a}`, { mine: false });
  };
  const request = (owner: string, from: string) => store.put(`profiles/${owner}/followRequests/${from}`, { createdAt: new Date(at) });
  const get = (url: string, uid: string | null = "me") =>
    app.inject({ method: "GET", url, headers: uid ? { authorization: `Bearer token:${uid}` } : {} });
  const list = async (kind: "followers" | "following", of: string, query = "", as = "me") => {
    const res = await get(`/v1/players/${of}/${kind}${query}`, as);
    expect(res.statusCode, res.body).toBe(200);
    return res.json() as FollowListPage;
  };
  const followedBy = async (of: string, as = "me") => {
    const res = await get(`/v1/players/${of}/followed-by`, as);
    expect(res.statusCode, res.body).toBe(200);
    return res.json() as FollowedBy;
  };
  /** Every page of a list, following `next`. */
  const all = async (kind: "followers" | "following", of: string, as = "me") => {
    const pages: FollowListPage[] = [];
    let next: string | null = null;
    do {
      const page: FollowListPage = await list(kind, of, next ? `?after=${next}` : "", as);
      pages.push(page);
      next = page.next;
    } while (next && pages.length < 30);
    return pages;
  };
  return {
    store, users, reads, app, person, people, follow, unfollow, block, request, get, list, followedBy, all,
    wait: (ms: number) => (at += ms),
  };
}

const ids = (p: FollowPerson[]) => p.map((x) => x.uid);
const kinds = ["followers", "following"] as const;
const paths = ["followers", "following", "followed-by"] as const;

let t: ReturnType<typeof setup>;
/** me, a player `star`, `ann` who follows star and is followed by star, and `bob` whom me follows and who follows star. */
beforeEach(() => {
  t = setup();
  t.people(["me", "star", "ann", "bob"]);
  t.follow("ann", "star");
  t.follow("star", "ann");
  t.follow("bob", "star");
  t.follow("me", "bob");
});

describe("who sees what", () => {
  it("opens a public player's lists to any signed-in member", async () => {
    const followers = await t.list("followers", "star");
    expect(ids(followers.mutual)).toEqual(["bob"]);
    expect(followers.mutualCount).toBe(1);
    expect(ids(followers.people)).toEqual(["ann"]);
    expect(followers.next).toBeNull();
    const following = await t.list("following", "star");
    expect(ids(following.people)).toEqual(["ann"]);
    expect(following.mutual).toEqual([]);
    expect(await t.followedBy("star")).toMatchObject({ count: 1, people: [{ uid: "bob", relation: "following" }] });
  });

  it("answers only a person's card", async () => {
    t.person("ann", { private: true, bio: "secret", hometown: "x", teams: [{ id: "t" }], photoUrl: "https://evil.test/x.png" });
    const [ann] = (await t.list("followers", "star")).people;
    expect(ann).toEqual({ uid: "ann", name: "Name ann", username: "u_ann", photoUrl: null, private: true, relation: "none" });
  });

  it("uses the live profile, not the copy on the follow", async () => {
    t.store.put("users/star/follows/user_ann", { key: "user_ann", type: "user", targetId: "ann", name: "Old name", photoUrl: "https://old.test" });
    t.person("ann", { name: "New name", photoUrl: "https://lh3.googleusercontent.com/a/x" });
    const [ann] = (await t.list("following", "star")).people;
    expect(ann).toMatchObject({ name: "New name", photoUrl: "https://lh3.googleusercontent.com/a/x" });
  });

  it("falls back to the username, then Player, for a missing name", async () => {
    t.store.put("profiles/ann", { username: "annie" });
    expect((await t.list("followers", "star")).people[0]).toMatchObject({ name: "@annie", username: "annie" });
    t.store.put("profiles/ann", {});
    expect((await t.list("followers", "star")).people[0]).toMatchObject({ name: "Player", username: null });
  });

  it("refuses a private player's lists to a stranger, with no names or counts, but answers followed-by", async () => {
    t.person("star", { private: true });
    for (const kind of kinds) {
      for (const query of ["", "?after=ann", "?q=Name", "?after=bad%20one"]) {
        const res = await t.get(`/v1/players/star/${kind}${query}`);
        expect(res.statusCode).toBe(403);
        expect(res.json()).toEqual({ error: { code: "permission_denied", message: "This profile is private." } });
        expect(res.headers["cache-control"]).toBe("private, no-store");
      }
    }
    expect(t.reads).toEqual({ followerPaths: 0, followingDocs: 0 });
    expect(await t.followedBy("star")).toMatchObject({ count: 1, people: [{ uid: "bob" }] });
  });

  it("counts a private player's posts, up to 50, and says nothing else about them", async () => {
    t.person("star", { private: true });
    expect((await t.followedBy("star")).posts).toBe(0);
    t.store.put("posts/p1", { authorId: "star", text: "secret words", private: true });
    t.store.put("posts/p2", { authorId: "bob", text: "someone else's" });
    const res = await t.get("/v1/players/star/followed-by");
    expect(res.json().posts).toBe(1);
    expect(res.body).not.toContain("secret");
    for (let i = 0; i < 60; i++) t.store.put(`posts/more${i}`, { authorId: "star" });
    expect((await t.followedBy("star")).posts).toBe(50);
    t.person("star");
    expect((await t.followedBy("star")).posts).toBeNull();
    t.person("star", { private: true });
    t.block("star", "me");
    t.wait(61_000); // block answers are kept a minute
    expect((await t.get("/v1/players/star/followed-by")).statusCode).toBe(404);
  });

  it("opens them to an approved follower who follows more people than one read covers", async () => {
    t.person("star", { private: true });
    const many = fans(300, "aaa");
    for (const u of many) t.follow("me", u);
    t.follow("me", "star");
    expect((await t.get("/v1/players/star/followers")).statusCode).toBe(200);
    t.unfollow("me", "star");
    expect((await t.get("/v1/players/star/followers")).statusCode).toBe(403);
  });

  it("answers only complete accounts when the gate is enforced, and only logs the rest in report mode", async () => {
    const as = (token: string, on: ReturnType<typeof setup>, path: string) =>
      on.app.inject({ method: "GET", url: `/v1/players/star/${path}`, headers: { authorization: `Bearer ${token}:me` } });
    const report = setup({ mode: "report" });
    report.person("star");
    for (const path of paths) {
      for (const token of ["unverified", "noage", "noterms", "oldterms", "bare"]) {
        const res = await as(token, t, path);
        expect(res.statusCode).toBe(403);
        expect(res.json().error.code).toBe("account_incomplete");
        expect((await as(token, report, path)).statusCode).toBe(200);
      }
      expect((await as("token", t, path)).statusCode).toBe(200);
    }
  });

  it("keeps the lists of an account the adult-only gate hides, but not from itself", async () => {
    t.users.minors.add("star");
    for (const path of paths) {
      expect((await t.get(`/v1/players/star/${path}`)).statusCode).toBe(404);
      expect((await t.get(`/v1/players/star/${path}`, "star")).statusCode).toBe(200);
    }
  });

  it("refuses ids Firestore reserves", async () => {
    for (const path of paths) expect((await t.get(`/v1/players/__x__/${path}`)).statusCode).toBe(404);
    expect((await t.get("/v1/players/star/followers?after=__x__")).statusCode).toBe(400);
  });

  it("refuses them with a follow request still pending", async () => {
    t.person("star", { private: true });
    t.request("star", "me");
    for (const kind of kinds) expect((await t.get(`/v1/players/star/${kind}`)).statusCode).toBe(403);
  });

  it("opens a private player's lists to an approved follower, and to the player", async () => {
    t.person("star", { private: true });
    t.follow("me", "star");
    expect(ids((await t.list("followers", "star")).people)).toEqual(["ann", "me"]);
    expect((await t.list("followers", "star")).people[1]!.relation).toBe("self");
    expect(ids((await t.list("following", "star")).people)).toEqual(["ann"]);
    expect(ids((await t.list("followers", "star", "", "star")).mutual)).toEqual(["ann"]);
    expect(ids((await t.list("following", "star", "", "star")).people)).toEqual(["ann"]);
  });

  it("goes by the same answer as the player's page", async () => {
    for (const [isPrivate, follows] of [[false, false], [false, true], [true, false], [true, true]] as const) {
      t.person("star", { private: isPrivate });
      if (follows) t.follow("me", "star");
      else t.unfollow("me", "star");
      const page = (await t.get("/v1/players/star")).json() as { locked: boolean };
      for (const kind of kinds) expect((await t.get(`/v1/players/star/${kind}`)).statusCode).toBe(page.locked ? 403 : 200);
    }
  });

  it("closes the lists at once when the profile turns private or the follower is removed", async () => {
    await t.list("followers", "star");
    t.person("star", { private: true });
    expect((await t.get("/v1/players/star/followers")).statusCode).toBe(403);
    t.follow("me", "star");
    await t.list("followers", "star");
    t.unfollow("me", "star");
    expect((await t.get("/v1/players/star/followers")).statusCode).toBe(403);
  });

  it.each([["me", "star"], ["star", "me"]])("answers 404 when %s blocked %s, public or private, as for no player", async (a, b) => {
    t.block(a, b);
    for (const isPrivate of [false, true]) {
      t.person("star", { private: isPrivate });
      for (const path of paths) {
        const res = await t.get(`/v1/players/star/${path}`);
        expect(res.statusCode).toBe(404);
        expect(res.json()).toEqual({ error: { code: "not_found", message: "No such player." } });
        expect(res.body).toBe((await t.get(`/v1/players/nobody/${path}`)).body);
      }
    }
  });

  it("answers 404 for a player with no profile, even with follows left behind, and for an unsafe id", async () => {
    t.store.docs.delete("profiles/star");
    for (const path of paths) {
      for (const id of ["star", "a%2Fb", "..%2Fme", "a%20b"]) {
        const res = await t.get(`/v1/players/${id}/${path}`);
        expect(res.statusCode, `${id} ${path}`).toBe(404);
        expect(res.json().error.message).toBe("No such player.");
      }
    }
  });

  it("answers nothing to someone signed out", async () => {
    for (const path of paths) expect((await t.get(`/v1/players/star/${path}`, null)).statusCode).toBe(401);
  });

  it("is never stored by a cache", async () => {
    for (const path of paths) expect((await t.get(`/v1/players/star/${path}`)).headers["cache-control"]).toBe("private, no-store");
  });

  it("lists people only, not teams or tournaments followed", async () => {
    t.store.put("users/star/follows/team_t1", { key: "team_t1", type: "team", targetId: "t1" });
    t.store.put("users/star/follows/tournament_h_x", { key: "tournament_h_x", type: "tournament", targetId: "h_x" });
    expect(ids((await t.list("following", "star")).people)).toEqual(["ann"]);
  });

  it("ignores a follows document that isn't a member's follow of this player", async () => {
    t.people(["eve", "mallory"]);
    t.store.put("users/eve/follows/other", { key: "user_star", type: "user", targetId: "star" });
    t.store.put("teams/t1/follows/user_star", { key: "user_star" });
    t.store.put("users/mallory/x/y/follows/user_star", { key: "user_star" });
    const page = await t.list("followers", "star");
    expect(ids([...page.mutual, ...page.people]).sort()).toEqual(["ann", "bob"]);
    t.store.put("users/star/follows/odd", { key: "user_eve", type: "user", targetId: "eve" });
    expect(ids((await t.list("following", "star")).people)).toEqual(["ann"]);
  });
});

describe("the people the viewer follows", () => {
  beforeEach(() => {
    t.people(["cal", "dee"], {});
    t.person("cal", { name: "Aaron" });
    t.person("bob", { name: "Zed" });
    for (const u of ["cal", "dee"]) {
      t.follow(u, "star");
      t.follow("star", u);
    }
    t.follow("me", "cal");
    t.follow("me", "ann");
    t.follow("star", "bob");
  });

  it("come first, by name, and are not repeated", async () => {
    for (const kind of kinds) {
      const page = await t.list(kind, "star");
      expect(ids(page.mutual)).toEqual(["cal", "ann", "bob"]);
      expect(page.mutualCount).toBe(3);
      expect(page.mutual.every((p) => p.relation === "following")).toBe(true);
      expect(ids(page.people)).toEqual(["dee"]);
    }
  });

  it("on the viewer's own Followers are the ones who follow each other", async () => {
    for (const u of ["ann", "bob", "dee"]) t.follow(u, "me");
    const page = await t.list("followers", "me");
    expect(ids(page.mutual)).toEqual(["ann", "bob"]);
    expect(ids(page.people)).toEqual(["dee"]);
  });

  it("are not split out on the viewer's own Following", async () => {
    const page = await t.list("following", "me");
    expect(page).toMatchObject({ mutual: [], mutualCount: 0, next: null });
    expect(ids(page.people)).toEqual(["ann", "bob", "cal"]);
    expect(page.people.every((p) => p.relation === "following")).toBe(true);
  });

  it("shows requested, following, self and none as they are now", async () => {
    t.follow("me", "star");
    t.person("dee", { private: true });
    t.request("dee", "me");
    const rows = async () => Object.fromEntries((await t.list("followers", "star")).people.map((p) => [p.uid, p.relation]));
    expect(await rows()).toEqual({ me: "self", dee: "requested" });
    t.store.docs.delete("profiles/dee/followRequests/me");
    expect(await rows()).toEqual({ me: "self", dee: "none" });
  });

  it("past the first 300 follows stay under everyone else, as following", async () => {
    const many = fans(305);
    t.people(many);
    for (const u of many) t.follow("me", u);
    t.follow(many[304]!, "star");
    t.follow(many[0]!, "star");
    const pages = await t.all("followers", "star");
    expect(ids(pages[0]!.mutual)).toContain("fan000");
    expect(pages[0]!.people.find((p) => p.uid === "fan304")).toMatchObject({ relation: "following" });
  });
});

describe("people left out", () => {
  const hidden = ["gone", "iblocked", "blockedme", "minor"];
  beforeEach(() => {
    t.people(["iblocked", "blockedme", "minor"]);
    for (const u of hidden) {
      t.follow(u, "star");
      t.follow("star", u);
      t.follow("me", u);
    }
    // Strangers to me too, so both groups are filtered.
    t.people(["s_blocked", "s_minor"]);
    for (const u of ["s_gone", "s_blocked", "s_minor"]) {
      t.follow(u, "star");
      t.follow("star", u);
    }
    t.block("me", "iblocked");
    t.block("blockedme", "me");
    t.block("me", "s_blocked");
    t.users.minors.add("minor").add("s_minor");
  });

  it("never appear or count in a list, a search or followed-by", async () => {
    for (const kind of kinds) {
      const page = await t.list(kind, "star");
      expect(ids(page.people)).toEqual(["ann"]);
      expect(ids(page.mutual)).toEqual(kind === "followers" ? ["bob"] : []);
      expect(page.mutualCount).toBe(page.mutual.length);
      expect(page.next).toBeNull();
      expect((await t.list(kind, "star", "?q=Name")).people.map((p) => p.uid).filter((u) => u !== "bob")).toEqual(["ann"]);
      for (const q of ["iblocked", "blockedme", "minor", "gone"]) expect((await t.list(kind, "star", `?q=${q}`)).people).toEqual([]);
    }
    expect(await t.followedBy("star")).toMatchObject({ count: 1, people: [{ uid: "bob" }] });
  });

  it("includes people not confirmed as adults in report mode too", async () => {
    const report = setup({ mode: "report" });
    report.people(["me", "star", "kid", "ann"]);
    for (const u of ["kid", "ann"]) report.follow(u, "star");
    report.follow("me", "kid");
    report.users.minors.add("kid");
    const page = await report.list("followers", "star");
    expect([ids(page.mutual), ids(page.people)]).toEqual([[], ["ann"]]);
    expect(await report.followedBy("star")).toEqual({ people: [], count: 0, posts: null });
  });

  it("answers an error, never a name, when the lookup fails in enforce mode", async () => {
    t.users.broken = true;
    for (const path of [...paths, "followers?q=Name"]) {
      const res = await t.get(`/v1/players/star/${path}`);
      expect(res.statusCode).toBe(500);
      expect(res.json()).toEqual({ error: { code: "internal", message: "Something went wrong. Try again." } });
    }
  });

  it.each([
    ["the lookup fails (report)", () => setup({ mode: "report" }), true],
    ["there is no lookup", () => setup({ users: new FakeUsers() }), false],
  ])("is everyone when %s", async (_, make, broken) => {
    const s = make();
    s.people(["me", "star", "ann"]);
    s.follow("ann", "star");
    s.follow("star", "ann");
    s.follow("me", "ann");
    s.users.broken = broken;
    for (const kind of kinds) {
      expect(await s.list(kind, "star")).toEqual({ mutual: [], mutualCount: 0, people: [], next: null });
      expect((await s.list(kind, "star", "?q=Name")).people).toEqual([]);
    }
    expect(await s.followedBy("star")).toEqual({ people: [], count: 0, posts: null });
  });
});

describe("pages", () => {
  /** [n] followers of star who star follows back, so both lists hold them; `ann` and `bob` are taken out. */
  function crowd(n: number) {
    const crowd = fans(n);
    t.people(crowd);
    for (const u of crowd) {
      t.follow(u, "star");
      t.follow("star", u);
    }
    for (const u of ["ann", "bob"]) {
      t.unfollow(u, "star");
      t.unfollow("star", u);
    }
    return crowd;
  }
  const leaveOut = (uids: string[]) => uids.forEach((u) => t.block("me", u));

  it.each(kinds)("gives %s 50 at a time, everyone once", async (kind) => {
    const list = crowd(130);
    const pages = await t.all(kind, "star");
    expect(pages.map((p) => p.people.length)).toEqual([50, 50, 30]);
    expect(pages.map((p) => p.next)).toEqual(["fan049", "fan099", null]);
    expect(pages.flatMap((p) => ids(p.people))).toEqual(list);
  });

  it.each(kinds)("never repeats a followed person on a later page of %s", async (kind) => {
    const list = crowd(130);
    const followed = ["fan010", "fan060", "fan120"];
    for (const u of followed) t.follow("me", u);
    const pages = await t.all(kind, "star");
    expect(ids(pages[0]!.mutual)).toEqual(followed);
    expect(pages.slice(1).every((p) => p.mutual.length === 0 && p.mutualCount === 0)).toBe(true);
    const shown = pages.flatMap((p) => ids(p.people));
    expect(shown).toEqual(list.filter((u) => !followed.includes(u)));
  });

  it.each(kinds)("fills a page of %s when many are left out, and never points at one", async (kind) => {
    const list = crowd(220);
    const out = list.filter((_, i) => i % 2 === 0);
    leaveOut(out);
    const pages = await t.all(kind, "star");
    expect(pages.map((p) => p.people.length)).toEqual([50, 50, 10]);
    expect(pages.flatMap((p) => ids(p.people))).toEqual(list.filter((_, i) => i % 2 === 1));
    for (const p of pages) if (p.next) expect(out).not.toContain(p.next);
  });

  it.each(kinds)("ends %s after a full page when only left-out people remain", async (kind) => {
    const list = crowd(120);
    leaveOut(list.slice(50));
    const page = await t.list(kind, "star");
    expect(page.people).toHaveLength(50);
    expect(page.next).toBeNull();
  });

  it.each(kinds)("points past left-out people at the page break of %s", async (kind) => {
    crowd(60);
    leaveOut(["fan049", "fan050"]);
    const page = await t.list(kind, "star");
    expect(page.next).toBe("fan051");
    expect(ids((await t.list(kind, "star", `?after=${page.next}`)).people)).toEqual(fans(60).slice(52));
  });

  it.each(kinds)("reads at most 500 follows of %s a call and carries on from the last shown", async (kind) => {
    const list = crowd(620);
    leaveOut(list.slice(20, 480));
    const first = await t.list(kind, "star");
    expect(ids(first.people)).toEqual([...list.slice(0, 20), ...list.slice(480, 500)]);
    expect(first.next).toBe("fan499");
    expect(t.reads[kind === "followers" ? "followerPaths" : "followingDocs"]).toBe(500);
    const second = await t.list(kind, "star", `?after=${first.next}`);
    expect(ids(second.people)).toEqual(list.slice(500, 550));
  });

  it.each(kinds)("says nothing when the next 500 of %s are all left out", async (kind) => {
    const list = crowd(520);
    leaveOut(list.slice(0, 500));
    expect(await t.list(kind, "star")).toEqual({ mutual: [], mutualCount: 0, people: [], next: null });
  });

  it.each(kinds)("treats any `after` in %s as a place, revealing nothing", async (kind) => {
    crowd(10);
    leaveOut(["fan004"]);
    const after = async (cursor: string) => ids((await t.list(kind, "star", `?after=${cursor}`)).people);
    expect(await after("fan004")).toEqual(await after("fan004a"));
    expect(await after("fan004")).toEqual(fans(10).slice(5));
    expect(await after("zzz")).toEqual([]);
  });

  it.each(kinds)("refuses a bad cursor or an unknown parameter for %s", async (kind) => {
    for (const q of ["?after=", "?after=a%2Fb", "?after=a%20b", `?after=${"a".repeat(129)}`, "?after=a&after=b", "?before=1"]) {
      const res = await t.get(`/v1/players/star/${kind}${q}`);
      expect(res.statusCode, q).toBe(400);
      expect(res.json().error.code).toBe("invalid_argument");
    }
  });
});

describe("search", () => {
  beforeEach(() => {
    t.person("ann", { name: "Renée Dubois", username: "rdub" });
    t.person("bob", { name: "Bob Stone", username: "Flick_King" });
    t.follow("star", "bob");
  });
  const found = async (q: string, kind: "followers" | "following" = "followers") => {
    const page = await t.list(kind, "star", `?q=${encodeURIComponent(q)}`);
    expect(page).toMatchObject({ mutual: [], mutualCount: 0, next: null });
    return ids(page.people).sort();
  };

  it("matches part of a name or username, ignoring case and accents, followed people too", async () => {
    for (const kind of kinds) {
      expect(await found("renee", kind)).toEqual(["ann"]);
      expect(await found("RENÉE", kind)).toEqual(["ann"]);
      expect(await found("ubo", kind)).toEqual(["ann"]);
      expect(await found("flick", kind)).toEqual(["bob"]);
      expect(await found("  stone  ", kind)).toEqual(["bob"]);
      expect(await found("zz", kind)).toEqual([]);
    }
    expect((await t.list("followers", "star", "?q=stone")).people[0]!.relation).toBe("following");
  });

  it("needs 2 to 50 characters after trimming", async () => {
    for (const q of ["", "a", "  a  ", "x".repeat(51)]) {
      expect((await t.get(`/v1/players/star/followers?q=${encodeURIComponent(q)}`)).statusCode, q).toBe(400);
    }
    expect(await found("x".repeat(50))).toEqual([]);
    // Nothing left once accents are removed matches nobody, not everybody.
    expect(await found("\u0301\u0301")).toEqual([]);
  });

  it.each(kinds)("looks through at most 500 follows of %s", async (kind) => {
    const list = fans(520);
    t.people(list);
    t.person(list[490]!, { name: "Needle one" });
    t.person(list[510]!, { name: "Needle two" });
    for (const u of list) {
      t.follow(u, "star");
      t.follow("star", u);
    }
    // ann and bob come before every fan, so the 500 read end at fan497.
    expect(await found("needle", kind)).toEqual(["fan490"]);
    // At most 50 people answer a search.
    expect((await found("name fan", kind)).length).toBe(50);
  });
});

describe("followed by", () => {
  it("counts everyone and shows three, by name", async () => {
    const crew = ["e1", "e2", "e3", "e4", "e5"];
    crew.forEach((u, i) => {
      t.person(u, { name: `C${5 - i}` });
      t.follow("me", u);
      t.follow(u, "star");
    });
    t.unfollow("me", "bob");
    const got = await t.followedBy("star");
    expect(got.count).toBe(5);
    expect(ids(got.people)).toEqual(["e5", "e4", "e3"]);
  });

  it("is empty for the viewer's own page and for a player none of their follows follow", async () => {
    t.follow("bob", "me");
    expect(await t.followedBy("me")).toEqual({ people: [], count: 0, posts: null });
    expect(await t.followedBy("ann")).toEqual({ people: [], count: 0, posts: null });
  });

  it("reuses who follows for a minute, but checks who may be shown every time", async () => {
    t.people(["cal"]);
    t.follow("cal", "star");
    t.follow("me", "cal");
    expect((await t.followedBy("star")).count).toBe(2);
    t.store.docs.delete("profiles/cal");
    expect((await t.followedBy("star")).count).toBe(1);
    t.people(["dee"]);
    t.follow("dee", "star");
    t.follow("me", "dee");
    expect((await t.followedBy("star")).count).toBe(1);
    t.wait(61_000);
    expect((await t.followedBy("star")).count).toBe(2);
    t.block("me", "star");
    t.wait(61_000);
    expect((await t.get("/v1/players/star/followed-by")).statusCode).toBe(404);
  });

  it("reads the relation fresh", async () => {
    await t.followedBy("star");
    t.unfollow("me", "bob");
    expect((await t.followedBy("star")).people[0]!.relation).toBe("none");
  });

  it("is kept apart for each viewer", async () => {
    t.people(["you"]);
    expect((await t.followedBy("star")).count).toBe(1);
    expect((await t.followedBy("star", "you")).count).toBe(0);
  });
});

describe("limits", () => {
  const status = async (url: string, as = "me") => (await t.get(url, as)).statusCode;
  const times = async (n: number, url: string) => {
    for (let i = 0; i < n; i++) expect(await status(url)).toBe(200);
  };

  it("caps lists at 60 a minute across both, apart from searches and other members", async () => {
    await times(30, "/v1/players/star/followers");
    await times(30, "/v1/players/star/following");
    const res = await t.get("/v1/players/star/followers");
    expect(res.statusCode).toBe(429);
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(await status("/v1/players/star/following?q=ann")).toBe(200);
    t.people(["you"]);
    expect(await status("/v1/players/star/followers", "you")).toBe(200);
    t.wait(61_000);
    expect(await status("/v1/players/star/followers")).toBe(200);
  });

  it("caps searches at 20 a minute", async () => {
    await times(20, "/v1/players/star/followers?q=ann");
    expect(await status("/v1/players/star/following?q=ann")).toBe(429);
    expect(await status("/v1/players/star/following")).toBe(200);
  });

  it("caps followed-by at 120 a minute", async () => {
    await times(120, "/v1/players/star/followed-by");
    expect(await status("/v1/players/star/followed-by")).toBe(429);
  });
});
