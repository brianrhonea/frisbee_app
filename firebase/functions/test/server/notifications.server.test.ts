// Folding by item and taking items back (deliver / retract) against the
// Firestore emulator (npm run test:server).

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import type { Messaging } from "firebase-admin/messaging";
import { describe, expect, it } from "vitest";

import { deliver, removeEntry, retract } from "../../src/notifications/deliver";
import { followRequestNotice, joinRequestNotice, reactionNotice, teamInviteNotice } from "../../src/notifications/model";
import { tournamentInviteNotice } from "../../src/notifications/tournament";
import { notifyCommentReaction, notifyPostReaction, notifyTeamCommentReaction, notifyTeamPostReaction } from "../../src/notifications/triggers";

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();
// No devices are registered, so nothing is ever sent.
const messaging = { sendEach: async () => ({ successCount: 0, failureCount: 0, responses: [] }) } as unknown as Messaging;
const entry = (uid: string, id: string) => db.doc(`users/${uid}/notifications/${id}`).get();

describe("deliver and retract", () => {
  it("counts a reaction, un-react, react as one person, and takes it back", async () => {
    await db.doc("posts/p1").set({ authorId: "owner", body: "Good throws" });
    await db.doc("posts/p1/reactions/sam").set({ uid: "sam", type: "fire" });
    const react = () => reactionNotice({ postId: "p1", post: { body: "Good throws" }, reactorName: "Sam", reactorId: "sam", type: "fire" });
    await deliver(db, messaging, ["owner"], react());
    await deliver(db, messaging, ["owner"], react());
    let e = (await entry("owner", "likes_p1")).data();
    expect(e?.count).toBe(1);
    expect(e?.title).toBe("Sam reacted \u{1F525} to your post");

    await db.doc("posts/p1/reactions/ann").set({ uid: "ann", type: "like" });
    await deliver(db, messaging, ["owner"], reactionNotice({ postId: "p1", post: {}, reactorName: "Ann", reactorId: "ann", type: "like" }));
    e = (await entry("owner", "likes_p1")).data();
    expect(e?.count).toBe(2);
    expect(e?.title).toBe("Ann and 1 other reacted to your post");

    await retract(db, "owner", "likes_p1", "ann");
    e = (await entry("owner", "likes_p1")).data();
    expect(e?.count).toBe(1);
    expect(e?.title).toBe("Sam reacted \u{1F525} to your post");
    await retract(db, "owner", "likes_p1", "sam");
    expect((await entry("owner", "likes_p1")).exists).toBe(false);
  });

  it("doesn't bring back a reaction taken back before the trigger ran", async () => {
    await db.doc("posts/p2").set({ authorId: "owner" });
    await deliver(db, messaging, ["owner"], reactionNotice({ postId: "p2", post: {}, reactorName: "Sam", reactorId: "sam", type: "like" }));
    expect((await entry("owner", "likes_p2")).exists).toBe(false);
  });

  it("counts a request asked several times as one person, and drops it when answered", async () => {
    await db.doc("profiles/owner/followRequests/riley").set({ name: "Riley" });
    const ask = () => followRequestNotice({ requesterId: "riley", name: "Riley", ownerId: "owner" });
    for (let i = 0; i < 4; i++) await deliver(db, messaging, ["owner"], ask());
    const e = (await entry("owner", "followRequests")).data();
    expect(e?.count).toBe(1);
    expect(e?.title).toBe("Riley wants to follow you");
    await retract(db, "owner", "followRequests", "riley");
    expect((await entry("owner", "followRequests")).exists).toBe(false);
  });

  it("keeps a request asked again before the take-back trigger ran", async () => {
    await db.doc("profiles/owner2/followRequests/riley").set({ name: "Riley" });
    await deliver(db, messaging, ["owner2"], followRequestNotice({ requesterId: "riley", name: "Riley", ownerId: "owner2" }));
    // Taken back and asked again; the delete's trigger arrives last.
    const unless = { path: "profiles/owner2/followRequests/riley" };
    await retract(db, "owner2", "followRequests", "riley", unless);
    expect((await entry("owner2", "followRequests")).data()?.count).toBe(1);
    // Really taken back: gone.
    await db.doc("profiles/owner2/followRequests/riley").delete();
    await retract(db, "owner2", "followRequests", "riley", unless);
    expect((await entry("owner2", "followRequests")).exists).toBe(false);
  });

  it("keeps a reaction given again before the take-back's trigger ran", async () => {
    await db.doc("posts/p3").set({ authorId: "owner" });
    await db.doc("posts/p3/reactions/sam").set({ uid: "sam", type: "like" });
    await deliver(db, messaging, ["owner"], reactionNotice({ postId: "p3", post: {}, reactorName: "Sam", reactorId: "sam", type: "like" }));
    await retract(db, "owner", "likes_p3", "sam", { path: "posts/p3/reactions/sam" });
    expect((await entry("owner", "likes_p3")).exists).toBe(true);
  });

  it("leaves entries without items alone, and removes one by id", async () => {
    await db.doc("users/owner/notifications/old").set({ title: "Old", count: 5, read: false });
    await retract(db, "owner", "old", "anyone");
    expect((await entry("owner", "old")).data()?.count).toBe(5);
    await removeEntry(db, "owner", "old");
    expect((await entry("owner", "old")).exists).toBe(false);
  });
});

