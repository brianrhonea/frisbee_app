// Reactions on players' posts and their comments through the API (contract
// docs/specifications/contracts/reactions-and-home-feed.md sections 1 and 3.1, 3.3),
// against FakeStore. Concurrency against the real transaction is in
// reactions.emulator.test.ts.
import { postReactionMax, reactionTypes } from "@stall10/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.UTC(2026, 11, 9, 12);

function setup() {
  const store = new FakeStore(() => now);
  const users = new FakeUsers();
  const app = buildApp({ verifier: new FakeVerifier(), users, teams: new FakeTeamRepository(), store, now: () => now });
  const call = (method: "GET" | "PUT" | "DELETE", url: string, body?: object, uid: string | null = "me", kind = "token") =>
    app.inject({
      method,
      url,
      ...(body && { payload: body }),
      headers: uid ? { authorization: `Bearer ${kind}:${uid}` } : {},
    });
  return { store, users, call };
}

let s: ReturnType<typeof setup>;
const post = (id = "orig") => s.store.doc(`posts/${id}`)!;
const reactionDoc = (id: string, uid = "me") => s.store.doc(`posts/${id}/reactions/${uid}`);

beforeEach(() => {
  s = setup();
  s.users.records.set("me", { name: "Mia Member", email: "mia@x.test" });
  s.store.put("posts/orig", { kind: "text", authorId: "pat", authorName: "Pat", body: "Hello", repostedBy: [] });
  s.store.put("posts/mine", { kind: "text", authorId: "me", authorName: "Mia", body: "Mine" });
  s.store.put("posts/r_orig_sam", { kind: "repost", authorId: "sam", body: "", repostOf: { postId: "orig", authorId: "pat", authorName: "Pat" } });
});

