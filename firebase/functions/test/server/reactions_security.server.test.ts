// The security review's follow-ups to reactions (contract reactions-and-home-feed section 8b), against the
// Firestore emulator (npm run test:server): the push cooldown that survives a retract, a type switch from
// an old like that doesn't notify again, folded notices removed with a deleted team post or comment, and the
// backfill's transactional recount.

import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import type { Messaging } from "firebase-admin/messaging";
import { describe, expect, it, vi } from "vitest";

import { cleanUpTeamComment, cleanUpTeamPost } from "../../src/follows/functions";
import { cooldownRecordMs } from "../../src/notifications/deliver";
import { reactionPushCooldownMs, reactorPushCooldownMs } from "../../src/notifications/model";
import { notifyCommentReaction, notifyPostReaction, notifyTeamCommentReaction, notifyTeamPostReaction } from "../../src/notifications/triggers";
import { createMissing, recount, retryAborted } from "../../scripts/backfill-reactions";

vi.setConfig({ testTimeout: 60000 });

initializeApp({ projectId: "demo-frisbee" });
const db = getFirestore();

let sent = 0;
const messaging = {
  sendEach: async (messages: unknown[]) => {
    sent += messages.length;
    return { successCount: messages.length, failureCount: 0, responses: messages.map(() => ({ success: true })) };
  },
} as unknown as Messaging;
const entry = (uid: string, id: string) => db.doc(`users/${uid}/notifications/${id}`).get();
const react = (uid: string, type = "like", extra: Record<string, unknown> = {}) => ({ uid, type, createdAt: new Date(), updatedAt: new Date(), ...extra });
const run = `rs${Date.now()}`;

/** A person with a phone, so a push is counted in [sent]. */
async function withDevice(uid: string) {
  await db.doc(`users/${uid}/devices/${uid}-phone`).set({ platform: "ios" });
}

