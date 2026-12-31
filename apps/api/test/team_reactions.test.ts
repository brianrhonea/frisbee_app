// Slice 5 (contract sections 3.1 to 3.3): reactions on team posts and comments, the team post state,
// "my comment reactions", and who reacted on all four item paths, against FakeStore.
import { postReactionMax, reactorPageSize, teamPostStateLimit } from "@stall10/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { CursorCodec } from "../src/reactions/cursor.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.UTC(2026, 11, 9, 12);

class Users extends FakeUsers {
  minors = new Set<string>();
  async ageOkOf(uids: string[]) {
    return new Set(uids.filter((u) => !this.minors.has(u)));
  }
}

function setup() {
  const store = new FakeStore(() => now);
  const users = new Users();
  const app = buildApp({ verifier: new FakeVerifier(), users, teams: new FakeTeamRepository(), store, now: () => now, accountGateMode: "enforce" });
  const call = (method: "GET" | "PUT" | "DELETE", url: string, body?: object, uid: string | null = "me", kind = "token") =>
    app.inject({ method, url, ...(body && { payload: body }), headers: uid ? { authorization: `Bearer ${kind}:${uid}` } : {} });
  return { store, users, call };
}

let s: ReturnType<typeof setup>;
const doc = (path: string) => s.store.doc(path);
const P = "/v1/teams/t1/posts/tp";

beforeEach(() => {
  s = setup();
  // t1: an open team the caller "me" is on; "out" is a stranger.
  s.store.put("teams/t1", { name: "T1", kind: "team", memberIds: ["me", "pat"], members: { me: "player", pat: "owner" } });
  // Directory listings, as a real team has (the who-reacted list checks the host: S1).
  s.store.put("teamDirectory/t1", { name: "T1", kind: "team" });
  s.store.put("teamDirectory/tp1", { name: "closed", kind: "community", requiresApproval: true });
  s.store.put("teamDirectory/off", { name: "off", kind: "team", publicPage: false });
  s.store.put("teams/tp1", { name: "closed", kind: "community", requiresApproval: true, memberIds: ["pat"] });
  s.store.put("teams/off", { name: "off", kind: "team", publicPage: false, memberIds: ["pat"] });
  s.store.put("teams/t1/posts/tp", { title: "T", body: "B", public: true, authorId: "pat", authorName: "Pat", createdAt: new Date(now) });
  s.store.put("teams/t1/posts/inner", { title: "T", body: "B", public: false, authorId: "pat", createdAt: new Date(now) });
  s.store.put("teams/t1/posts/tp/comments/c1", { authorId: "pat", authorName: "Pat", body: "hi", createdAt: new Date(now) });
  s.store.put("teams/tp1/posts/pub", { title: "T", body: "B", public: true, authorId: "pat", createdAt: new Date(now) });
  s.store.put("teams/off/posts/pub", { title: "T", body: "B", public: true, authorId: "pat", createdAt: new Date(now) });
  s.store.put("teams/t1/posts/score", { title: "S", body: "", public: true, kind: "score", createdAt: new Date(now) });
  for (const u of ["me", "pat", "out", "sam"]) s.store.put(`profiles/${u}`, { name: u.toUpperCase() });
});