describe("PUT and DELETE /v1/posts/:id/reaction", () => {
  it("reacts, with the counts, and writes the document and the totals together", async () => {
    const res = await s.call("PUT", "/v1/posts/orig/reaction", { type: "fire" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ reaction: "fire", counts: { fire: 1 }, total: 1, top: ["fire"] });
    expect(reactionDoc("orig")).toMatchObject({ uid: "me", type: "fire" });
    expect(reactionDoc("orig")!.createdAt).toEqual(new Date(now));
    // S2 (contract 8b): likedBy holds only the 👍 reactors, so a 🔥 is not in it.
    expect(post()).toMatchObject({ reactionCounts: { fire: 1 }, reactionCount: 1, likedBy: [] });
  });

  it("changes the type without counting the person twice, and keeps createdAt", async () => {
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "fire" });
    s.store.docs.get("posts/orig/reactions/me")!.createdAt = new Date(now - 1000);
    const res = await s.call("PUT", "/v1/posts/orig/reaction", { type: "love" });
    expect(res.json()).toEqual({ reaction: "love", counts: { love: 1 }, total: 1, top: ["love"] });
    expect(reactionDoc("orig")).toMatchObject({ type: "love", createdAt: new Date(now - 1000) });
    expect(post()).toMatchObject({ reactionCounts: { love: 1 }, reactionCount: 1, likedBy: [] });
  });

  it("keeps likedBy to the 👍 reactors through every kind of type switch (S2)", async () => {
    const liked = () => post().likedBy;
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" });
    expect(liked()).toEqual(["me"]);
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "love" }); // 👍 to another: out
    expect(liked()).toEqual([]);
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "fire" }); // another to another: still out
    expect(liked()).toEqual([]);
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" }); // another to 👍: in
    expect(liked()).toEqual(["me"]);
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" }); // again: once
    expect(liked()).toEqual(["me"]);
    await s.call("DELETE", "/v1/posts/orig/reaction"); // removed: out
    expect(liked()).toEqual([]);
    // Someone else's 👍 is never touched by my switches.
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" }, "a");
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "wow" });
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" });
    expect(liked()).toEqual(["a", "me"]);
    // The old like route reads the 👍 count.
    expect((await s.call("DELETE", "/v1/posts/orig/like", undefined, "a")).json()).toEqual({ liked: false, likeCount: 1 });
  });

  it("is idempotent: the same type twice, and removing none, write nothing", async () => {
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "clap" });
    const before = structuredClone([post(), reactionDoc("orig")]);
    const again = await s.call("PUT", "/v1/posts/orig/reaction", { type: "clap" });
    expect(again.json()).toEqual({ reaction: "clap", counts: { clap: 1 }, total: 1, top: ["clap"] });
    expect([post(), reactionDoc("orig")]).toEqual(before);
    await s.call("DELETE", "/v1/posts/orig/reaction");
    const gone = await s.call("DELETE", "/v1/posts/orig/reaction");
    expect(gone.statusCode).toBe(200);
    expect(gone.json()).toEqual({ reaction: null, counts: {}, total: 0, top: [] });
    expect(reactionDoc("orig")).toBeUndefined();
    expect(post()).toMatchObject({ reactionCounts: {}, reactionCount: 0, likedBy: [] });
  });

  it("counts several people by type, in picker order for ties", async () => {
    for (const [uid, type] of [["a", "fire"], ["b", "fire"], ["c", "like"], ["d", "wow"]] as const) {
      expect((await s.call("PUT", "/v1/posts/orig/reaction", { type }, uid)).statusCode).toBe(200);
    }
    const res = await s.call("PUT", "/v1/posts/orig/reaction", { type: "love" });
    expect(res.json()).toEqual({ reaction: "love", counts: { like: 1, love: 1, fire: 2, wow: 1 }, total: 5, top: ["fire", "like", "love"] });
    expect(post().likedBy).toEqual(["c"]);
  });

  it("accepts every reaction type", async () => {
    for (const type of reactionTypes) expect((await s.call("PUT", "/v1/posts/orig/reaction", { type })).json().reaction).toBe(type);
  });

  it("validates the body", async () => {
    for (const body of [{}, { type: "angry" }, { type: "" }, { type: 5 }, { type: null }, { type: "like", extra: 1 }, { type: ["like"] }]) {
      const res = await s.call("PUT", "/v1/posts/orig/reaction", body);
      expect(res.statusCode).toBe(400);
    }
    expect((await s.call("PUT", "/v1/posts/orig/reaction")).statusCode).toBe(400);
    expect(reactionDoc("orig")).toBeUndefined();
    expect(post().reactionCounts).toBeUndefined();
  });

  it("needs a signed-in caller, an existing post and a valid id", async () => {
    expect((await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" }, null)).statusCode).toBe(401);
    expect((await s.call("DELETE", "/v1/posts/orig/reaction", undefined, null)).statusCode).toBe(401);
    expect((await s.call("PUT", "/v1/posts/nope/reaction", { type: "like" })).statusCode).toBe(404);
    expect((await s.call("DELETE", "/v1/posts/nope/reaction")).statusCode).toBe(404);
    expect((await s.call("PUT", "/v1/posts/__x__/reaction", { type: "like" })).statusCode).toBe(400);
  });

  it("reacting to a repost reacts to its original", async () => {
    const res = await s.call("PUT", "/v1/posts/r_orig_sam/reaction", { type: "haha" });
    expect(res.json().counts).toEqual({ haha: 1 });
    expect(reactionDoc("orig")).toMatchObject({ type: "haha" });
    expect(s.store.doc("posts/r_orig_sam")!.reactionCounts).toBeUndefined();
    expect(s.store.doc("posts/r_orig_sam/reactions/me")).toBeUndefined();
    await s.call("DELETE", "/v1/posts/r_orig_sam/reaction");
    expect(reactionDoc("orig")).toBeUndefined();
  });

  it("score posts can be reacted to, and so can your own", async () => {
    s.store.put("posts/score", { kind: "score", authorId: "pat", body: "Final" });
    expect((await s.call("PUT", "/v1/posts/score/reaction", { type: "clap" })).statusCode).toBe(200);
    expect((await s.call("PUT", "/v1/posts/mine/reaction", { type: "like" })).json().total).toBe(1);
  });

  it("stops new reactors at the cap, but lets a reactor change type or leave", async () => {
    const counts = { like: postReactionMax - 1, fire: 1 };
    s.store.put("posts/busy", { authorId: "pat", reactionCounts: counts, reactionCount: postReactionMax });
    s.store.put("posts/busy/reactions/me", { uid: "me", type: "fire", createdAt: new Date(now), updatedAt: new Date(now) });
    const stop = await s.call("PUT", "/v1/posts/busy/reaction", { type: "like" }, "newcomer");
    expect(stop.statusCode).toBe(412);
    expect(s.store.doc("posts/busy/reactions/newcomer")).toBeUndefined();
    const change = await s.call("PUT", "/v1/posts/busy/reaction", { type: "love" });
    expect(change.statusCode).toBe(200);
    expect(change.json().total).toBe(postReactionMax);
    expect((await s.call("DELETE", "/v1/posts/busy/reaction")).json().total).toBe(postReactionMax - 1);
    expect((await s.call("PUT", "/v1/posts/busy/reaction", { type: "like" }, "newcomer")).statusCode).toBe(200);
  });
});