describe("reaction triggers", () => {
  const run = `rt${Date.now()}`;
  const post = `${run}_post`;
  const react = (uid: string, type = "like", extra: Record<string, unknown> = {}) => ({ uid, type, createdAt: new Date(), updatedAt: new Date(), ...extra });

  it("tell a post's author once per person, never for their own reaction, and retract on delete", async () => {
    const author = `${run}_author`;
    await db.doc(`posts/${post}`).set({ authorId: author, body: "Hello" });
    await db.doc(`profiles/${run}_sam`).set({ name: "Sam" });
    await db.doc(`posts/${post}/reactions/${run}_sam`).set(react(`${run}_sam`, "fire"));
    const added = { postId: post, uid: `${run}_sam`, after: react(`${run}_sam`, "fire") };
    await notifyPostReaction(db, messaging, added);
    // The trigger running twice for the same event changes nothing.
    await notifyPostReaction(db, messaging, added);
    let e = (await entry(author, `likes_${post}`)).data();
    expect(e?.count).toBe(1);
    expect(e?.title).toBe("Sam reacted \u{1F525} to your post");

    // A change of type is quiet.
    await notifyPostReaction(db, messaging, { ...added, before: react(`${run}_sam`, "fire"), after: react(`${run}_sam`, "love") });
    expect((await entry(author, `likes_${post}`)).data()?.count).toBe(1);

    // The author reacting to their own post is not told.
    await db.doc(`posts/${post}/reactions/${author}`).set(react(author));
    await notifyPostReaction(db, messaging, { postId: post, uid: author, after: react(author) });
    expect((await entry(author, `likes_${post}`)).data()?.count).toBe(1);

    // Taken back (the document is gone): retracted.
    await db.doc(`posts/${post}/reactions/${run}_sam`).delete();
    await notifyPostReaction(db, messaging, { postId: post, uid: `${run}_sam`, before: react(`${run}_sam`, "love") });
    expect((await entry(author, `likes_${post}`)).exists).toBe(false);
  });

  it("don't tell about backfilled likes, and skip an item that's gone", async () => {
    const author = `${run}_author2`;
    await db.doc(`posts/${run}_p2`).set({ authorId: author });
    await db.doc(`posts/${run}_p2/reactions/${run}_old`).set(react(`${run}_old`, "like", { backfill: true }));
    await notifyPostReaction(db, messaging, { postId: `${run}_p2`, uid: `${run}_old`, after: react(`${run}_old`, "like", { backfill: true }) });
    expect((await entry(author, `likes_${run}_p2`)).exists).toBe(false);
    await expect(notifyPostReaction(db, messaging, { postId: `${run}_missing`, uid: "x", after: react("x") })).resolves.toBeUndefined();
  });

  it("tell a comment's author, folded per comment", async () => {
    const author = `${run}_cauthor`;
    await db.doc(`posts/${run}_p3`).set({ authorId: "someone" });
    await db.doc(`posts/${run}_p3/comments/c1`).set({ authorId: author, body: "Huck it" });
    await db.doc(`profiles/${run}_ann`).set({ name: "Ann" });
    await db.doc(`posts/${run}_p3/comments/c1/reactions/${run}_ann`).set(react(`${run}_ann`, "clap"));
    const args = { postId: `${run}_p3`, commentId: "c1", uid: `${run}_ann`, after: react(`${run}_ann`, "clap") };
    await notifyCommentReaction(db, messaging, args);
    await notifyCommentReaction(db, messaging, args);
    const id = `commentLikes_${run}_p3_c1`;
    expect((await entry(author, id)).data()?.title).toBe("Ann reacted \u{1F44F} to your comment");
    expect((await entry(author, id)).data()?.count).toBe(1);
    await db.doc(`posts/${run}_p3/comments/c1/reactions/${run}_ann`).delete();
    await notifyCommentReaction(db, messaging, { ...args, after: undefined, before: args.after });
    expect((await entry(author, id)).exists).toBe(false);
  });
});

