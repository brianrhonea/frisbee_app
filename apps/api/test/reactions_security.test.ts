// The independent security review's follow-ups (contract reactions-and-home-feed section 8b, review
// 2026-12-10): route and read limits, the sealed who-reacted cursor, per-person block lookups beyond
// the old 1,000-row cap, suggestions that fail closed on age, and the 60-second caches. (S1, S2 and
// S3 are in team_reactions.test.ts and reactions.test.ts beside the tests they changed.)
import { createCipheriv, randomBytes } from "node:crypto";
import { reactorPageSize } from "@stall10/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { AdultVisibility } from "../src/account/adult_visibility.js";
import { buildApp } from "../src/app.js";
import type { Doc } from "../src/browse/repository.js";
import type { MeRepository } from "../src/me/repository.js";
import type { SuggestedQueries, TeamPostDoc } from "../src/me/suggested.js";
import { BlockLookup } from "../src/moderation/block_lookup.js";
import { CursorCodec } from "../src/reactions/cursor.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const hour = 3_600_000;
let clock = Date.UTC(2026, 11, 10, 12);

class Users extends FakeUsers {
  minors = new Set<string>();
  /** When set, ageOkOf is missing altogether (no claim lookup), as in a run without Auth. */
  async ageOkOf(uids: string[]) {
    return new Set(uids.filter((u) => !this.minors.has(u)));
  }
}

class Queries implements SuggestedQueries {
  posts: Doc[] = [];
  teamPosts: TeamPostDoc[] = [];
  calls = 0;
  async recentPosts(since: number, limit: number) {
    this.calls++;
    return this.posts.filter((p) => Date.parse(String(p.data.createdAt)) >= since && p.data.private === false).slice(0, limit);
  }
  async recentTeamPosts(since: number, limit: number) {
    return this.teamPosts.filter((p) => Date.parse(String(p.data.createdAt)) >= since).slice(0, limit);
  }
  async follows() {
    return { users: [] as string[], teams: [] as string[], tournaments: [] as string[] };
  }
  async memberTeams() {
    return [] as string[];
  }
}

function setup(opts: { mode?: "report" | "enforce"; users?: FakeUsers } = {}) {
  const store = new FakeStore(() => clock);
  const users = opts.users ?? new Users();
  const queries = new Queries();
  const app = buildApp({
    verifier: new FakeVerifier(),
    users,
    teams: new FakeTeamRepository(),
    store,
    now: () => clock,
    accountGateMode: opts.mode ?? "enforce",
    cursorSecret: "test-cursor-secret",
    me: { repo: {} as MeRepository, imageUrl: (p) => `https://img.test/${p}`, suggested: queries },
  });
  const call = (method: "GET" | "PUT" | "DELETE", url: string, body?: object, uid: string | null = "me") =>
    app.inject({ method, url, ...(body && { payload: body }), headers: uid ? { authorization: `Bearer token:${uid}` } : {} });
  const post = (id: string, authorId: string) => {
    queries.posts.push({
      id,
      data: { kind: "text", body: id, authorId, authorName: authorId, private: false, createdAt: new Date(clock - 2 * hour).toISOString(), reactionCount: 5, commentCount: 1 },
    });
  };
  return { store, users: users as Users, queries, call, post };
}

let s: ReturnType<typeof setup>;
beforeEach(() => {
  clock = Date.UTC(2026, 11, 10, 12);
  s = setup();
  s.store.put("teams/t1", { name: "T1", kind: "team", memberIds: ["me", "pat", "sam"], members: { me: "player", pat: "owner", sam: "player" } });
  s.store.put("teamDirectory/t1", { name: "T1", kind: "team" });
  s.store.put("teams/t1/posts/tp", { title: "T", body: "B", public: true, authorId: "pat", createdAt: new Date(clock) });
  s.store.put("teams/t1/posts/tp/comments/c1", { authorId: "pat", body: "hi" });
  s.store.put("posts/p1", { kind: "text", authorId: "pat", body: "hi", private: false });
  s.store.put("posts/p1/comments/c1", { authorId: "pat", body: "hi" });
  for (const u of ["me", "pat", "sam"]) s.store.put(`profiles/${u}`, { name: u.toUpperCase() });
});