describe("push cooldown: react, take back, react again is one push", () => {
  const kinds = [
    {
      name: "player post",
      reactionPath: (u: string) => `posts/${run}_pp/reactions/${u}`,
      seed: async (author: string) => db.doc(`posts/${run}_pp`).set({ authorId: author, body: "Hello" }),
      entryId: `likes_${run}_pp`,
      notify: (uid: string, before?: object, after?: object) => notifyPostReaction(db, messaging, { postId: `${run}_pp`, uid, before, after }),
    },
    {
      name: "comment on a player post",
      reactionPath: (u: string) => `posts/${run}_pc/comments/c1/reactions/${u}`,
      seed: async (author: string) => {
        await db.doc(`posts/${run}_pc`).set({ authorId: "someone" });
        await db.doc(`posts/${run}_pc/comments/c1`).set({ authorId: author, body: "Huck it" });
      },
      entryId: `commentLikes_${run}_pc_c1`,
      notify: (uid: string, before?: object, after?: object) => notifyCommentReaction(db, messaging, { postId: `${run}_pc`, commentId: "c1", uid, before, after }),
    },
    {
      name: "team post",
      reactionPath: (u: string) => `teams/${run}_t/posts/tp/reactions/${u}`,
      seed: async (author: string) => db.doc(`teams/${run}_t/posts/tp`).set({ authorId: author, title: "News", body: "b" }),
      entryId: `teamPostReactions_${run}_t_tp`,
      notify: (uid: string, before?: object, after?: object) => notifyTeamPostReaction(db, messaging, { teamId: `${run}_t`, postId: "tp", uid, before, after }),
    },
    {
      name: "comment on a team post",
      reactionPath: (u: string) => `teams/${run}_t/posts/tp2/comments/c1/reactions/${u}`,
      seed: async (author: string) => {
        await db.doc(`teams/${run}_t/posts/tp2`).set({ authorId: "someone", title: "x", body: "b" });
        await db.doc(`teams/${run}_t/posts/tp2/comments/c1`).set({ authorId: author, body: "Nice" });
      },
      entryId: `teamPostCommentReactions_${run}_t_tp2_c1`,
      notify: (uid: string, before?: object, after?: object) =>
        notifyTeamCommentReaction(db, messaging, { teamId: `${run}_t`, postId: "tp2", commentId: "c1", uid, before, after }),
    },
  ];

  for (const k of kinds) {
    it(`${k.name}: PUT, DELETE, PUT, DELETE, PUT gives one push, and the feed still shows the reactor`, async () => {
      const author = `${run}_${k.name.replace(/\W/g, "")}_author`;
      const sam = `${run}_sam`;
      const ann = `${run}_ann`;
      await db.doc(`profiles/${sam}`).set({ name: "Sam" });
      await db.doc(`profiles/${ann}`).set({ name: "Ann" });
      await k.seed(author);
      await withDevice(author);
      const start = sent;
      for (let i = 0; i < 3; i++) {
        await db.doc(k.reactionPath(sam)).set(react(sam, "fire"));
        await k.notify(sam, undefined, react(sam, "fire"));
        if (i === 2) break;
        await db.doc(k.reactionPath(sam)).delete();
        await k.notify(sam, react(sam, "fire"), undefined);
        expect((await entry(author, k.entryId)).exists).toBe(false);
      }
      expect(sent - start).toBe(1);
      const e = (await entry(author, k.entryId)).data();
      expect(e?.count).toBe(1);
      expect(e?.items).toHaveLength(1);
      const cd = await db.doc(`users/${author}/reactionPushes/${k.entryId}__${sam}`).get();
      expect(cd.exists).toBe(true);
      // expireAt: a day after the write, for a TTL policy on reactionPushes.expireAt.
      const written = (cd.get("at") as Timestamp).toMillis();
      expect((cd.get("expireAt") as Timestamp).toMillis() - written).toBeGreaterThan(cooldownRecordMs - 60_000);
      expect((cd.get("expireAt") as Timestamp).toMillis() - written).toBeLessThan(cooldownRecordMs + 60_000);

      // Someone else reacting is their own push.
      await db.doc(k.reactionPath(ann)).set(react(ann, "like"));
      await k.notify(ann, undefined, react(ann, "like"));
      expect(sent - start).toBe(2);

      // After the cooldown the same person can push again (both take theirs back first, so the entry starts fresh).
      await db.doc(k.reactionPath(ann)).delete();
      await k.notify(ann, react(ann, "like"), undefined);
      await db.doc(k.reactionPath(sam)).delete();
      await k.notify(sam, react(sam, "fire"), undefined);
      expect((await entry(author, k.entryId)).exists).toBe(false);
      await cd.ref.update({ at: Timestamp.fromMillis(Date.now() - reactionPushCooldownMs - 1000) });
      await db.doc(`users/${author}/reactionPushes/reactor__${sam}`).update({ at: Timestamp.fromMillis(Date.now() - reactorPushCooldownMs - 1000) });
      await db.doc(k.reactionPath(sam)).set(react(sam, "love"));
      await k.notify(sam, undefined, react(sam, "love"));
      expect(sent - start).toBe(3);
      // ... and that push restarts the cooldown.
      await db.doc(k.reactionPath(sam)).delete();
      await k.notify(sam, react(sam, "love"), undefined);
      await db.doc(k.reactionPath(sam)).set(react(sam, "wow"));
      await k.notify(sam, undefined, react(sam, "wow"));
      expect(sent - start).toBe(3);
    });
  }

  it("a person who doesn't want these notices gets neither the entry nor a cooldown record", async () => {
    const author = `${run}_quietauthor`;
    await db.doc(`posts/${run}_qp`).set({ authorId: author, body: "Hello" });
    await db.doc(`users/${author}/settings/notifications`).set({ categories: { social: false } });
    await db.doc(`profiles/${run}_sam`).set({ name: "Sam" });
    await db.doc(`posts/${run}_qp/reactions/${run}_sam`).set(react(`${run}_sam`));
    await notifyPostReaction(db, messaging, { postId: `${run}_qp`, uid: `${run}_sam`, after: react(`${run}_sam`) });
    expect((await entry(author, `likes_${run}_qp`)).exists).toBe(false);
    expect((await db.doc(`users/${author}/reactionPushes/likes_${run}_qp__${run}_sam`).get()).exists).toBe(false);
  });
});