describe("PUT and DELETE …/teams/:teamId/posts/:postId/reaction", () => {
  it("a member reacts: document and totals together, no likedBy", async () => {
    const res = await s.call("PUT", `${P}/reaction`, { type: "fire" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ reaction: "fire", counts: { fire: 1 }, total: 1, top: ["fire"] });
    expect(doc("teams/t1/posts/tp/reactions/me")).toMatchObject({ uid: "me", type: "fire" });
    expect(doc("teams/t1/posts/tp")).toMatchObject({ reactionCounts: { fire: 1 }, reactionCount: 1 });
    expect(doc("teams/t1/posts/tp")).not.toHaveProperty("likedBy");
  });

  it("changes type once, repeats are no-ops, remove then remove again", async () => {
    await s.call("PUT", `${P}/reaction`, { type: "fire" });
    const changed = await s.call("PUT", `${P}/reaction`, { type: "love" });
    expect(changed.json()).toEqual({ reaction: "love", counts: { love: 1 }, total: 1, top: ["love"] });
    const before = structuredClone([doc("teams/t1/posts/tp"), doc("teams/t1/posts/tp/reactions/me")]);
    await s.call("PUT", `${P}/reaction`, { type: "love" });
    expect([doc("teams/t1/posts/tp"), doc("teams/t1/posts/tp/reactions/me")]).toEqual(before);
    expect((await s.call("DELETE", `${P}/reaction`)).json()).toEqual({ reaction: null, counts: {}, total: 0, top: [] });
    expect((await s.call("DELETE", `${P}/reaction`)).statusCode).toBe(200);
    expect(doc("teams/t1/posts/tp/reactions/me")).toBeUndefined();
  });

  it("counts several people", async () => {
    await s.call("PUT", `${P}/reaction`, { type: "like" });
    const res = await s.call("PUT", `${P}/reaction`, { type: "like" }, "out");
    expect(res.json()).toMatchObject({ total: 2, counts: { like: 2 } });
  });

  it("a stranger reacts to a public post of a team that shows a public page", async () => {
    expect((await s.call("PUT", `${P}/reaction`, { type: "clap" }, "out")).statusCode).toBe(200);
  });

  it("is a 404 for a non-public post, a private group's, a team with its public page off, a missing post or team", async () => {
    for (const url of ["/v1/teams/t1/posts/inner", "/v1/teams/tp1/posts/pub", "/v1/teams/off/posts/pub", "/v1/teams/t1/posts/none", "/v1/teams/nope/posts/tp"]) {
      expect((await s.call("PUT", `${url}/reaction`, { type: "like" }, "out")).statusCode).toBe(404);
      // A stranger with no reaction gets the same 404 on DELETE, with no totals (S3 narrowed, contract 8b).
      const del = await s.call("DELETE", `${url}/reaction`, undefined, "out");
      expect(del.statusCode).toBe(404);
      expect(JSON.stringify(del.json())).not.toMatch(/counts|total/);
    }
    // Members still see their team's non-public posts.
    expect((await s.call("PUT", "/v1/teams/t1/posts/inner/reaction", { type: "like" })).statusCode).toBe(200);
  });

  it("needs a sign-in, a valid type and a clean body", async () => {
    expect((await s.call("PUT", `${P}/reaction`, { type: "like" }, null)).statusCode).toBe(401);
    for (const body of [{}, { type: "angry" }, { type: "like", extra: 1 }, { type: 5 }]) {
      expect((await s.call("PUT", `${P}/reaction`, body)).statusCode).toBe(400);
    }
  });

  it("is refused for an account that hasn't finished sign-up (the account gate)", async () => {
    expect((await s.call("PUT", `${P}/reaction`, { type: "like" }, "me", "noterms")).statusCode).toBe(403);
    expect((await s.call("DELETE", `${P}/reaction`, undefined, "me", "noterms")).statusCode).toBe(403);
  });

  it("is refused to either side of a block to react, but taking a reaction back stays allowed (S3)", async () => {
    await s.call("PUT", `${P}/reaction`, { type: "like" });
    s.store.put("users/me/blocks/pat", { blockedAt: new Date(now) });
    expect((await s.call("PUT", `${P}/reaction`, { type: "fire" })).statusCode).toBe(403);
    expect((await s.call("DELETE", `${P}/reaction`)).statusCode).toBe(200);
    expect(doc("teams/t1/posts/tp/reactions/me")).toBeUndefined();
    expect(doc("teams/t1/posts/tp")).toMatchObject({ reactionCount: 0 });
    s.store.docs.delete("users/me/blocks/pat");
    s.store.put("users/pat/blocks/me", { blockedAt: new Date(now) });
    s.store.put("users/me/blocks/pat", { blockedAt: new Date(now) });
    expect((await s.call("PUT", `${P}/reaction`, { type: "like" })).statusCode).toBe(403);
  });

  it("taking a reaction back works after leaving the team, and 404s for a missing post (S3)", async () => {
    await s.call("PUT", "/v1/teams/t1/posts/inner/reaction", { type: "love" });
    s.store.put("teams/t1", { ...doc("teams/t1")!, memberIds: ["pat"], members: { pat: "owner" } });
    // No longer a member of a team whose post is not public: reacting is a 404, removing still works.
    expect((await s.call("PUT", "/v1/teams/t1/posts/inner/reaction", { type: "fire" })).statusCode).toBe(404);
    const del = await s.call("DELETE", "/v1/teams/t1/posts/inner/reaction");
    expect(del.statusCode).toBe(200);
    expect(del.json()).toMatchObject({ reaction: null, total: 0 });
    expect(doc("teams/t1/posts/inner/reactions/me")).toBeUndefined();
    expect(doc("teams/t1/posts/inner")).toMatchObject({ reactionCount: 0 });
    expect((await s.call("DELETE", "/v1/teams/t1/posts/none/reaction")).statusCode).toBe(404);
  });

  it("a muted account can't react but can take a reaction back", async () => {
    await s.call("PUT", `${P}/reaction`, { type: "like" });
    s.store.put("limits/me", { mutedUntil: new Date(now + 60_000) });
    const muted = await s.call("PUT", `${P}/reaction`, { type: "fire" });
    expect(muted.statusCode).not.toBe(200);
    expect(doc("teams/t1/posts/tp/reactions/me")).toMatchObject({ type: "like" });
    expect((await s.call("DELETE", `${P}/reaction`)).statusCode).toBe(200);
    s.store.put("limits/sam", { suspended: true });
    expect((await s.call("PUT", `${P}/reaction`, { type: "fire" }, "sam")).statusCode).not.toBe(200);
  });

  it("a score post (no author) can be reacted to", async () => {
    expect((await s.call("PUT", "/v1/teams/t1/posts/score/reaction", { type: "fire" })).statusCode).toBe(200);
    expect(doc("teams/t1/posts/score")).toMatchObject({ reactionCount: 1 });
  });

  it("stops at the cap for a new reactor, but lets one change or remove", async () => {
    s.store.put("teams/t1/posts/full", { title: "F", body: "", public: true, authorId: "pat", reactionCounts: { like: postReactionMax }, reactionCount: postReactionMax });
    const res = await s.call("PUT", "/v1/teams/t1/posts/full/reaction", { type: "like" });
    expect(res.statusCode).toBe(412);
    s.store.put("teams/t1/posts/full/reactions/me", { uid: "me", type: "like", createdAt: new Date(now) });
    expect((await s.call("PUT", "/v1/teams/t1/posts/full/reaction", { type: "love" })).statusCode).toBe(200);
    expect((await s.call("DELETE", "/v1/teams/t1/posts/full/reaction")).json().total).toBe(postReactionMax - 1);
  });

  it("two reactions at once are both counted", async () => {
    const [a, b] = await Promise.all([s.call("PUT", `${P}/reaction`, { type: "like" }, "me"), s.call("PUT", `${P}/reaction`, { type: "fire" }, "out")]);
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    expect(doc("teams/t1/posts/tp")).toMatchObject({ reactionCount: 2, reactionCounts: { like: 1, fire: 1 } });
  });
});