describe("who may react", () => {
  beforeEach(() => {
    s.store.put("posts/secret", { kind: "text", authorId: "pat", body: "Followers only", private: true });
  });

  it("a private profile's post is a 404 for non-followers on the reaction routes, and the 403 on the old like routes", async () => {
    const res = await s.call("PUT", "/v1/posts/secret/reaction", { type: "like" });
    expect(res.statusCode).toBe(404);
    // S3 narrowed (contract 8b): a stranger with no reaction gets the same refusal as a PUT, and no totals.
    s.store.put("posts/secret", { ...post("secret"), reactionCounts: { like: 4 }, reactionCount: 4 });
    const del = await s.call("DELETE", "/v1/posts/secret/reaction");
    expect(del.statusCode).toBe(404);
    expect(JSON.stringify(del.json())).not.toMatch(/counts|total/);
    expect((await s.call("PUT", "/v1/posts/secret/like")).statusCode).toBe(403);
    expect((await s.call("DELETE", "/v1/posts/secret/like")).statusCode).toBe(403);
    s.store.put("posts/secret", { ...post("secret"), reactionCounts: undefined, reactionCount: undefined });
    delete post("secret").reactionCounts;
    delete post("secret").reactionCount;
    expect(post("secret").reactionCounts).toBeUndefined();
    expect(s.store.doc("posts/secret/reactions/me")).toBeUndefined();
  });

  it("a legacy like (in likedBy, no document) can be taken back after a block; a stranger without one can't (S3 narrowed)", async () => {
    s.store.put("posts/old", { kind: "text", authorId: "pat", likedBy: ["me", "y"], private: false });
    s.store.put("users/me/blocks/pat", { blockedAt: new Date(now) });
    expect((await s.call("DELETE", "/v1/posts/old/like")).json()).toEqual({ liked: false, likeCount: 1 });
    expect(post("old").likedBy).toEqual(["y"]);
    // Not in likedBy and no document: blocked, so refused.
    expect((await s.call("DELETE", "/v1/posts/old/like")).statusCode).toBe(403);
    expect((await s.call("DELETE", "/v1/posts/old/reaction")).statusCode).toBe(403);
    // The same on a comment.
    s.store.put("posts/old/comments/c", { body: "x", authorId: "sam", likedBy: ["me"] });
    expect((await s.call("DELETE", "/v1/posts/old/comments/c/like")).statusCode).toBe(200);
    expect((await s.call("DELETE", "/v1/posts/old/comments/c/like")).statusCode).toBe(403);
  });

  it("taking your own reaction back works after you stop following a private profile (S3), and a missing post is still a 404", async () => {
    s.store.put("users/me/follows/user_pat", { key: "user_pat" });
    expect((await s.call("PUT", "/v1/posts/secret/reaction", { type: "love" })).statusCode).toBe(200);
    s.store.docs.delete("users/me/follows/user_pat");
    expect((await s.call("PUT", "/v1/posts/secret/reaction", { type: "fire" })).statusCode).toBe(404);
    const del = await s.call("DELETE", "/v1/posts/secret/reaction");
    expect(del.statusCode).toBe(200);
    expect(del.json().total).toBe(0);
    expect(s.store.doc("posts/secret/reactions/me")).toBeUndefined();
    expect(post("secret")).toMatchObject({ reactionCounts: {}, reactionCount: 0 });
    expect((await s.call("DELETE", "/v1/posts/nope/reaction")).statusCode).toBe(404);
    expect((await s.call("DELETE", "/v1/posts/nope/like")).statusCode).toBe(404);
  });

  it("followers and the author react to it", async () => {
    s.store.put("users/me/follows/user_pat", { key: "user_pat" });
    expect((await s.call("PUT", "/v1/posts/secret/reaction", { type: "love" })).statusCode).toBe(200);
    s.store.put("posts/own", { kind: "text", authorId: "me", private: true });
    expect((await s.call("PUT", "/v1/posts/own/reaction", { type: "love" })).statusCode).toBe(200);
  });

  it("a repost of a private post can't be reacted to by non-followers either", async () => {
    s.store.put("posts/r_secret_sam", { kind: "repost", authorId: "sam", repostOf: { postId: "secret", authorId: "pat" } });
    expect((await s.call("PUT", "/v1/posts/r_secret_sam/reaction", { type: "like" })).statusCode).toBe(404);
  });

  it("nobody blocked either way with the author reacts (taking one back stays allowed, S3)", async () => {
    s.store.put("users/me/blocks/pat", { blockedAt: new Date(now) });
    const res = await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.message).toMatch(/blocked/);
    expect(reactionDoc("orig")).toBeUndefined();
    // They reacted before the block; taking it back is always allowed (S3, contract 8b).
    s.store.put("posts/orig/reactions/me", { uid: "me", type: "like", createdAt: new Date(now), updatedAt: new Date(now) });
    s.store.put("posts/orig", { ...post(), reactionCounts: { like: 1 }, reactionCount: 1, likedBy: ["me"] });
    expect((await s.call("DELETE", "/v1/posts/orig/reaction")).statusCode).toBe(200);
    expect(reactionDoc("orig")).toBeUndefined();
    expect(post()).toMatchObject({ reactionCount: 0, likedBy: [] });
    // The author blocked them: the record is stored on both sides. The old route takes it back too.
    s.store.put("posts/orig/reactions/me", { uid: "me", type: "like", createdAt: new Date(now), updatedAt: new Date(now) });
    s.store.put("posts/orig", { ...post(), reactionCounts: { like: 1 }, reactionCount: 1, likedBy: ["me"] });
    expect((await s.call("DELETE", "/v1/posts/orig/like")).statusCode).toBe(200);
    expect(reactionDoc("orig")).toBeUndefined();
    // Reacting stays refused.
    expect((await s.call("PUT", "/v1/posts/orig/like")).statusCode).toBe(403);
  });

  it("a muted account can't react but can take a reaction back", async () => {
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" });
    s.store.put("limits/me", { mutedUntil: new Date(now + 5 * 60_000) });
    expect((await s.call("PUT", "/v1/posts/orig/reaction", { type: "fire" })).statusCode).toBe(429);
    expect((await s.call("PUT", "/v1/posts/orig/like")).statusCode).toBe(429);
    expect(reactionDoc("orig")!.type).toBe("like");
    expect((await s.call("DELETE", "/v1/posts/orig/reaction")).statusCode).toBe(200);
    expect(reactionDoc("orig")).toBeUndefined();
  });

  it("a suspended account can't react", async () => {
    s.store.put("limits/me", { suspended: true });
    const res = await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" });
    expect(res.statusCode).toBe(403);
    expect(reactionDoc("orig")).toBeUndefined();
  });

  it("an incomplete account (the account gate) can neither react nor take one back", async () => {
    for (const kind of ["unverified", "noage", "noterms", "bare"]) {
      const put = await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" }, "me", kind);
      expect(put.statusCode, kind).toBe(403);
      expect(put.json().error.code, kind).toBe("account_incomplete");
      expect((await s.call("DELETE", "/v1/posts/orig/reaction", undefined, "me", kind)).statusCode, kind).toBe(403);
      expect((await s.call("PUT", "/v1/posts/orig/like", undefined, "me", kind)).statusCode, kind).toBe(403);
    }
    expect(reactionDoc("orig")).toBeUndefined();
  });
});

