// The pure part of taking a deleted account's reaction off an item (src/account/reactions.ts).
import { describe, expect, it } from "vitest";

import { withoutReaction } from "../../src/account/reactions";

describe("withoutReaction", () => {
  it("lowers the count of its type and the total, dropping a type that reaches 0", () => {
    expect(withoutReaction({ reactionCounts: { like: 2, fire: 1 }, reactionCount: 3 }, "fire", "u", false)).toEqual({
      reactionCounts: { like: 2 },
      reactionCount: 2,
    });
    expect(withoutReaction({ reactionCounts: { like: 2, fire: 1 }, reactionCount: 3 }, "like", "u", false)).toEqual({
      reactionCounts: { like: 1, fire: 1 },
      reactionCount: 2,
    });
  });

  it("never goes below zero, and ignores an unknown type's count", () => {
    expect(withoutReaction({ reactionCounts: {}, reactionCount: 0 }, "like", "u", false)).toEqual({ reactionCounts: {}, reactionCount: 0 });
    expect(withoutReaction({ reactionCounts: { like: 1 }, reactionCount: 1 }, "weird", "u", false)).toEqual({
      reactionCounts: { like: 1 },
      reactionCount: 1,
    });
  });

  it("takes them out of likedBy only where it is kept, and only when they're in it", () => {
    expect(withoutReaction({ reactionCounts: { like: 2 }, reactionCount: 2, likedBy: ["u", "x"] }, "like", "u", true)).toEqual({
      reactionCounts: { like: 1 },
      reactionCount: 1,
      likedBy: ["x"],
    });
    expect(withoutReaction({ reactionCounts: { like: 1 }, reactionCount: 1, likedBy: ["u"] }, "like", "u", false)).toEqual({
      reactionCounts: {},
      reactionCount: 0,
    });
    expect(withoutReaction({ reactionCounts: { like: 1 }, reactionCount: 1, likedBy: ["x"] }, "like", "u", true)).toMatchObject({ reactionCounts: {} });
    expect(withoutReaction({ reactionCounts: { like: 1 }, reactionCount: 1, likedBy: ["x"] }, "like", "u", true)).not.toHaveProperty("likedBy");
  });

  it("before the backfill (no reactionCounts) only likedBy changes; with nothing to change it says so", () => {
    expect(withoutReaction({ likedBy: ["u", "x"] }, "like", "u", true)).toEqual({ likedBy: ["x"] });
    expect(withoutReaction({ likedBy: ["x"] }, "like", "u", true)).toBeNull();
    expect(withoutReaction({}, "like", "u", false)).toBeNull();
  });

  it("repairs a stored total that disagrees with the counts", () => {
    expect(withoutReaction({ reactionCounts: { like: 3 }, reactionCount: 99 }, "like", "u", false)).toEqual({ reactionCounts: { like: 2 }, reactionCount: 2 });
  });
});