describe("reaction route limits: 30 new reactions a minute on every PUT route, DELETE unaffected", () => {
  const routes = [
    "/v1/posts/p1/reaction",
    "/v1/posts/p1/like",
    "/v1/posts/p1/comments/c1/reaction",
    "/v1/posts/p1/comments/c1/like",
    "/v1/teams/t1/posts/tp/reaction",
    "/v1/teams/t1/posts/tp/comments/c1/reaction",
  ];
  for (const url of routes) {
    it(`PUT ${url}: the 31st in a minute is a 429, the minute after is fine, and a DELETE still works`, async () => {
      const body = url.endsWith("/like") ? undefined : { type: "like" };
      for (let i = 0; i < 30; i++) expect((await s.call("PUT", url, body)).statusCode).toBe(200);
      const over = await s.call("PUT", url, body);
      expect(over.statusCode).toBe(429);
      expect(over.json().error.code).toBe("resource_exhausted");
      // Taking one back is only under the any-write count.
      const del = await s.call("DELETE", url.replace(/\/like$/, "/reaction"));
      expect(del.statusCode).toBe(200);
      // Someone else isn't held up.
      expect((await s.call("PUT", url, body, "sam")).statusCode).toBe(200);
      clock += 61_000;
      expect((await s.call("PUT", url, body)).statusCode).toBe(200);
    });
  }
});

describe("comments/reactions/mine: its own 30 a minute", () => {
  it("player post and team post routes share one bucket, apart from the 120 a minute of the state reads", async () => {
    for (let i = 0; i < 15; i++) expect((await s.call("GET", "/v1/posts/p1/comments/reactions/mine")).statusCode).toBe(200);
    for (let i = 0; i < 15; i++) expect((await s.call("GET", "/v1/teams/t1/posts/tp/comments/reactions/mine")).statusCode).toBe(200);
    expect((await s.call("GET", "/v1/posts/p1/comments/reactions/mine")).statusCode).toBe(429);
    expect((await s.call("GET", "/v1/teams/t1/posts/tp/comments/reactions/mine")).statusCode).toBe(429);
    // The post states have their own bucket (120).
    expect((await s.call("GET", "/v1/posts/state?ids=p1")).statusCode).toBe(200);
    // Another member, and the next minute, are fine.
    expect((await s.call("GET", "/v1/posts/p1/comments/reactions/mine", undefined, "sam")).statusCode).toBe(200);
    clock += 61_000;
    expect((await s.call("GET", "/v1/posts/p1/comments/reactions/mine")).statusCode).toBe(200);
  });
});

function seedReactors(parent: string, n: number) {
  for (let i = 0; i < n; i++) {
    const uid = `u${String(i).padStart(4, "0")}`;
    s.store.put(`profiles/${uid}`, { name: `User ${i}` });
    s.store.put(`${parent}/reactions/${uid}`, { uid, type: "like", createdAt: new Date(clock - 5000 - i) });
  }
}