describe("the old like routes (aliases)", () => {
  it("PUT likes and DELETE takes back, with LikeResult, keeping likedBy and counts in step", async () => {
    let res = await s.call("PUT", "/v1/posts/orig/like");
    expect(res.json()).toEqual({ liked: true, likeCount: 1 });
    expect(reactionDoc("orig")).toMatchObject({ type: "like" });
    expect(post()).toMatchObject({ likedBy: ["me"], reactionCounts: { like: 1 }, reactionCount: 1 });
    res = await s.call("DELETE", "/v1/posts/orig/like");
    expect(res.json()).toEqual({ liked: false, likeCount: 0 });
    expect(reactionDoc("orig")).toBeUndefined();
    expect(post().likedBy).toEqual([]);
  });

  it("PUT replaces another reaction with a like; DELETE removes whatever the caller had", async () => {
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "fire" });
    expect((await s.call("PUT", "/v1/posts/orig/like")).json()).toEqual({ liked: true, likeCount: 1 });
    expect(reactionDoc("orig")!.type).toBe("like");
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "wow" });
    expect((await s.call("DELETE", "/v1/posts/orig/like")).json()).toEqual({ liked: false, likeCount: 0 });
    expect(reactionDoc("orig")).toBeUndefined();
  });

  it("likeCount is everyone who reacted, whatever the type", async () => {
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "fire" }, "a");
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "love" }, "b");
    expect((await s.call("PUT", "/v1/posts/orig/like")).json()).toEqual({ liked: true, likeCount: 3 });
  });

  it("works on posts that only have likedBy (before the backfill), counting those likes as likes", async () => {
    s.store.put("posts/old", { kind: "text", authorId: "pat", likedBy: ["x", "y"], repostedBy: [] });
    expect((await s.call("PUT", "/v1/posts/old/like")).json()).toEqual({ liked: true, likeCount: 3 });
    expect(post("old")).toMatchObject({ likedBy: ["x", "y", "me"], reactionCounts: { like: 3 }, reactionCount: 3 });
    // A legacy liker who changes to fire isn't counted twice.
    s.store.put("posts/old2", { kind: "text", authorId: "pat", likedBy: ["me", "y"] });
    const res = await s.call("PUT", "/v1/posts/old2/reaction", { type: "fire" });
    expect(res.json()).toEqual({ reaction: "fire", counts: { like: 1, fire: 1 }, total: 2, top: ["like", "fire"] });
    // S2: fire isn't a 👍, so the uid leaves likedBy.
    expect(post("old2").likedBy).toEqual(["y"]);
    // The new document is marked `backfill: true`, so the notification trigger sees no news: the author
    // was told about the like already (review 2026-12-10, "type switch from an old like").
    expect(s.store.doc("posts/old2/reactions/me")).toMatchObject({ type: "fire", backfill: true });
    // A brand-new reaction is not marked.
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "fire" });
    expect(reactionDoc("orig")!.backfill).toBeUndefined();
    // A legacy liker taking their like back, with no document to delete.
    s.store.put("posts/old3", { kind: "text", authorId: "pat", likedBy: ["me", "y"] });
    expect((await s.call("DELETE", "/v1/posts/old3/like")).json()).toEqual({ liked: false, likeCount: 1 });
    expect(post("old3").likedBy).toEqual(["y"]);
    // Liking again when already in likedBy writes nothing.
    s.store.put("posts/old4", { kind: "text", authorId: "pat", likedBy: ["me"] });
    expect((await s.call("PUT", "/v1/posts/old4/like")).json()).toEqual({ liked: true, likeCount: 1 });
    expect(post("old4").reactionCounts).toBeUndefined();
  });
});

