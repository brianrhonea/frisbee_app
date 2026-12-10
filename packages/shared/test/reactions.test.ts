// Reactions (reactions.ts) and the single Home feed's mixing (home_feed.ts).
// The app's ports are checked against fixtures/post_reactions and
// fixtures/home_feed once lane B writes them (see the contract doc).
import { describe, expect, it } from "vitest";
import {
  applyReaction,
  interleaveSuggested,
  isReactionType,
  reactionEmoji,
  reactionLabel,
  reactionTypes,
  setReactionRequestSchema,
  suggestedFeedKey,
  suggestedScore,
  summarizeReactions,
  teamFeedKey,
  userFeedKey,
  type SuggestedItem,
} from "../src/index.js";

describe("reaction types", () => {
  it("offers the owner's six, like first", () => {
    expect([...reactionTypes]).toEqual(["like", "love", "fire", "clap", "haha", "wow"]);
    expect(reactionTypes.map((t) => reactionEmoji[t]).join("")).toBe("👍❤️🔥👏😂😮");
    for (const t of reactionTypes) expect(reactionLabel[t]).toMatch(/^[A-Z][a-z]+$/);
  });

  it("accepts only known types", () => {
    expect(isReactionType("fire")).toBe(true);
    for (const v of ["", "Fire", "angry", "👍", null, 1, undefined]) expect(isReactionType(v)).toBe(false);
    expect(setReactionRequestSchema.safeParse({ type: "wow" }).success).toBe(true);
    expect(setReactionRequestSchema.safeParse({ type: "angry" }).success).toBe(false);
    expect(setReactionRequestSchema.safeParse({}).success).toBe(false);
    expect(setReactionRequestSchema.safeParse({ type: "like", uid: "someone-else" }).success).toBe(false);
  });
});

describe("summarizeReactions", () => {
  it("totals and ranks, ties in picker order, at most three", () => {
    expect(summarizeReactions({ wow: 2, like: 2, fire: 5, haha: 1 })).toEqual({
      counts: { wow: 2, like: 2, fire: 5, haha: 1 },
      total: 10,
      top: ["fire", "like", "wow"],
    });
  });

  it("drops unknown types and bad counts", () => {
    expect(summarizeReactions({ like: 1, angry: 9, love: -3, fire: 1.5, clap: "4", wow: 0 })).toEqual({
      counts: { like: 1 },
      total: 1,
      top: ["like"],
    });
  });

  it("reads anything missing or malformed as none", () => {
    for (const v of [undefined, null, 3, "x", []]) expect(summarizeReactions(v)).toEqual({ counts: {}, total: 0, top: [] });
  });
});

describe("applyReaction", () => {
  it("adds, changes and removes one person's reaction", () => {
    expect(applyReaction({}, null, "like")).toEqual({ like: 1 });
    expect(applyReaction({ like: 1 }, "like", "fire")).toEqual({ fire: 1 });
    expect(applyReaction({ like: 3, fire: 1 }, "fire", null)).toEqual({ like: 3 });
  });

  it("changes nothing for the same reaction again", () => {
    expect(applyReaction({ like: 2 }, "like", "like")).toEqual({ like: 2 });
    expect(applyReaction({ like: 2 }, null, null)).toEqual({ like: 2 });
  });

  it("never goes below zero and doesn't change its input", () => {
    const before = { love: 1 };
    expect(applyReaction(before, "fire", null)).toEqual({ love: 1 });
    expect(applyReaction(before, "love", null)).toEqual({});
    expect(before).toEqual({ love: 1 });
  });
});

describe("interleaveSuggested", () => {
  const keys = { main: (m: string) => m, suggested: (s: string) => s };
  const main = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];
  const flat = (xs: { suggested: boolean; item: string }[]) => xs.map((x) => (x.suggested ? `*${x.item}` : x.item));

  it("puts one suggestion after every five posts", () => {
    expect(flat(interleaveSuggested(main, ["s1", "s2", "s3"], keys, { mainEnded: false }))).toEqual([
      "a", "b", "c", "d", "e", "*s1", "f", "g", "h", "i", "j", "*s2", "k",
    ]);
  });

  it("adds the rest at the end only once the feed has ended", () => {
    expect(flat(interleaveSuggested(["a", "b"], ["s1", "s2"], keys, { mainEnded: true }))).toEqual(["a", "b", "*s1", "*s2"]);
    expect(flat(interleaveSuggested(["a", "b"], ["s1", "s2"], keys, { mainEnded: false }))).toEqual(["a", "b"]);
  });

  it("shows only suggestions in an empty feed", () => {
    expect(flat(interleaveSuggested([], ["s1"], keys, { mainEnded: true }))).toEqual(["*s1"]);
  });

  it("drops suggestions already in the feed or repeated", () => {
    expect(flat(interleaveSuggested(["a", "b"], ["b", "s1", "s1"], keys, { every: 1, mainEnded: true }))).toEqual([
      "a", "*s1", "b",
    ]);
  });

  it("treats a bad spacing as one", () => {
    expect(flat(interleaveSuggested(["a", "b"], ["s1", "s2"], keys, { every: 0, mainEnded: false }))).toEqual(["a", "*s1", "b", "*s2"]);
  });
});

describe("suggested posts", () => {
  it("ranks engagement over age", () => {
    const fresh = suggestedScore({ reactionCount: 4, commentCount: 0, repostCount: 0, hoursOld: 1 });
    const old = suggestedScore({ reactionCount: 4, commentCount: 0, repostCount: 0, hoursOld: 48 });
    const talked = suggestedScore({ reactionCount: 0, commentCount: 3, repostCount: 0, hoursOld: 1 });
    expect(fresh).toBeGreaterThan(old);
    expect(talked).toBeGreaterThan(fresh);
    expect(suggestedScore({ reactionCount: 0, commentCount: 0, repostCount: 0, hoursOld: -5 })).toBe(0);
  });

  it("keys match the feed's", () => {
    const user: SuggestedItem = { kind: "user", post: { id: "p1", likeCount: 0, repostCount: 0 } };
    const team: SuggestedItem = { kind: "team", teamId: "t1", teamName: "Haze", post: { id: "p2" } };
    expect(suggestedFeedKey(user)).toBe(userFeedKey("p1"));
    expect(suggestedFeedKey(team)).toBe(teamFeedKey("t1", "p2"));
    expect(teamFeedKey("t1", "p2")).toBe("team/t1/p2");
  });
});