describe("who reacted: the sealed cursor", () => {
  const P = "/v1/teams/t1/posts/tp/reactions";

  it("the next marker doesn't reveal a blocked reactor's uid (it sits at the end of the page)", async () => {
    seedReactors("teams/t1/posts/tp", reactorPageSize + 5);
    // Newest first: u0000 is the newest; the last row of page one is index 49 (u0049). Block that person.
    const last = `u${String(reactorPageSize - 1).padStart(4, "0")}`;
    s.store.put(`users/me/blocks/${last}`, { blockedAt: new Date(clock) });
    const first = (await s.call("GET", P)).json() as { reactors: Array<{ uid: string }>; next: string | null };
    expect(first.reactors).toHaveLength(reactorPageSize - 1);
    expect(first.reactors.some((r) => r.uid === last)).toBe(false);
    expect(first.next).toBeTruthy();
    // Nothing in the marker, however it's decoded, names them.
    const raw = Buffer.from(first.next!, "base64url");
    expect(first.next).not.toContain(last);
    expect(raw.toString("utf8")).not.toContain(last);
    expect(raw.toString("latin1")).not.toContain(last);
    expect(raw.toString("hex")).not.toContain(Buffer.from(last).toString("hex"));
    // And it still pages.
    const second = (await s.call("GET", `${P}?after=${first.next}`)).json() as { reactors: Array<{ uid: string }>; next: string | null };
    expect(second.reactors.map((r) => r.uid)).toEqual(["u0050", "u0051", "u0052", "u0053", "u0054"]);
  });

  it("every malformed marker is a 400, never a 500", async () => {
    seedReactors("teams/t1/posts/tp", 3);
    const codec = new CursorCodec("test-cursor-secret");
    const forged = (at: [number, number], id: string) => codec.encode({ at, id });
    const seal = (v: unknown) => {
      // A correctly sealed marker holding something else (the key is shared in this test only).
      const c = codec as unknown as { key: Buffer };
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", c.key, iv, { authTagLength: 16 });
      const ct = Buffer.concat([cipher.update(JSON.stringify(v), "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64url");
    };
    const bad = [
      "!!",
      "x",
      "A".repeat(150),
      Buffer.from("[1,2,\"u0001\"]").toString("base64url"), // plain, unsigned
      Buffer.from('{"a":1}').toString("base64url"),
      new CursorCodec("another-secret").encode({ at: [1_700_000_000, 0], id: "u0001" }), // someone else's key
      forged([1e15, 0], "u0001"), // seconds past Firestore's Timestamp range
      forged([-62_135_596_801, 0], "u0001"),
      forged([253_402_300_800, 0], "u0001"),
      forged([1_700_000_000, 1e9], "u0001"), // nanoseconds out of range
      forged([1_700_000_000, -1], "u0001"),
      forged([1_700_000_000, 0], "a/b"), // not a document id
      forged([1_700_000_000, 0], "__x__"),
      forged([1_700_000_000, 0], ""),
      seal([1_700_000_000, 0]),
      seal([1_700_000_000, 0, 7]),
      seal({ at: [1, 2], id: "u1" }),
      seal([1.5, 0, "u1"]),
      seal("text"),
      seal(null),
    ];
    for (const after of bad) {
      const res = await s.call("GET", `${P}?after=${encodeURIComponent(after)}`);
      expect([after.slice(0, 20), res.statusCode]).toEqual([after.slice(0, 20), 400]);
    }
    // A sound one works.
    const ok = forged([Math.floor(clock / 1000), 0], "u0000");
    expect((await s.call("GET", `${P}?after=${ok}`)).statusCode).toBe(200);
  });

  it("the codec's key comes from the secret: two processes with the same secret read each other's markers", () => {
    const a = new CursorCodec("shared");
    const b = new CursorCodec("shared");
    const c = { at: [1_700_000_000, 5] as [number, number], id: "u7" };
    expect(b.decode(a.encode(c))).toEqual(c);
    // Without a secret each codec has its own random key.
    expect(() => new CursorCodec().decode(new CursorCodec().encode(c))).toThrow();
  });
});

describe("blocks are looked up per person, not read as a capped list", () => {
  it("who reacted still leaves out a blocked reactor when the caller has more than 1,000 blocks", async () => {
    seedReactors("teams/t1/posts/tp", 5);
    for (let i = 0; i < 1100; i++) s.store.put(`users/me/blocks/zz${String(i).padStart(4, "0")}`, { blockedAt: new Date(clock) });
    // Sorted last among the blocks, so a 1,000-row list would have missed it.
    s.store.put("users/me/blocks/zzzz-late", { blockedAt: new Date(clock) });
    s.store.put("profiles/zzzz-late", { name: "Late" });
    s.store.put("teams/t1/posts/tp/reactions/zzzz-late", { uid: "zzzz-late", type: "fire", createdAt: new Date(clock) });
    const page = (await s.call("GET", "/v1/teams/t1/posts/tp/reactions")).json() as { reactors: Array<{ uid: string }> };
    expect(page.reactors.map((r) => r.uid)).toEqual(["u0000", "u0001", "u0002", "u0003", "u0004"]);
  });

  it("suggestions still leave out a blocked author when the caller has more than 1,000 blocks", async () => {
    for (let i = 0; i < 1100; i++) s.store.put(`users/me/blocks/zz${String(i).padStart(4, "0")}`, { blockedAt: new Date(clock) });
    s.store.put("users/me/blocks/zzzz-late", { blockedAt: new Date(clock) });
    s.store.put("profiles/zzzz-late", { name: "Late" });
    s.post("late-post", "zzzz-late");
    s.post("fine", "sam");
    const ids = ((await s.call("GET", "/v1/me/suggested")).json().items as Array<{ post: { id: string } }>).map((i) => i.post.id);
    expect(ids).toEqual(["fine"]);
  });

  it("BlockLookup reads only the ids asked about, keeps answers 60 seconds, per caller, and is size-bounded", async () => {
    const store = new FakeStore(() => clock);
    let reads = 0;
    const counting = new Proxy(store, {
      get(target, prop, receiver) {
        const v = Reflect.get(target, prop, receiver);
        if (prop === "getAll") return async (paths: string[], f?: readonly string[]) => ((reads += paths.length), target.getAll(paths, f));
        if (prop === "list") throw new Error("must not list the blocks");
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    store.put("users/me/blocks/b1", { blockedAt: new Date(clock) });
    let t = clock;
    const blocks = new BlockLookup(counting, 60_000, 4, () => t);
    expect([...(await blocks.among("me", ["b1", "b2", "me", ""]))]).toEqual(["b1"]);
    expect(reads).toBe(2);
    expect([...(await blocks.among("me", ["b1", "b2"]))]).toEqual(["b1"]);
    expect(reads).toBe(2); // cached
    expect([...(await blocks.among("sam", ["b1"]))]).toEqual([]); // another caller's own blocks
    expect(reads).toBe(3);
    t += 61_000;
    expect([...(await blocks.among("me", ["b1"]))]).toEqual(["b1"]);
    expect(reads).toBe(4); // asked again after the minute
    // Bounded: only the 4 newest answers are kept.
    await blocks.among("me", ["c1", "c2", "c3", "c4", "c5"]);
    const before = reads;
    await blocks.among("me", ["c5"]);
    expect(reads).toBe(before);
    await blocks.among("me", ["b1"]);
    expect(reads).toBe(before + 1);
  });
});

describe("suggestions fail closed on age", () => {
  beforeEach(() => {
    s.post("p-adult", "pat");
  });
  const ids = async (uid = "me") => ((await s.call("GET", "/v1/me/suggested", undefined, uid)).json().items as Array<{ post: { id: string } }>).map((i) => i.post.id);

  it("an adult is suggested; an author without ageOk is not, in enforce mode", async () => {
    s.post("p-minor", "sam");
    s.users.minors.add("sam");
    expect(await ids()).toEqual(["p-adult"]);
  });

  it("report mode leaves out an author without ageOk too (it used to let them through)", async () => {
    s = setup({ mode: "report" });
    s.store.put("profiles/pat", { name: "Pat" });
    s.store.put("profiles/sam", { name: "Sam" });
    s.post("p-adult", "pat");
    s.post("p-minor", "sam");
    s.users.minors.add("sam");
    expect(await ids()).toEqual(["p-adult"]);
    // ... while the visible-by-name lists keep their report-mode behaviour (nothing hidden).
    const adults = new AdultVisibility(s.users, "report", () => clock, () => undefined);
    expect([...(await adults.hidden(["sam"]))]).toEqual([]);
    expect([...(await adults.notConfirmed(["sam", "pat"]))]).toEqual(["sam"]);
  });

  it("with no claim lookup at all, or one that fails, nobody is suggested", async () => {
    for (const mode of ["enforce", "report"] as const) {
      const plain = setup({ mode, users: new FakeUsers() });
      plain.store.put("profiles/pat", { name: "Pat" });
      plain.post("p-adult", "pat");
      expect(((await plain.call("GET", "/v1/me/suggested")).json() as { items: unknown[] }).items).toEqual([]);

      const failing = new Users();
      failing.ageOkOf = async () => {
        throw new Error("auth down");
      };
      const broken = setup({ mode, users: failing });
      broken.store.put("profiles/pat", { name: "Pat" });
      broken.post("p-adult", "pat");
      const res = await broken.call("GET", "/v1/me/suggested");
      expect(res.statusCode).toBe(200);
      expect(res.json().items).toEqual([]);
    }
  });

  it("a candidate with no author is left out", async () => {
    s.queries.posts.push({ id: "orphan", data: { kind: "text", private: false, createdAt: new Date(clock - hour).toISOString(), reactionCount: 9 } });
    expect(await ids()).toEqual(["p-adult"]);
  });

  it("still leaves out what the member reacted to with 🔥 (the reaction document), and what they 👍'd in likedBy", async () => {
    s.post("p-fire", "pat");
    s.post("p-liked", "pat");
    s.store.put("posts/p-fire/reactions/me", { uid: "me", type: "fire" });
    s.queries.posts.find((d) => d.id === "p-liked")!.data.likedBy = ["me"];
    expect(await ids()).toEqual(["p-adult"]);
  });
});

describe("suggestions and blocks are cached for a minute, per member, with a size bound", () => {
  it("a second call within 60 seconds reuses the answer; after it, the queries run again", async () => {
    s.post("p-adult", "pat");
    const read = async (uid = "me") => (await s.call("GET", "/v1/me/suggested", undefined, uid)).json().items.length as number;
    expect(await read()).toBe(1);
    expect(s.queries.calls).toBe(1);
    // A change inside the minute isn't seen ...
    s.store.put("users/me/blocks/pat", { blockedAt: new Date(clock) });
    clock += 30_000;
    expect(await read()).toBe(1);
    expect(s.queries.calls).toBe(1);
    // ... another member has their own ...
    expect(await read("sam")).toBe(1);
    expect(s.queries.calls).toBe(2);
    // ... and after the minute it is read again, with the block now in force.
    clock += 31_000;
    expect(await read()).toBe(0);
    expect(s.queries.calls).toBe(3);
  });

  it("a failed read isn't kept", async () => {
    s.post("p-adult", "pat");
    let fail = true;
    const real = s.queries.recentPosts.bind(s.queries);
    s.queries.recentPosts = async (since, limit) => {
      if (fail) throw new Error("index building");
      return real(since, limit);
    };
    expect((await s.call("GET", "/v1/me/suggested")).statusCode).toBe(500);
    fail = false;
    expect((await s.call("GET", "/v1/me/suggested")).json().items).toHaveLength(1);
  });
});