describe("GET /v1/posts/state", () => {
  it("gives myReaction and the reactions, a repost's from its original, with the old fields", async () => {
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "fire" });
    await s.call("PUT", "/v1/posts/orig/reaction", { type: "like" }, "x");
    const res = await s.call("GET", "/v1/posts/state?ids=orig,r_orig_sam,mine,nope");
    expect(res.statusCode).toBe(200);
    const both = {
      myReaction: "fire",
      reactions: { counts: { like: 1, fire: 1 }, total: 2, top: ["like", "fire"] },
      liked: true,
      reposted: false,
      canRepost: true,
      likeCount: 2,
      repostCount: 0,
    };
    expect(res.json()).toEqual({
      orig: both,
      r_orig_sam: both,
      mine: { myReaction: null, reactions: { counts: {}, total: 0, top: [] }, liked: false, reposted: false, canRepost: false, likeCount: 0, repostCount: 0 },
    });
  });

  it("reads a legacy like as myReaction like", async () => {
    s.store.put("posts/old", { authorId: "pat", likedBy: ["me", "y"] });
    const res = await s.call("GET", "/v1/posts/state?ids=old");
    expect(res.json().old).toMatchObject({ myReaction: "like", liked: true, likeCount: 2, reactions: { total: 2, counts: { like: 2 } } });
  });

  it("leaves out a private post the caller can't see (it used to give its counts)", async () => {
    s.store.put("posts/secret", { authorId: "pat", private: true, reactionCounts: { like: 4 }, reactionCount: 4 });
    s.store.put("posts/r_secret_sam", { kind: "repost", authorId: "sam", repostOf: { postId: "secret", authorId: "pat" } });
    let res = await s.call("GET", "/v1/posts/state?ids=secret,r_secret_sam,orig");
    expect(Object.keys(res.json())).toEqual(["orig"]);
    s.store.put("users/me/follows/user_pat", { key: "user_pat" });
    res = await s.call("GET", "/v1/posts/state?ids=secret,r_secret_sam,orig");
    expect(Object.keys(res.json()).sort()).toEqual(["orig", "r_secret_sam", "secret"]);
    expect(res.json().secret.reactions.total).toBe(4);
    // The author sees their own.
    s.store.put("posts/ownsecret", { authorId: "me", private: true });
    expect(Object.keys((await s.call("GET", "/v1/posts/state?ids=ownsecret")).json())).toEqual(["ownsecret"]);
  });
});

