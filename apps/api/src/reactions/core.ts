// Reactions on posts, team posts and comments (docs/specifications/contracts/
// reactions-and-home-feed.md section 1). One person has one reaction per
// item: `{item}/reactions/{uid}` = { uid, type, createdAt, updatedAt }, with
// the totals on the item (`reactionCounts` by type, `reactionCount`). The
// API writes both in one transaction; firestore.rules lets no client
// read or write either.
//
// Player posts and their comments also keep `likedBy` in step while older app
// builds are in use: it holds only the 👍 (like) reactors (owner decision S1/S2,
// contract section 8b), so old builds show the 👍 count and their Like button
// reflects "has liked". Until the
// backfill has run, an item may have `likedBy` and no `reactionCounts`; the
// likes in it count as "like" reactions without a document.
import {
  applyReaction,
  defaultReaction,
  isReactionType,
  postReactionMax,
  type ReactionCounts,
  type ReactionResult,
  type ReactionType,
  summarizeReactions,
} from "@stall10/shared";
import { ApiError } from "../errors.js";
import { type Data, type DocStore, serverTime, type Tx } from "../store.js";

export const people = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/** The reaction a stored document holds, or null when it isn't a known type. */
export function storedType(doc: Data | null | undefined): ReactionType | null {
  const t = doc?.type;
  return isReactionType(t) ? t : null;
}

/**
 * The totals of [parent]: its `reactionCounts`, or, before the backfill,
 * its `likedBy` as "like" reactions (only for items that keep likedBy).
 */
export function countsOf(parent: Data, keepLikedBy: boolean): ReactionCounts {
  const stored = parent.reactionCounts;
  if (stored && typeof stored === "object") return summarizeReactions(stored).counts;
  const likes = keepLikedBy ? people(parent.likedBy).length : 0;
  return likes > 0 ? { like: likes } : {};
}

/** The caller's reaction on an item: their document's type, else (legacy) a like in likedBy. */
export function currentReaction(reaction: Data | null, parent: Data, uid: string, keepLikedBy: boolean): ReactionType | null {
  const type = storedType(reaction);
  if (type) return type;
  return keepLikedBy && people(parent.likedBy).includes(uid) ? "like" : null;
}

export interface ReactArgs {
  /** The item (post, team post or comment): its path and what was read of it. */
  parentPath: string;
  parent: Data;
  /** `{parentPath}/reactions/{uid}`. */
  reactionPath: string;
  uid: string;
  /** The reaction to end up with, or null to take theirs back. */
  to: ReactionType | null;
  /** Keep `likedBy` in step (player posts and their comments). */
  keepLikedBy: boolean;
  /** "post" or "comment", for the cap's message. */
  noun: string;
}

/**
 * Sets or removes [uid]'s reaction inside [tx]: reads their reaction
 * document, then writes the document and the item's totals together.
 * The same reaction again, or removing none, writes nothing. Past the cap
 * only a change of type, or removing, is allowed (412).
 */
export async function reactTx(tx: Tx, a: ReactArgs): Promise<ReactionResult> {
  const doc = await tx.get(a.reactionPath);
  const from = currentReaction(doc, a.parent, a.uid, a.keepLikedBy);
  const before = countsOf(a.parent, a.keepLikedBy);
  const summaryBefore = summarizeReactions(before);
  if (from === a.to) return { reaction: from, ...summaryBefore };
  if (from === null && summaryBefore.total >= postReactionMax) {
    throw new ApiError("failed_precondition", `This ${a.noun} can't take more reactions.`);
  }
  const counts = applyReaction(before, from, a.to);
  const summary = summarizeReactions(counts);
  const patch: Data = { reactionCounts: summary.counts, reactionCount: summary.total };
  if (a.keepLikedBy) {
    const liked = people(a.parent.likedBy);
    const without = liked.filter((u) => u !== a.uid);
    // Only 👍 reactors are in likedBy: changing to another type takes the uid out, changing to 👍 puts it in.
    patch.likedBy = a.to === defaultReaction ? [...without, a.uid] : without;
  }
  if (a.to) {
    if (doc) tx.merge(a.reactionPath, { uid: a.uid, type: a.to, updatedAt: serverTime });
    else {
      // A like from before the backfill (in likedBy, with no document) that changes type:
      // the author was told about it already, so the new document is marked as a backfilled
      // one and the notification trigger treats it as no news (reactionChange).
      const legacy = from !== null;
      tx.set(a.reactionPath, { uid: a.uid, type: a.to, createdAt: serverTime, updatedAt: serverTime, ...(legacy ? { backfill: true } : {}) });
    }
  } else {
    tx.delete(a.reactionPath);
  }
  tx.update(a.parentPath, patch);
  return { reaction: a.to, ...summary };
}

/** The `likeCount` and `liked` an older build reads after a PUT or DELETE …/like. */
export const likeResult = (r: ReactionResult) => ({ liked: r.reaction !== null, likeCount: r.total });

const queues = new Map<string, Promise<unknown>>();

/**
 * Runs [fn] after the ones already queued under [key] on this instance.
 * Reactions to one item all read and then write its totals; two such
 * transactions at once deadlock on Firestore's locks and one is aborted,
 * so a popular post's reactions on one instance wait in line instead of
 * fighting. (Other instances still contend; [retryContention] covers that.)
 */
export function inLine<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  const tail = run.catch(() => undefined);
  queues.set(key, tail);
  void tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return run;
}

/**
 * `store.transact(fn)` for a reaction on the item [key] (its path): in line on
 * this instance, and run again when aborted for contention.
 */
export const reactionTransact = <T>(store: DocStore, key: string, fn: (tx: Tx) => Promise<T>): Promise<T> =>
  inLine(key, () =>
    withTimeout(() => retryContention(() => withTimeout(() => store.transact(fn), reactionTimeouts.attemptMs)), reactionTimeouts.totalMs),
  );

/**
 * How long one transaction attempt, and a whole reaction write with its retries, may take before the request
 * gets a 503 (mutable for tests). Without a bound, one transaction that never answers (a lock wait on the
 * emulator, a lost connection) would hold its item's line forever and every later reaction to that item would
 * hang behind it.
 */
export const reactionTimeouts = { attemptMs: 10_000, totalMs: 25_000 };

/** [fn]'s result, or a 503 once [ms] have passed; the work itself isn't cancelled (a transaction is atomic either way). */
export function withTimeout<T>(fn: () => Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new ApiError("unavailable", "That took too long. Try again in a moment.")), ms);
    fn().then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** Firestore's ABORTED (contention on a hot document), in either of the SDK's spellings. */
const contended = (e: unknown) => {
  const err = e as { code?: unknown; message?: unknown } | null;
  return err?.code === 10 || err?.code === "aborted" || /ABORTED|lock timeout|too much contention/i.test(String(err?.message ?? ""));
};

/**
 * Runs [fn] again, with jittered waits, when its transaction was aborted
 * for contention. A popular post takes many reactions at once, all writing
 * the same totals, and the SDK's own few retries can run out; the caller's
 * request has no other way to succeed, so it waits its turn here.
 */
export async function retryContention<T>(
  fn: () => Promise<T>,
  attempts = 6,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= attempts || !contended(e)) throw e;
      await wait(Math.round((100 + Math.random() * 200) * i));
    }
  }
}