describe("HF1 L3: one reactor, one recipient, many items", () => {
  it("pushes once across items inside the window; the feed still lists every item; another reactor and another recipient push; after the window it pushes again", async () => {
    const author = `${run}_l3author`;
    const other = `${run}_l3other`;
    const sam = `${run}_l3sam`;
    const ann = `${run}_l3ann`;
    await db.doc(`profiles/${sam}`).set({ name: "Sam" });
    await db.doc(`profiles/${ann}`).set({ name: "Ann" });
    await withDevice(author);
    await withDevice(other);
    for (const n of ["a", "b", "c"]) await db.doc(`posts/${run}_l3${n}`).set({ authorId: author, body: `Post ${n}` });
    await db.doc(`posts/${run}_l3o`).set({ authorId: other, body: "Other" });
    const reactOn = async (postId: string, uid: string) => {
      await db.doc(`posts/${postId}/reactions/${uid}`).set(react(uid, "fire"));
      await notifyPostReaction(db, messaging, { postId, uid, after: react(uid, "fire") });
    };
    const start = sent;
    await reactOn(`${run}_l3a`, sam);
    await reactOn(`${run}_l3b`, sam);
    await reactOn(`${run}_l3c`, sam);
    expect(sent - start).toBe(1);
    for (const n of ["a", "b", "c"]) expect((await entry(author, `likes_${run}_l3${n}`)).exists).toBe(true);
    // Someone else is their own push; so is the same reactor on another recipient's post.
    await db.doc(`posts/${run}_l3e`).set({ authorId: author, body: "Post e" });
    await reactOn(`${run}_l3e`, ann);
    expect(sent - start).toBe(2);
    await reactOn(`${run}_l3o`, sam);
    expect(sent - start).toBe(3);
    // After the window the same pair pushes again (on a post not reacted to before).
    await db.doc(`users/${author}/reactionPushes/reactor__${sam}`).update({ at: Timestamp.fromMillis(Date.now() - reactorPushCooldownMs - 1000) });
    await db.doc(`posts/${run}_l3d`).set({ authorId: author, body: "Post d" });
    await reactOn(`${run}_l3d`, sam);
    expect(sent - start).toBe(4);
  });
});

describe("a type switch from a like made before the backfill doesn't notify again", () => {
  it("the document the API makes is marked backfill: true, and the trigger treats it as no news", async () => {
    const author = `${run}_swauthor`;
    await db.doc(`posts/${run}_sw`).set({ authorId: author, body: "Hello", likedBy: [`${run}_old`] });
    await withDevice(author);
    await db.doc(`profiles/${run}_old`).set({ name: "Old Liker" });
    const start = sent;
    // The API wrote { type: "fire", backfill: true } for a person who was in likedBy with no document.
    const doc = react(`${run}_old`, "fire", { backfill: true });
    await db.doc(`posts/${run}_sw/reactions/${run}_old`).set(doc);
    await notifyPostReaction(db, messaging, { postId: `${run}_sw`, uid: `${run}_old`, after: doc });
    expect((await entry(author, `likes_${run}_sw`)).exists).toBe(false);
    expect(sent).toBe(start);
    // A genuinely new reaction still notifies.
    await db.doc(`posts/${run}_sw/reactions/${run}_new`).set(react(`${run}_new`, "fire"));
    await db.doc(`profiles/${run}_new`).set({ name: "New" });
    await notifyPostReaction(db, messaging, { postId: `${run}_sw`, uid: `${run}_new`, after: react(`${run}_new`, "fire") });
    expect((await entry(author, `likes_${run}_sw`)).data()?.count).toBe(1);
  });
});