describe("team post comments: …/comments/:commentId/reaction", () => {
  const C = `${P}/comments/c1`;
  it("a member reacts and removes", async () => {
    const res = await s.call("PUT", `${C}/reaction`, { type: "haha" });
    expect(res.statusCode).toBe(200);
    expect(doc("teams/t1/posts/tp/comments/c1")).toMatchObject({ reactionCount: 1 });
    expect(doc("teams/t1/posts/tp/comments/c1")).not.toHaveProperty("likedBy");
    expect((await s.call("DELETE", `${C}/reaction`)).json()).toMatchObject({ reaction: null, total: 0 });
  });

  it("is members only: a stranger gets 404, even on a public post", async () => {
    expect((await s.call("PUT", `${C}/reaction`, { type: "like" }, "out")).statusCode).toBe(404);
    // No reaction of their own: the same 404 (S3 narrowed).
    expect((await s.call("DELETE", `${C}/reaction`, undefined, "out")).statusCode).toBe(404);
  });

  it("a member who leaves the team can still take their comment reaction back (S3); a missing comment is a 404", async () => {
    await s.call("PUT", `${C}/reaction`, { type: "like" });
    s.store.put("teams/t1", { ...doc("teams/t1")!, memberIds: ["pat"], members: { pat: "owner" } });
    expect((await s.call("PUT", `${C}/reaction`, { type: "fire" })).statusCode).toBe(404);
    expect((await s.call("DELETE", `${C}/reaction`)).statusCode).toBe(200);
    expect(doc("teams/t1/posts/tp/comments/c1/reactions/me")).toBeUndefined();
    expect(doc("teams/t1/posts/tp/comments/c1")).toMatchObject({ reactionCount: 0 });
    expect((await s.call("DELETE", `${P}/comments/none/reaction`)).statusCode).toBe(404);
  });

  it("404s a missing comment, post or team; refuses blocks and mutes; needs a sign-in", async () => {
    for (const url of [`${P}/comments/none`, "/v1/teams/t1/posts/none/comments/c1", "/v1/teams/nope/posts/tp/comments/c1"]) {
      expect((await s.call("PUT", `${url}/reaction`, { type: "like" })).statusCode).toBe(404);
    }
    expect((await s.call("PUT", `${C}/reaction`, { type: "like" }, null)).statusCode).toBe(401);
    expect((await s.call("PUT", `${C}/reaction`, { type: "nope" })).statusCode).toBe(400);
    s.store.put("users/me/blocks/pat", { blockedAt: new Date(now) });
    expect((await s.call("PUT", `${C}/reaction`, { type: "like" })).statusCode).toBe(403);
    // Blocked with no reaction of their own: refused like a PUT (S3 narrowed); with one, 200 (tested above).
    expect((await s.call("DELETE", `${C}/reaction`)).statusCode).toBe(403);
  });
});

