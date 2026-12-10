// Reactions (reactions.ts) and Home's mixing (home_feed.ts) against the
// app's ports (lib/domain/models/reactions.dart, feed_item.dart), on the
// vectors in fixtures/post_reactions and fixtures/home_feed (written by
// apps/mobile/test/shared_fixtures/post_reactions_fixtures_test.dart and
// home_feed_fixtures_test.dart).
import { describe, expect, it } from "vitest";
import {
  applyReaction,
  defaultReaction,
  interleaveSuggested,
  reactionEmoji,
  reactionLabel,
  reactionTopMax,
  reactionTypes,
  suggestedEvery,
  suggestedFeedKey,
  suggestedMax,
  suggestedWindowDays,
  summarizeReactions,
  teamFeedKey,
  userFeedKey,
  type ReactionCounts,
  type ReactionType,
} from "../src/index.js";
import { fixture } from "./shared_fixtures.js";

describe("reaction types match the app (fixtures/post_reactions/types.json)", () => {
  it.each(fixture<{ name: string; types: { type: string; emoji: string; label: string }[]; default: string; topMax: number }>("post_reactions/types.json").cases)(
    "$name",
    (c) => {
      expect(reactionTypes.map((t) => ({ type: t, emoji: reactionEmoji[t], label: reactionLabel[t] }))).toEqual(c.types);
      expect(defaultReaction).toBe(c.default);
      expect(reactionTopMax).toBe(c.topMax);
    },
  );
});

describe("summarizeReactions matches the app (fixtures/post_reactions/summarize.json)", () => {
  it.each(fixture<{ name: string; input: unknown; counts: ReactionCounts; total: number; top: ReactionType[] }>("post_reactions/summarize.json").cases)(
    "$name",
    (c) => {
      expect(summarizeReactions(c.input)).toEqual({ counts: c.counts, total: c.total, top: c.top });
    },
  );
});

describe("applyReaction matches the app (fixtures/post_reactions/apply.json)", () => {
  it.each(
    fixture<{ name: string; counts: ReactionCounts; from: ReactionType | null; to: ReactionType | null; result: ReactionCounts }>("post_reactions/apply.json").cases,
  )("$name", (c) => {
    expect(applyReaction(c.counts, c.from, c.to)).toEqual(c.result);
  });
});

describe("Home's constants and keys match the app (fixtures/home_feed/constants.json)", () => {
  it.each(fixture<Record<string, string | number>>("home_feed/constants.json").cases)("$name", (c) => {
    expect(suggestedMax).toBe(c.suggestedMax);
    expect(suggestedWindowDays).toBe(c.suggestedWindowDays);
    expect(suggestedEvery).toBe(c.suggestedEvery);
    expect(userFeedKey("p1")).toBe(c.userKey);
    expect(teamFeedKey("t1", "p2")).toBe(c.teamKey);
    expect(suggestedFeedKey({ kind: "user", post: { id: "p1", likeCount: 0, repostCount: 0 } })).toBe(c.suggestedUserKey);
    expect(suggestedFeedKey({ kind: "team", teamId: "t1", teamName: "T", post: { id: "p2" } })).toBe(c.suggestedTeamKey);
  });
});

describe("interleaveSuggested matches the app (fixtures/home_feed/interleave.json)", () => {
  interface Case {
    name: string;
    main: string[];
    suggested: string[];
    every: number | null;
    mainEnded: boolean;
    result: { suggested: boolean; item: string }[];
  }
  it.each(fixture<Case>("home_feed/interleave.json").cases)("$name", (c) => {
    const keys = { main: (m: string) => m, suggested: (s: string) => s };
    const options = c.every == null ? { mainEnded: c.mainEnded } : { every: c.every, mainEnded: c.mainEnded };
    expect(interleaveSuggested(c.main, c.suggested, keys, options)).toEqual(c.result);
  });
});