describe("a deleted team post or team comment takes its folded reaction notices with it", () => {
  it("team post: reactions, its comments' reactions and both authors' notices are removed; a score post with no author is fine", async () => {
    const t = `${run}_dt`;
    const author = `${run}_dtauthor`;
    const cAuthor = `${run}_dtcauthor`;
    await db.doc(`profiles/${run}_sam`).set({ name: "Sam" });
    await db.doc(`teams/${t}/posts/p`).set({ authorId: author, title: "News", body: "b" });
    await db.doc(`teams/${t}/posts/p/comments/c`).set({ authorId: cAuthor, body: "Nice" });
    await db.doc(`teams/${t}/posts/p/reactions/${run}_sam`).set(react(`${run}_sam`));
    await db.doc(`teams/${t}/posts/p/comments/c/reactions/${run}_sam`).set(react(`${run}_sam`));
    await notifyTeamPostReaction(db, messaging, { teamId: t, postId: "p", uid: `${run}_sam`, after: react(`${run}_sam`) });
    await notifyTeamCommentReaction(db, messaging, { teamId: t, postId: "p", commentId: "c", uid: `${run}_sam`, after: react(`${run}_sam`) });
    expect((await entry(author, `teamPostReactions_${t}_p`)).exists).toBe(true);
    expect((await entry(cAuthor, `teamPostCommentReactions_${t}_p_c`)).exists).toBe(true);

    // The post goes: its comments are deleted by the cleanup (each fires teamPostCommentRemoved in production,
    // which this test calls the same way), then its own reactions and its author's notice.
    await cleanUpTeamComment(db, t, "p", "c", { authorId: cAuthor });
    await cleanUpTeamPost(db, t, "p", { authorId: author });
    expect((await entry(author, `teamPostReactions_${t}_p`)).exists).toBe(false);
    expect((await entry(cAuthor, `teamPostCommentReactions_${t}_p_c`)).exists).toBe(false);
    expect((await db.collection(`teams/${t}/posts/p/reactions`).get()).empty).toBe(true);
    expect((await db.collection(`teams/${t}/posts/p/comments/c/reactions`).get()).empty).toBe(true);

    // A score post has no author: nothing to remove, nothing thrown.
    await expect(cleanUpTeamPost(db, t, "score", { kind: "score" })).resolves.toBeUndefined();
    await expect(cleanUpTeamComment(db, t, "score", "c", undefined)).resolves.toBeUndefined();
  });

  it("team comment deleted alone: its reactions and its author's notice go, the post's stay", async () => {
    const t = `${run}_dt2`;
    const author = `${run}_dt2author`;
    const cAuthor = `${run}_dt2cauthor`;
    await db.doc(`profiles/${run}_sam`).set({ name: "Sam" });
    await db.doc(`teams/${t}/posts/p`).set({ authorId: author, title: "News", body: "b" });
    await db.doc(`teams/${t}/posts/p/comments/c`).set({ authorId: cAuthor, body: "Nice" });
    await db.doc(`teams/${t}/posts/p/reactions/${run}_sam`).set(react(`${run}_sam`));
    await db.doc(`teams/${t}/posts/p/comments/c/reactions/${run}_sam`).set(react(`${run}_sam`));
    await notifyTeamPostReaction(db, messaging, { teamId: t, postId: "p", uid: `${run}_sam`, after: react(`${run}_sam`) });
    await notifyTeamCommentReaction(db, messaging, { teamId: t, postId: "p", commentId: "c", uid: `${run}_sam`, after: react(`${run}_sam`) });
    await db.doc(`teams/${t}/posts/p/comments/c`).delete();
    await cleanUpTeamComment(db, t, "p", "c", { authorId: cAuthor });
    expect((await entry(cAuthor, `teamPostCommentReactions_${t}_p_c`)).exists).toBe(false);
    expect((await db.collection(`teams/${t}/posts/p/comments/c/reactions`).get()).empty).toBe(true);
    expect((await entry(author, `teamPostReactions_${t}_p`)).exists).toBe(true);
    expect((await db.collection(`teams/${t}/posts/p/reactions`).get()).size).toBe(1);
  });
});

