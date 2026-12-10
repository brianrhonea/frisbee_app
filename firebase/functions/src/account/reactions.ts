// Taking a deleted account's reactions off other people's posts, team posts and
// comments (docs/specifications/contracts/reactions-and-home-feed.md section 4).
// Every reaction is a document `{item}/reactions/{uid}` that also carries `uid`,
// so one collection-group query (`reactions where uid == X`, with the
// single-field index override in firestore.indexes.json) finds them all, comments
// included. Each is deleted and its item's totals fall by one, in a transaction.
// Likes from before the backfill (`likedBy` with no reaction document) are
// taken out of `likedBy` afterwards.

import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";

const reactionTypes = ["like", "love", "fire", "clap", "haha", "wow"] as const;
type Counts = Record<string, number>;

/** People per round of the collection-group query. */
export const roundSize = 500;
/** Transactions running at once within a round. */
const parallel = 25;

/** A stored `reactionCounts` as positive whole numbers of known types. */
function cleanCounts(stored: unknown): Counts {
  const out: Counts = {};
  if (stored && typeof stored === "object") {
    for (const t of reactionTypes) {
      const n = (stored as Record<string, unknown>)[t];
      if (typeof n === "number" && Number.isInteger(n) && n > 0) out[t] = n;
    }
  }
  return out;
}

/**
 * The fields of an item to write once [uid]'s reaction of [type] goes
 * (pure). Totals only change when the item has `reactionCounts` (before the
 * backfill, the likes are its `likedBy`); `likedBy` only on player posts
 * and their comments, which keep it in step.
 */
export function withoutReaction(item: Record<string, unknown>, type: unknown, uid: string, keepsLikedBy: boolean): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  if (item.reactionCounts && typeof item.reactionCounts === "object") {
    const counts = cleanCounts(item.reactionCounts);
    if (typeof type === "string" && (reactionTypes as readonly string[]).includes(type)) {
      const n = (counts[type] ?? 0) - 1;
      if (n > 0) counts[type] = n;
      else delete counts[type];
    }
    patch.reactionCounts = counts;
    patch.reactionCount = Object.values(counts).reduce((a, b) => a + b, 0);
  }
  if (keepsLikedBy && Array.isArray(item.likedBy) && item.likedBy.includes(uid)) {
    patch.likedBy = item.likedBy.filter((u) => u !== uid);
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

/** Player posts and their comments live under `posts/` and keep likedBy. */
const keepsLikedBy = (itemPath: string) => itemPath.startsWith("posts/");

/** Whether the reaction is gone now: deleted here, or already gone. False for a document that isn't [uid]'s. */
async function removeOne(db: Firestore, reaction: DocumentReference, uid: string): Promise<boolean> {
  const item = reaction.parent.parent;
  return db.runTransaction(async (tx) => {
    const [snap, parent] = await Promise.all([tx.get(reaction), item ? tx.get(item) : undefined]);
    if (!snap.exists) return true;
    // Someone else's reaction document can't be reached by this query, but check anyway.
    if (snap.get("uid") !== uid) return false;
    const patch = parent?.exists ? withoutReaction(parent.data() ?? {}, snap.get("type"), uid, keepsLikedBy(item!.path)) : null;
    tx.delete(reaction);
    if (patch && item) tx.update(item, patch);
    return true;
  });
}

/** Runs [fn] over [items], [parallel] at a time; how many it returned true for. */
async function inBatches<T>(items: T[], fn: (item: T) => Promise<boolean | void>): Promise<number> {
  let done = 0;
  for (let i = 0; i < items.length; i += parallel) {
    const results = await Promise.all(items.slice(i, i + parallel).map(fn));
    done += results.filter((r) => r !== false).length;
  }
  return done;
}

/**
 * Deletes every reaction [uid] made and takes it off its item's totals, then
 * the likes they left before the backfill. Rounds of [roundSize] until none
 * are left; a round that removes nothing (a failing document) ends the loop
 * with an error so the deletion is retried, not spun on.
 */
export async function removeReactionsOf(db: Firestore, uid: string): Promise<void> {
  for (let round = 0; round < 10_000; round++) {
    const snap = await db.collectionGroup("reactions").where("uid", "==", uid).limit(roundSize).get();
    if (snap.empty) break;
    const removed = await inBatches(snap.docs, (d) => removeOne(db, d.ref, uid));
    // The query would find the same documents again: stop with an error (the deletion is retried) instead of spinning.
    if (removed === 0) throw new Error(`Removing a deleted account's reactions made no progress (${snap.size} found in round ${round}).`);
  }
  // Likes from before the backfill: in a post's likedBy, with no reaction document to find them by.
  // (A comment's legacy likes would need a collection-group array-contains index; the backfill
  // turns them into reaction documents, which the query above finds. Until it runs they stay,
  // as they did before reactions.)
  for (let round = 0; round < 1000; round++) {
    const snap = await db.collection("posts").where("likedBy", "array-contains", uid).select().limit(roundSize).get();
    if (snap.empty) break;
    const dropped = await inBatches(snap.docs, (d) => dropLegacyLike(db, d.ref, uid));
    if (dropped === 0) throw new Error(`Removing a deleted account's old likes made no progress (${snap.size} found in round ${round}).`);
  }
  for (let round = 0; round < 1000; round++) {
    const snap = await db.collection("posts").where("repostedBy", "array-contains", uid).select().limit(roundSize).get();
    if (snap.empty) break;
    const writer = db.bulkWriter();
    for (const d of snap.docs) void writer.update(d.ref, "repostedBy", FieldValue.arrayRemove(uid));
    await writer.close();
  }
}

/** A like with no reaction document: out of likedBy, and out of the totals if the post has them. */
async function dropLegacyLike(db: Firestore, post: DocumentReference, uid: string): Promise<boolean> {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(post);
    const data = snap.data();
    if (!data) return true;
    const patch = withoutReaction(data, "like", uid, true);
    if (!patch) return false;
    tx.update(post, patch);
    return true;
  });
}
