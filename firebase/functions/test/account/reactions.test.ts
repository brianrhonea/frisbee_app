// The pure part of taking a deleted account's reaction off an item (src/account/reactions.ts).
import { describe, expect, it } from "vitest";

import { removeReactionsOf, withoutReaction } from "../../src/account/reactions";

// A round that removes nothing must stop with an error, not spin (contract section 8b).
describe("removeReactionsOf", () => {
  /** A Firestore stand-in: the collection-group query finds [rounds] pages of documents, then none. */
  const fakeDb = (rounds: number, seen: { exists: boolean; uid: string }) => {
    let queries = 0;
    const docs = [{ ref: { id: "r0", parent: { parent: null } } }, { ref: { id: "r1", parent: { parent: null } } }];
    const empty = { empty: true, size: 0, docs: [] };
    const db = {
      collectionGroup: () => ({ where: () => ({ limit: () => ({ get: async () => (++queries <= rounds ? { empty: false, size: docs.length, docs } : empty) }) }) }),
      collection: () => ({ where: () => ({ select: () => ({ limit: () => ({ get: async () => empty }) }) }) }),
      bulkWriter: () => ({ update: () => undefined, close: async () => undefined }),
      runTransaction: async (fn: (tx: unknown) => Promise<boolean>) =>
        fn({ get: async () => ({ exists: seen.exists, get: () => seen.uid, data: () => ({}) }), delete: () => undefined, update: () => undefined }),
    };
    return { db: db as never, queries: () => queries };
  };

  it("throws when a round finds documents and removes none, after one query, not thousands", async () => {
    const f = fakeDb(1_000_000, { exists: true, uid: "someone-else" });
    await expect(removeReactionsOf(f.db, "u")).rejects.toThrow(/no progress/);
    expect(f.queries()).toBe(1);
  });

  it("keeps going while rounds make progress, and finishes when none are left", async () => {
    const f = fakeDb(3, { exists: true, uid: "u" });
    await expect(removeReactionsOf(f.db, "u")).resolves.toBeUndefined();
    expect(f.queries()).toBe(4);
  });

  it("a reaction already gone by the time it's read counts as removed", async () => {
    const f = fakeDb(2, { exists: false, uid: "u" });
    await expect(removeReactionsOf(f.db, "u")).resolves.toBeUndefined();
    expect(f.queries()).toBe(3);
  });
});

describe("withoutReaction", () => {
  it("lowers the count of its type and the total, dropping a type that reaches 0", () => {
    expect(withoutReaction({ reactionCounts: { like: 2, fire: 1 }, reactionCount: 3 }, "fire", "u", true)).toEqual({
      reactionCounts: { like: 2 },
      reactionCount: 2,
    });
    expect(withoutReaction({ reactionCounts: { like: 2, fire: 1 }, reactionCount: 3 }, "like", "u", true)).toEqual({
      reactionCounts: { like: 1, fire: 1 },
      reactionCount: 2,
    });
  });

  it("never goes below zero, and ignores an unknown type's count", () => {
    expect(withoutReaction({ reactionCounts: {}, reactionCount: 0 }, "like", "u", true)).toEqual({ reactionCounts: {}, reactionCount: 0 });
    expect(withoutReaction({ reactionCounts: { like: 1 }, reactionCount: 1 }, "weird", "u", true)).toEqual({
      reactionCounts: { like: 1 },
      reactionCount: 1,
    });
  });

  it("takes the person out of a stale likedBy on player posts and comments (HF1 follow-up F2), never on team posts", () => {
    const item = { reactionCounts: { like: 2 }, reactionCount: 2, likedBy: ["u", "x"] };
    expect(withoutReaction(item, "like", "u", true)).toEqual({ reactionCounts: { like: 1 }, reactionCount: 1, likedBy: ["x"] });
    expect(withoutReaction(item, "like", "u", false)).toEqual({ reactionCounts: { like: 1 }, reactionCount: 1 });
    // Not in the list: left alone.
    expect(withoutReaction(item, "like", "y", true)).toEqual({ reactionCounts: { like: 1 }, reactionCount: 1 });
  });

  it("with no reactionCounts there is nothing to change", () => {
    expect(withoutReaction({ likedBy: ["x"] }, "like", "u", true)).toBeNull();
    expect(withoutReaction({}, "like", "u", true)).toBeNull();
    // ...except a stale likedBy that still names the person.
    expect(withoutReaction({ likedBy: ["u", "x"] }, "like", "u", true)).toEqual({ likedBy: ["x"] });
  });

  it("repairs a stored total that disagrees with the counts", () => {
    expect(withoutReaction({ reactionCounts: { like: 3 }, reactionCount: 99 }, "like", "u", true)).toEqual({ reactionCounts: { like: 2 }, reactionCount: 2 });
  });
});
