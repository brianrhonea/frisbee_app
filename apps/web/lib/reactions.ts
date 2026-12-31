import { applyReaction, emptyReactions, type PostState, type ReactionState, type ReactionSummary, type ReactionType, summarizeReactions } from "@stall10/shared";

// Helpers over the shared reaction types (packages/shared/src/reactions.ts):
// the website only adds the fallbacks for an API older than reactions and
// the optimistic update; the rules themselves are the shared ones.

/** Likes only (an API older than reactions): every like is a 👍. */
export function likesAsReactions(count: number | undefined): ReactionSummary {
  const n = typeof count === "number" && count > 0 ? Math.floor(count) : 0;
  return n > 0 ? summarizeReactions({ like: n }) : emptyReactions;
}

/** A post's totals: its reactions, else its likes as 👍 (an older API leaves `reactions` out). */
export function summaryOf(p: { reactions?: ReactionSummary; likeCount?: number } | null | undefined): ReactionSummary {
  if (!p) return emptyReactions;
  return p.reactions ?? likesAsReactions(p.likeCount);
}

/** The caller's reaction and totals from a post state, falling back to `liked` and `likeCount`. */
export function reactionStateOf(s: Pick<PostState, "myReaction" | "reactions" | "liked" | "likeCount">): ReactionState {
  return {
    myReaction: s.myReaction !== undefined ? s.myReaction : s.liked ? "like" : null,
    reactions: s.reactions ?? likesAsReactions(s.likeCount),
  };
}

/** What the totals show right after [from] becomes [to] (before the API answers). */
export function optimistic(summary: ReactionSummary, from: ReactionType | null, to: ReactionType | null): ReactionSummary {
  return summarizeReactions(applyReaction(summary.counts, from, to));
}

/** The same totals as a stable string, to tell whether a live page changed them. */
export const summaryKey = (s: ReactionSummary) => `${s.total}:${s.top.join("")}:${JSON.stringify(s.counts)}`;