describe("backfill: the recount is transactional", () => {
  const at = Timestamp.fromDate(new Date("2026-06-01T12:00:00Z"));

  it("a reaction written by the API while the backfill runs is in the totals (a race)", async () => {
    // The API's transaction: read the item and the person's document, write both, as reactTx does.
    const apiReact = (parentPath: string, uid: string, type: string) =>
      db.runTransaction(async (tx) => {
        const parent = db.doc(parentPath);
        const [p, mine] = await Promise.all([tx.get(parent), tx.get(parent.collection("reactions").doc(uid))]);
        const counts = { ...((p.get("reactionCounts") as Record<string, number> | undefined) ?? {}) };
        if (!mine.exists) counts[type] = (counts[type] ?? 0) + 1;
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        tx.set(parent.collection("reactions").doc(uid), { uid, type, createdAt: at, updatedAt: at });
        tx.update(parent, { reactionCounts: counts, reactionCount: total });
      });

    for (let round = 0; round < 5; round++) {
      const path = `posts/${run}_race${round}`;
      const parent = db.doc(path);
      const likers = Array.from({ length: 30 }, (_, i) => `${run}_r${round}_l${i}`);
      await parent.set({ authorId: "pat", likedBy: likers, createdAt: at });
      const reactors = Array.from({ length: 3 }, (_, i) => `${run}_r${round}_a${i}`);
      await Promise.all([
        (async () => {
          await retryAborted(() => createMissing(db, parent, likers, at));
          await retryAborted(() => recount(db, parent));
        })(),
        // The API reacts one after another (as its per-item queue makes one instance do); only the backfill races them.
        // Many at once pile up on the emulator's lock and stall it (the same stall as the hang in reactions_hang.test.ts).
        (async () => {
          for (const [i, u] of reactors.entries()) await retryAborted(() => apiReact(path, u, i % 2 ? "fire" : "love"));
        })(),
      ]);
      // However the two interleaved, the totals equal the documents: 30 backfilled likes plus 3 API reactions.
      const docs = await db.collection(`${path}/reactions`).get();
      const byType: Record<string, number> = {};
      for (const d of docs.docs) byType[d.get("type")] = (byType[d.get("type")] ?? 0) + 1;
      const after = (await parent.get()).data()!;
      expect(docs.size).toBe(33);
      expect(after.reactionCount).toBe(33);
      expect(after.reactionCounts).toEqual(byType);
    }
  });

  it("a person who took their like back before the batch isn't brought back, and an existing reaction is kept", async () => {
    const parent = db.doc(`posts/${run}_unlike`);
    await parent.set({ authorId: "pat", likedBy: [`${run}_stay`, `${run}_keep`] });
    await db.doc(`posts/${run}_unlike/reactions/${run}_keep`).set({ uid: `${run}_keep`, type: "fire", createdAt: at, updatedAt: at });
    // The plan was made when `${run}_gone` was still in likedBy.
    const made = await createMissing(db, parent, [`${run}_stay`, `${run}_keep`, `${run}_gone`], at);
    expect(made).toBe(1);
    const docs = await db.collection(`posts/${run}_unlike/reactions`).get();
    expect(docs.docs.map((d) => d.id).sort()).toEqual([`${run}_keep`, `${run}_stay`].sort());
    expect((await db.doc(`posts/${run}_unlike/reactions/${run}_keep`).get()).get("type")).toBe("fire");
    expect((await db.doc(`posts/${run}_unlike/reactions/${run}_stay`).get()).data()).toMatchObject({ type: "like", backfill: true });
    expect(await recount(db, parent)).toBe(true);
    expect((await parent.get()).data()).toMatchObject({ reactionCounts: { like: 1, fire: 1 }, reactionCount: 2 });
  });

  it("a parent deleted meanwhile is skipped: nothing is created, and its totals aren't written back", async () => {
    const parent = db.doc(`posts/${run}_deleted`);
    expect(await createMissing(db, parent, [`${run}_x`], at)).toBe(0);
    expect(await recount(db, parent)).toBe(false);
    expect((await parent.get()).exists).toBe(false);
    expect((await db.collection(`posts/${run}_deleted/reactions`).get()).empty).toBe(true);
  });
});