describe("GET /v1/teams/posts/state", () => {
  it("gives my reaction and the totals, leaving out posts I can't see or that are gone", async () => {
    await s.call("PUT", `${P}/reaction`, { type: "fire" });
    await s.call("PUT", `${P}/reaction`, { type: "like" }, "out");
    const refs = "t1/tp,t1/inner,tp1/pub,off/pub,t1/none,nope/tp";
    const res = await s.call("GET", `/v1/teams/posts/state?refs=${refs}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.json()).toEqual({
      "t1/tp": { myReaction: "fire", reactions: { counts: { fire: 1, like: 1 }, total: 2, top: ["like", "fire"] }, canListReactors: true },
      "t1/inner": { myReaction: null, reactions: { counts: {}, total: 0, top: [] }, canListReactors: true },
    });
    const stranger = await s.call("GET", "/v1/teams/posts/state?refs=t1/tp,t1/inner", undefined, "out");
    expect(Object.keys(stranger.json())).toEqual(["t1/tp"]);
    expect(stranger.json()["t1/tp"].myReaction).toBe("like");
  });

  it("canListReactors follows the who-reacted rule: members always, strangers not on youth, private-host or drafted-league teams", async () => {
    const hosts: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
      ["youthy", { name: "Y", kind: "team", level: "youth", memberIds: ["pat", "me"] }, { name: "Y", kind: "team", level: "youth" }],
      ["odd", { name: "O", kind: "team", memberIds: ["pat", "me"] }, { name: "O", kind: "community", requiresApproval: false }],
      ["league_x1", { name: "L", kind: "team", memberIds: ["pat", "me"] }, { name: "L", kind: "team" }],
      ["adult", { name: "A", kind: "team", memberIds: ["pat", "me"] }, { name: "A", kind: "team" }],
    ];
    for (const [id, team, listing] of hosts) {
      s.store.put(`teams/${id}`, team);
      s.store.put(`teamDirectory/${id}`, listing);
      s.store.put(`teams/${id}/posts/pub`, { title: "T", body: "B", public: true, authorId: "pat", createdAt: new Date(now) });
    }
    const refs = "youthy/pub,odd/pub,league_x1/pub,adult/pub,t1/inner";
    const stranger = (await s.call("GET", `/v1/teams/posts/state?refs=${refs}`, undefined, "out")).json();
    expect(Object.fromEntries(Object.entries(stranger).map(([k, v]) => [k, (v as { canListReactors: boolean }).canListReactors]))).toEqual({
      "youthy/pub": false,
      "odd/pub": false,
      "league_x1/pub": false,
      "adult/pub": true,
    }); // t1/inner is members-only: left out
    const member = (await s.call("GET", `/v1/teams/posts/state?refs=${refs}`)).json();
    for (const k of ["youthy/pub", "odd/pub", "league_x1/pub", "adult/pub", "t1/inner"]) expect(member[k].canListReactors).toBe(true);
    // A team with no directory listing counts as private for a stranger, as the list route does.
    s.store.put("teams/nolist", { name: "N", kind: "team", memberIds: ["pat"] });
    s.store.put("teams/nolist/posts/pub", { title: "T", body: "B", public: true, authorId: "pat", createdAt: new Date(now) });
    const nolist = (await s.call("GET", "/v1/teams/posts/state?refs=nolist/pub", undefined, "out")).json();
    expect(nolist["nolist/pub"].canListReactors).toBe(false);
    expect((await s.call("GET", "/v1/teams/nolist/posts/pub/reactions", undefined, "out")).statusCode).toBe(404);
  });

  it("ignores malformed refs, takes none, and caps at 50", async () => {
    expect((await s.call("GET", "/v1/teams/posts/state?refs=bad,a/b/c,/")).json()).toEqual({});
    expect((await s.call("GET", "/v1/teams/posts/state")).json()).toEqual({});
    const many = Array.from({ length: teamPostStateLimit + 1 }, (_, i) => `t1/p${i}`).join(",");
    expect((await s.call("GET", `/v1/teams/posts/state?refs=${many}`)).statusCode).toBe(400);
    expect((await s.call("GET", "/v1/teams/posts/state?refs=t1/tp", undefined, null)).statusCode).toBe(401);
  });
});

describe("GET …/comments/reactions/mine", () => {
  it("team: only comments I reacted to, members only", async () => {
    s.store.put("teams/t1/posts/tp/comments/c2", { authorId: "pat", body: "x" });
    await s.call("PUT", `${P}/comments/c1/reaction`, { type: "clap" });
    await s.call("PUT", `${P}/comments/c2/reaction`, { type: "like" }, "pat");
    const res = await s.call("GET", `${P}/comments/reactions/mine`);
    expect(res.json()).toEqual({ c1: "clap" });
    expect((await s.call("GET", `${P}/comments/reactions/mine`, undefined, "out")).statusCode).toBe(404);
    expect((await s.call("GET", "/v1/teams/t1/posts/none/comments/reactions/mine")).statusCode).toBe(404);
  });

  it("player post: my reaction (a stale likedBy is ignored), others' and unreacted left out; a private post is a 404", async () => {
    s.store.put("posts/pp", { authorId: "pat", body: "b", private: false });
    s.store.put("posts/pp/comments/a", { authorId: "pat", body: "1" });
    s.store.put("posts/pp/comments/b", { authorId: "pat", body: "2", likedBy: ["me"] });
    s.store.put("posts/pp/comments/c", { authorId: "pat", body: "3" });
    s.store.put("posts/pp/comments/d", { authorId: "pat", body: "4" });
    await s.call("PUT", "/v1/posts/pp/comments/a/reaction", { type: "fire" });
    await s.call("PUT", "/v1/posts/pp/comments/c/reaction", { type: "fire" }, "sam");
    expect((await s.call("GET", "/v1/posts/pp/comments/reactions/mine")).json()).toEqual({ a: "fire" });
    s.store.put("posts/hush", { authorId: "pat", body: "b", private: true });
    expect((await s.call("GET", "/v1/posts/hush/comments/reactions/mine", undefined, "out")).statusCode).toBe(404);
    expect((await s.call("GET", "/v1/posts/none/comments/reactions/mine")).statusCode).toBe(404);
  });
});

/** n reaction documents by distinct people, all with one createdAt (as a backfill stamps them) unless [at] is given. */
function seed(parent: string, n: number, opts: { type?: string; at?: (i: number) => Date } = {}) {
  for (let i = 0; i < n; i++) {
    const uid = `u${String(i).padStart(3, "0")}`;
    s.store.put(`profiles/${uid}`, { name: `User ${i}`, photoUrl: "https://evil.test/x.png" });
    s.store.put(`${parent}/reactions/${uid}`, { uid, type: opts.type ?? "like", createdAt: opts.at ? opts.at(i) : new Date(now - 5000) });
  }
}

describe("who reacted: GET …/reactions", () => {
  const url = (path: string, q = "") => `${path}/reactions${q}`;

  it("pages newest first, 50 at a time, with a cursor that survives identical timestamps", async () => {
    seed("teams/t1/posts/tp", 120);
    const seen: string[] = [];
    let after: string | null = null;
    let pages = 0;
    do {
      const res = await s.call("GET", url(P, after ? `?after=${after}` : ""));
      expect(res.statusCode).toBe(200);
      const page = res.json() as { reactors: Array<{ uid: string }>; next: string | null };
      expect(page.reactors.length).toBeLessThanOrEqual(reactorPageSize);
      seen.push(...page.reactors.map((r) => r.uid));
      after = page.next;
      pages++;
    } while (after && pages < 10);
    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(120);
    expect(seen).toHaveLength(120);
  });

  it("newest first by time", async () => {
    seed("teams/t1/posts/tp", 3, { at: (i) => new Date(now - (3 - i) * 1000) });
    const page = (await s.call("GET", url(P))).json();
    expect(page.reactors.map((r: { uid: string }) => r.uid)).toEqual(["u002", "u001", "u000"]);
    expect(page.next).toBeNull();
  });

  it("filters by type, and carries each reactor's type and name, but no email or untrusted photo", async () => {
    seed("teams/t1/posts/tp", 2, { type: "fire" });
    s.store.put("teams/t1/posts/tp/reactions/me", { uid: "me", type: "love", createdAt: new Date(now) });
    const all = (await s.call("GET", url(P))).json();
    expect(all.reactors[0]).toEqual({ uid: "me", name: "ME", type: "love" });
    const fire = (await s.call("GET", url(P, "?type=fire"))).json();
    expect(fire.reactors.map((r: { type: string }) => r.type)).toEqual(["fire", "fire"]);
    expect(JSON.stringify(fire)).not.toContain("evil.test");
    expect(JSON.stringify(fire)).not.toContain("@");
  });

  it("HF1 L1: blocked either way with the item's author, the list is the same 404 as a deleted item (team post, team comment, player post, player comment)", async () => {
    s.store.put("posts/pp", { authorId: "pat", body: "b", private: false });
    s.store.put("posts/pp/comments/pc", { authorId: "sam", body: "c" });
    s.store.put("teams/t1", { ...doc("teams/t1")!, memberIds: ["me", "pat", "out", "bob"], members: { me: "player", pat: "owner", out: "player", bob: "player" } });
    for (const u of ["bob"]) s.store.put(`profiles/${u}`, { name: u });
    seed("teams/t1/posts/tp", 2);
    seed("teams/t1/posts/tp/comments/c1", 2);
    seed("posts/pp", 2);
    seed("posts/pp/comments/pc", 2);
    const urls = [url(P), url(`${P}/comments/c1`), "/v1/posts/pp/reactions", "/v1/posts/pp/comments/pc/reactions"];
    // Not blocked: the lists open.
    for (const u of urls) expect((await s.call("GET", u, undefined, "out")).statusCode, u).toBe(200);
    // The caller blocked the author (the record is "mine"), and the author blocked the caller (stored under the caller too).
    s.store.put("users/me/blocks/pat", { mine: true, blockedAt: new Date(now) });
    s.store.put("users/bob/blocks/pat", { mine: false, blockedAt: new Date(now) });
    for (const uid of ["me", "bob"]) {
      for (const u of urls) {
        const res = await s.call("GET", u, undefined, uid);
        expect(res.statusCode, `${uid} ${u}`).toBe(404);
        expect(JSON.stringify(res.json())).not.toContain("reactors");
      }
    }
    // A comment's list is also closed when only the comment's author is blocked (sam wrote the player comment).
    s.store.put("users/zed/blocks/sam", { mine: true, blockedAt: new Date(now) });
    expect((await s.call("GET", "/v1/posts/pp/comments/pc/reactions", undefined, "zed")).statusCode).toBe(404);
    expect((await s.call("GET", "/v1/posts/pp/reactions", undefined, "zed")).statusCode).toBe(200);
  });

  it("leaves out blocked (either way), deleted and age-hidden people", async () => {
    seed("teams/t1/posts/tp", 5);
    s.store.put("users/me/blocks/u000", { blockedAt: new Date(now) });
    s.store.put("users/u001/blocks/me", { blockedAt: new Date(now) });
    s.store.put("users/me/blocks/u001", { blockedAt: new Date(now) });
    s.store.docs.delete("profiles/u002");
    s.users.minors.add("u003");
    const page = (await s.call("GET", url(P))).json();
    expect(page.reactors.map((r: { uid: string }) => r.uid)).toEqual(["u004"]);
  });

  it("gives next while the raw page is full even if filtering emptied it", async () => {
    seed("teams/t1/posts/tp", reactorPageSize + 3);
    for (let i = 3; i < reactorPageSize + 3; i++) s.store.docs.delete(`profiles/u${String(i).padStart(3, "0")}`);
    const first = (await s.call("GET", url(P))).json();
    expect(first.reactors).toEqual([]);
    expect(first.next).not.toBeNull();
    const second = (await s.call("GET", url(P, `?after=${first.next}`))).json();
    expect(second.reactors.length).toBeGreaterThan(0);
    expect(second.next).toBeNull();
  });

  it("rejects a bad type or cursor, unknown query keys, and needs a sign-in", async () => {
    expect((await s.call("GET", url(P, "?type=angry"))).statusCode).toBe(400);
    expect((await s.call("GET", url(P, "?after=%21%21"))).statusCode).toBe(400);
    expect((await s.call("GET", url(P, `?after=${Buffer.from("[1,2]").toString("base64url")}`))).statusCode).toBe(400);
    expect((await s.call("GET", url(P, "?x=1"))).statusCode).toBe(400);
    expect((await s.call("GET", url(P), undefined, null)).statusCode).toBe(401);
  });

  it("team post: 404 where the caller can't see the post; a stranger sees a public one's", async () => {
    seed("teams/t1/posts/inner", 1);
    seed("teams/tp1/posts/pub", 1);
    for (const path of ["/v1/teams/t1/posts/inner", "/v1/teams/tp1/posts/pub", "/v1/teams/t1/posts/none"]) {
      expect((await s.call("GET", url(path), undefined, "out")).statusCode).toBe(404);
    }
    seed("teams/t1/posts/tp", 1);
    expect((await s.call("GET", url(P), undefined, "out")).statusCode).toBe(200);
  });

  it("S1: a stranger gets 404 on who reacted for a youth, private-host or drafted-league team's public post, but can still react and see totals; a member gets 200", async () => {
    const hosts: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
      ["youthy", { name: "Y", kind: "team", level: "youth", memberIds: ["pat", "me"] }, { name: "Y", kind: "team", level: "youth" }],
      // A listing that disagrees with the team document about its kind is private (isPrivateHost).
      ["odd", { name: "O", kind: "team", memberIds: ["pat", "me"] }, { name: "O", kind: "community", requiresApproval: false }],
      ["league_x1", { name: "L", kind: "team", memberIds: ["pat", "me"] }, { name: "L", kind: "team" }],
      ["adult", { name: "A", kind: "team", memberIds: ["pat", "me"] }, { name: "A", kind: "team" }],
    ];
    for (const [id, team, listing] of hosts) {
      s.store.put(`teams/${id}`, team);
      s.store.put(`teamDirectory/${id}`, listing);
      s.store.put(`teams/${id}/posts/pub`, { title: "T", body: "B", public: true, authorId: "pat", createdAt: new Date(now) });
      seed(`teams/${id}/posts/pub`, 2);
    }
    for (const id of ["youthy", "odd", "league_x1"]) {
      // The stranger can react and see the totals ...
      expect((await s.call("PUT", `/v1/teams/${id}/posts/pub/reaction`, { type: "fire" }, "out")).statusCode).toBe(200);
      const states = (await s.call("GET", `/v1/teams/posts/state?refs=${id}/pub`, undefined, "out")).json();
      expect(states[`${id}/pub`]).toMatchObject({ myReaction: "fire", reactions: { total: 1 } });
      // ... but never the list of who reacted.
      expect((await s.call("GET", url(`/v1/teams/${id}/posts/pub`), undefined, "out")).statusCode).toBe(404);
      // A member gets it.
      expect((await s.call("GET", url(`/v1/teams/${id}/posts/pub`))).statusCode).toBe(200);
    }
    // An adult, open team: strangers see who reacted.
    expect((await s.call("GET", url("/v1/teams/adult/posts/pub"), undefined, "out")).statusCode).toBe(200);
    // A team with no directory listing is treated as private.
    s.store.docs.delete("teamDirectory/adult");
    expect((await s.call("GET", url("/v1/teams/adult/posts/pub"), undefined, "out")).statusCode).toBe(404);
  });

  it("team comment: members only", async () => {
    seed("teams/t1/posts/tp/comments/c1", 2);
    expect((await s.call("GET", url(`${P}/comments/c1`))).json().reactors).toHaveLength(2);
    expect((await s.call("GET", url(`${P}/comments/c1`), undefined, "out")).statusCode).toBe(404);
    expect((await s.call("GET", url(`${P}/comments/none`))).statusCode).toBe(404);
  });

  it("player post: a repost shows its original's reactors; a private profile's post is a 404 to strangers", async () => {
    s.store.put("posts/orig", { authorId: "pat", body: "b", private: false });
    s.store.put("posts/r_orig_sam", { kind: "repost", authorId: "sam", repostOf: { postId: "orig", authorId: "pat" } });
    seed("posts/orig", 2);
    const viaRepost = (await s.call("GET", url("/v1/posts/r_orig_sam"))).json();
    const direct = (await s.call("GET", url("/v1/posts/orig"))).json();
    expect(viaRepost.reactors).toHaveLength(2);
    expect(viaRepost).toEqual(direct);
    s.store.put("posts/hush", { authorId: "pat", body: "b", private: true });
    seed("posts/hush", 1);
    expect((await s.call("GET", url("/v1/posts/hush"), undefined, "out")).statusCode).toBe(404);
    expect((await s.call("GET", url("/v1/posts/hush"), undefined, "pat")).statusCode).toBe(200);
    expect((await s.call("GET", url("/v1/posts/none"))).statusCode).toBe(404);
  });

  it("player comment: parent must be visible", async () => {
    s.store.put("posts/pp", { authorId: "pat", body: "b", private: false });
    s.store.put("posts/pp/comments/a", { authorId: "pat", body: "1" });
    seed("posts/pp/comments/a", 1);
    expect((await s.call("GET", url("/v1/posts/pp/comments/a"))).json().reactors).toHaveLength(1);
    expect((await s.call("GET", url("/v1/posts/pp/comments/none"))).statusCode).toBe(404);
    s.store.put("posts/pp", { authorId: "pat", body: "b", private: true });
    expect((await s.call("GET", url("/v1/posts/pp/comments/a"), undefined, "out")).statusCode).toBe(404);
  });

  it("is capped at 120 reads a minute", async () => {
    for (let i = 0; i < 120; i++) expect((await s.call("GET", url(P))).statusCode).toBe(200);
    expect((await s.call("GET", url(P))).statusCode).toBe(429);
  });
});

describe("cursor", () => {
  const codec = new CursorCodec("a-shared-secret");
  const c = { at: [1_700_000_000, 123_456_000] as [number, number], id: "u1" };
  const X = "teams/t1/posts/tp|all|me";

  it("round-trips, hides the position and the id, and rejects junk", () => {
    const token = codec.encode(c, X);
    expect(codec.decode(token, X)).toEqual(c);
    expect(Buffer.from(token, "base64url").toString("latin1")).not.toContain("u1");
    expect(token).not.toContain("u1");
    for (const junk of ["", "x", Buffer.from("{}").toString("base64url"), Buffer.from('[1,2,""]').toString("base64url"), Buffer.from('[1,-1,"a"]').toString("base64url")]) {
      expect(() => codec.decode(junk, X)).toThrow();
    }
  });

  it("is sealed: a marker from another key, a tampered one and an unsigned plain one are all refused", () => {
    const token = codec.encode(c, X);
    expect(() => new CursorCodec("another-secret").decode(token, X)).toThrow();
    const bytes = Buffer.from(token, "base64url");
    bytes[bytes.length - 1] ^= 1;
    expect(() => codec.decode(bytes.toString("base64url"), X)).toThrow();
    expect(() => codec.decode(Buffer.from(JSON.stringify([1, 2, "u1"])).toString("base64url"), X)).toThrow();
    // Different every time (random IV), same position.
    expect(codec.encode(c, X)).not.toBe(token);
  });
});

describe("who reacted: a page marker only works for the list, filter and person it was made for (P3-1)", () => {
  const lists = {
    "player post": { path: "/v1/posts/pp/reactions", parent: "posts/pp", other: "/v1/posts/pp2/reactions", otherParent: "posts/pp2" },
    "player comment": { path: "/v1/posts/pp/comments/a/reactions", parent: "posts/pp/comments/a", other: "/v1/posts/pp/comments/b/reactions", otherParent: "posts/pp/comments/b" },
    "team post": { path: "/v1/teams/t1/posts/tp/reactions", parent: "teams/t1/posts/tp", other: "/v1/teams/t1/posts/inner/reactions", otherParent: "teams/t1/posts/inner" },
    "team comment": { path: "/v1/teams/t1/posts/tp/comments/c1/reactions", parent: "teams/t1/posts/tp/comments/c1", other: "/v1/teams/t1/posts/tp/comments/c2/reactions", otherParent: "teams/t1/posts/tp/comments/c2" },
  };
  for (const [name, l] of Object.entries(lists)) {
    it(`${name}: pages in its own context; another item, another filter or another person gets 400`, async () => {
      for (const id of ["pp", "pp2"]) s.store.put(`posts/${id}`, { authorId: "pat", body: "b", private: false });
      for (const id of ["a", "b"]) for (const pid of ["pp"]) s.store.put(`posts/${pid}/comments/${id}`, { authorId: "pat", body: id });
      s.store.put("teams/t1/posts/tp/comments/c2", { authorId: "pat", body: "x", createdAt: new Date(now) });
      for (const parent of [l.parent, l.otherParent]) seed(parent, reactorPageSize + 5);
      const first = (await s.call("GET", `${l.path}?type=like`)).json() as { next: string | null };
      expect(first.next).toBeTruthy();
      const after = `after=${first.next}`;
      // Same item, filter and person: it pages.
      const ok = await s.call("GET", `${l.path}?type=like&${after}`);
      expect(ok.statusCode).toBe(200);
      expect(ok.json().reactors).toHaveLength(5);
      // Another item.
      expect((await s.call("GET", `${l.other}?type=like&${after}`)).statusCode).toBe(400);
      // Another filter (none, or a different type).
      expect((await s.call("GET", `${l.path}?${after}`)).statusCode).toBe(400);
      expect((await s.call("GET", `${l.path}?type=fire&${after}`)).statusCode).toBe(400);
      // Another person (a member of the team, so only the marker can refuse).
      s.store.put("teams/t1", { name: "T1", kind: "team", memberIds: ["me", "pat", "sam"], members: { me: "player", pat: "owner", sam: "player" } });
      expect((await s.call("GET", `${l.path}?type=like&${after}`, undefined, "sam")).statusCode).toBe(400);
    });
  }

  it("a marker made without a filter doesn't open the filtered list either", async () => {
    seed("teams/t1/posts/tp", reactorPageSize + 5);
    const first = (await s.call("GET", `${P}/reactions`)).json() as { next: string };
    expect((await s.call("GET", `${P}/reactions?type=like&after=${first.next}`)).statusCode).toBe(400);
    expect((await s.call("GET", `${P}/reactions?after=${first.next}`)).statusCode).toBe(200);
  });
});