describe("comments on a player's post", () => {
  beforeEach(() => {
    s.store.put("posts/orig/comments/c1", { body: "Nice", authorId: "sam", authorName: "Sam" });
  });
  const url = "/v1/posts/orig/comments/c1";

  it("reacts, changes, and takes back, with the totals on the comment and likedBy in step", async () => {
    let res = await s.call("PUT", `${url}/reaction`, { type: "clap" });
    expect(res.json()).toEqual({ reaction: "clap", counts: { clap: 1 }, total: 1, top: ["clap"] });
    expect(s.store.doc("posts/orig/comments/c1/reactions/me")).toMatchObject({ uid: "me", type: "clap" });
    expect(s.store.doc("posts/orig/comments/c1")).toMatchObject({ reactionCounts: { clap: 1 }, reactionCount: 1, likedBy: [] });
    res = await s.call("PUT", `${url}/reaction`, { type: "like" });
    expect(res.json().counts).toEqual({ like: 1 });
    expect(s.store.doc("posts/orig/comments/c1")!.likedBy).toEqual(["me"]);
    await s.call("PUT", `${url}/reaction`, { type: "wow" });
    expect(s.store.doc("posts/orig/comments/c1")!.likedBy).toEqual([]);
    await s.call("PUT", `${url}/reaction`, { type: "like" });
    // The same twice: nothing changes.
    const before = structuredClone(s.store.doc("posts/orig/comments/c1"));
    await s.call("PUT", `${url}/reaction`, { type: "like" });
    expect(s.store.doc("posts/orig/comments/c1")).toEqual(before);
    res = await s.call("DELETE", `${url}/reaction`);
    expect(res.json()).toEqual({ reaction: null, counts: {}, total: 0, top: [] });
    expect(s.store.doc("posts/orig/comments/c1/reactions/me")).toBeUndefined();
    expect(s.store.doc("posts/orig/comments/c1")).toMatchObject({ reactionCount: 0, likedBy: [] });
  });

  it("validates the body and the ids, and needs a caller and an existing comment", async () => {
    expect((await s.call("PUT", `${url}/reaction`, { type: "meh" })).statusCode).toBe(400);
    expect((await s.call("PUT", `${url}/reaction`, {})).statusCode).toBe(400);
    expect((await s.call("PUT", `${url}/reaction`, { type: "like" }, null)).statusCode).toBe(401);
    expect((await s.call("PUT", "/v1/posts/orig/comments/nope/reaction", { type: "like" })).statusCode).toBe(404);
    expect((await s.call("DELETE", "/v1/posts/orig/comments/nope/reaction")).statusCode).toBe(404);
    expect((await s.call("PUT", "/v1/posts/__x__/comments/c1/reaction", { type: "like" })).statusCode).toBe(400);
  });

  it("a comment whose post is missing is a 404 now (it used to be skipped)", async () => {
    s.store.put("posts/gone/comments/c1", { body: "Hi", authorId: "sam" });
    expect((await s.call("PUT", "/v1/posts/gone/comments/c1/reaction", { type: "like" })).statusCode).toBe(404);
    expect((await s.call("DELETE", "/v1/posts/gone/comments/c1/reaction")).statusCode).toBe(404);
    expect((await s.call("PUT", "/v1/posts/gone/comments/c1/like")).statusCode).toBe(404);
  });

  it("follows the post's visibility: a private profile's comments are for followers", async () => {
    s.store.put("posts/secret", { kind: "text", authorId: "pat", private: true });
    s.store.put("posts/secret/comments/c", { body: "Hi", authorId: "pat" });
    expect((await s.call("PUT", "/v1/posts/secret/comments/c/reaction", { type: "like" })).statusCode).toBe(404);
    expect((await s.call("PUT", "/v1/posts/secret/comments/c/like")).statusCode).toBe(403);
    // No reaction of their own: the same 404 as a PUT (S3 narrowed).
    expect((await s.call("DELETE", "/v1/posts/secret/comments/c/reaction")).statusCode).toBe(404);
    expect((await s.call("DELETE", "/v1/posts/secret/comments/c/like")).statusCode).toBe(403);
    s.store.put("users/me/follows/user_pat", { key: "user_pat" });
    expect((await s.call("PUT", "/v1/posts/secret/comments/c/reaction", { type: "like" })).statusCode).toBe(200);
  });

  it("refuses a pair blocked either way with the comment's or the post's author on react, but taking one back stays allowed (S3)", async () => {
    const mine = () => s.store.doc("posts/orig/comments/c1/reactions/me");
    const react = { uid: "me", type: "like", createdAt: new Date(now), updatedAt: new Date(now) };
    s.store.put("users/me/blocks/sam", { blockedAt: new Date(now) });
    expect((await s.call("PUT", `${url}/reaction`, { type: "like" })).statusCode).toBe(403);
    s.store.put("posts/orig/comments/c1/reactions/me", react);
    s.store.put("posts/orig/comments/c1", { ...s.store.doc("posts/orig/comments/c1")!, reactionCounts: { like: 1 }, reactionCount: 1, likedBy: ["me"] });
    expect((await s.call("DELETE", `${url}/reaction`)).statusCode).toBe(200);
    expect(mine()).toBeUndefined();
    expect(s.store.doc("posts/orig/comments/c1")).toMatchObject({ reactionCount: 0, likedBy: [] });
    s.store.docs.delete("users/me/blocks/sam");
    s.store.put("users/me/blocks/pat", { blockedAt: new Date(now) });
    expect((await s.call("PUT", `${url}/reaction`, { type: "like" })).statusCode).toBe(403);
    s.store.put("posts/orig/comments/c1/reactions/me", react);
    s.store.put("posts/orig/comments/c1", { ...s.store.doc("posts/orig/comments/c1")!, reactionCounts: { like: 1 }, reactionCount: 1, likedBy: ["me"] });
    expect((await s.call("DELETE", `${url}/like`)).statusCode).toBe(200);
    expect(mine()).toBeUndefined();
  });

  it("muted and incomplete accounts are refused; a muted one can still take a reaction back", async () => {
    await s.call("PUT", `${url}/reaction`, { type: "like" });
    s.store.put("limits/me", { mutedUntil: new Date(now + 60_000) });
    expect((await s.call("PUT", `${url}/reaction`, { type: "fire" })).statusCode).toBe(429);
    expect((await s.call("DELETE", `${url}/reaction`)).statusCode).toBe(200);
    s.store.put("limits/me", { suspended: true });
    expect((await s.call("PUT", `${url}/like`)).statusCode).toBe(403);
    const gate = await s.call("PUT", `${url}/reaction`, { type: "like" }, "me", "noterms");
    expect(gate.json().error.code).toBe("account_incomplete");
  });

  it("the like aliases still work, replace another type, and count legacy likes", async () => {
    s.store.put("posts/orig/comments/old", { body: "x", authorId: "sam", likedBy: ["pat"] });
    let res = await s.call("PUT", "/v1/posts/orig/comments/old/like");
    expect(res.json()).toEqual({ liked: true, likeCount: 2 });
    res = await s.call("PUT", "/v1/posts/orig/comments/old/like");
    expect(res.json()).toEqual({ liked: true, likeCount: 2 });
    await s.call("PUT", "/v1/posts/orig/comments/old/reaction", { type: "fire" });
    expect((await s.call("PUT", "/v1/posts/orig/comments/old/like")).json()).toEqual({ liked: true, likeCount: 2 });
    res = await s.call("DELETE", "/v1/posts/orig/comments/old/like");
    expect(res.json()).toEqual({ liked: false, likeCount: 1 });
    expect(s.store.doc("posts/orig/comments/old")!.likedBy).toEqual(["pat"]);
  });

  it("stops at the cap", async () => {
    s.store.put("posts/orig/comments/busy", { body: "x", authorId: "sam", reactionCounts: { like: postReactionMax }, reactionCount: postReactionMax });
    const res = await s.call("PUT", "/v1/posts/orig/comments/busy/reaction", { type: "like" });
    expect(res.statusCode).toBe(412);
  });
});