describe("team post reaction triggers", () => {
  const run = `tr${Date.now()}`;
  const team = `${run}_team`;
  const react = (uid: string, type = "like", extra: Record<string, unknown> = {}) => ({ uid, type, createdAt: new Date(), updatedAt: new Date(), ...extra });

  it("tell a team post's author once per person, quiet on a type change and for their own, retract on delete", async () => {
    const author = `${run}_author`;
    const sam = `${run}_sam`;
    await db.doc(`teams/${team}/posts/tp`).set({ authorId: author, title: "Scrimmage Sunday", body: "b", public: true });
    await db.doc(`profiles/${sam}`).set({ name: "Sam" });
    await db.doc(`teams/${team}/posts/tp/reactions/${sam}`).set(react(sam, "fire"));
    const added = { teamId: team, postId: "tp", uid: sam, after: react(sam, "fire") };
    await notifyTeamPostReaction(db, messaging, added);
    await notifyTeamPostReaction(db, messaging, added);
    const id = `teamPostReactions_${team}_tp`;
    let e = (await entry(author, id)).data();
    expect(e?.count).toBe(1);
    expect(e?.title).toBe("Sam reacted \u{1F525} to your post");
    expect(e?.body).toBe("Scrimmage Sunday");

    await notifyTeamPostReaction(db, messaging, { ...added, before: react(sam, "fire"), after: react(sam, "love") });
    expect((await entry(author, id)).data()?.count).toBe(1);

    await db.doc(`teams/${team}/posts/tp/reactions/${author}`).set(react(author));
    await notifyTeamPostReaction(db, messaging, { teamId: team, postId: "tp", uid: author, after: react(author) });
    expect((await entry(author, id)).data()?.count).toBe(1);

    await db.doc(`teams/${team}/posts/tp/reactions/${sam}`).delete();
    await notifyTeamPostReaction(db, messaging, { teamId: team, postId: "tp", uid: sam, before: react(sam, "love") });
    e = (await entry(author, id)).data();
    expect(e).toBeUndefined();
  });

  it("say nothing for a score post (no author), a backfilled reaction, or a missing post", async () => {
    await db.doc(`teams/${team}/posts/score`).set({ kind: "score", title: "Final", body: "", public: true });
    await notifyTeamPostReaction(db, messaging, { teamId: team, postId: "score", uid: "x", after: react("x") });
    await expect(notifyTeamPostReaction(db, messaging, { teamId: team, postId: "none", uid: "x", after: react("x") })).resolves.toBeUndefined();
    const author = `${run}_a2`;
    await db.doc(`teams/${team}/posts/old`).set({ authorId: author, title: "Old", body: "", public: true });
    await notifyTeamPostReaction(db, messaging, { teamId: team, postId: "old", uid: "y", after: react("y", "like", { backfill: true }) });
    expect((await entry(author, `teamPostReactions_${team}_old`)).exists).toBe(false);
  });

  it("tell a team comment's author, folded per comment, and retract", async () => {
    const author = `${run}_cauthor`;
    const ann = `${run}_ann`;
    await db.doc(`teams/${team}/posts/tp3`).set({ authorId: "someone", title: "t", body: "b" });
    await db.doc(`teams/${team}/posts/tp3/comments/c1`).set({ authorId: author, body: "Huck it" });
    await db.doc(`profiles/${ann}`).set({ name: "Ann" });
    await db.doc(`teams/${team}/posts/tp3/comments/c1/reactions/${ann}`).set(react(ann, "clap"));
    const args = { teamId: team, postId: "tp3", commentId: "c1", uid: ann, after: react(ann, "clap") };
    await notifyTeamCommentReaction(db, messaging, args);
    await notifyTeamCommentReaction(db, messaging, args);
    const id = `teamPostCommentReactions_${team}_tp3_c1`;
    expect((await entry(author, id)).data()?.title).toBe("Ann reacted \u{1F44F} to your comment");
    expect((await entry(author, id)).data()?.count).toBe(1);
    await db.doc(`teams/${team}/posts/tp3/comments/c1/reactions/${ann}`).delete();
    await notifyTeamCommentReaction(db, messaging, { ...args, after: undefined, before: args.after });
    expect((await entry(author, id)).exists).toBe(false);
  });
});

describe("blocked pairs get no notice (I-4)", () => {
  const feed = async (uid: string) => (await db.collection(`users/${uid}/notifications`).get()).size;
  const notices = (actor: string) => ({
    invite: teamInviteNotice({ teamId: "t1", invite: { teamName: "T", invitedBy: actor } }),
    request: joinRequestNotice({ teamId: "t1", teamName: "T", request: { name: "N" }, askerId: actor }),
    tournament: tournamentInviteNotice({ tournamentId: "x1", teamId: "t1", eventName: "E", teamName: "T", replyBy: null, organizerId: actor }),
  });

  for (const kind of ["invite", "request", "tournament"] as const) {
    it(`${kind}: nothing across a block in either direction, delivered otherwise`, async () => {
      // The recipient blocked the actor (stored under both people by the API).
      await db.doc(`users/rec-${kind}/blocks/act-${kind}`).set({ createdAt: new Date() });
      await deliver(db, messaging, [`rec-${kind}`], notices(`act-${kind}`)[kind]);
      expect(await feed(`rec-${kind}`)).toBe(0);
      // The actor blocked the recipient (only the actor's side present).
      await db.doc(`users/actor2-${kind}/blocks/rec2-${kind}`).set({ createdAt: new Date() });
      await deliver(db, messaging, [`rec2-${kind}`], notices(`actor2-${kind}`)[kind]);
      expect(await feed(`rec2-${kind}`)).toBe(0);
      // No block: delivered.
      await deliver(db, messaging, [`rec3-${kind}`], notices(`act3-${kind}`)[kind]);
      expect(await feed(`rec3-${kind}`)).toBe(1);
    });
  }
});
