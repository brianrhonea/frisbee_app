// Reactions on posts, team posts and comments (LinkedIn / Facebook style):
// each person picks one of a fixed set, or none. They replace likes (the
// `likedBy` arrays). Contract: docs/specifications/contracts/reactions-and-home-feed.md.
//
// Stored one document per person, `{parent}/reactions/{uid}` = { uid, type,
// createdAt, updatedAt }, with the totals on the parent: `reactionCounts`
// (by type) and `reactionCount`. Only the API writes either, in one
// transaction; firestore.rules lets no client read or write them. The app
// has the same in lib/domain/models/reactions.dart; fixtures/post_reactions
// keeps the two in step.
import { z } from "zod";

/** The reactions offered, in picker order. The first is what a plain tap gives. */
export const reactionTypes = ["like", "love", "fire", "clap", "haha", "wow"] as const;
export type ReactionType = (typeof reactionTypes)[number];

/** What tapping the reaction button gives (a plain "Like"). */
export const defaultReaction: ReactionType = "like";

export const reactionEmoji: Record<ReactionType, string> = {
  like: "👍",
  love: "❤️",
  fire: "🔥",
  clap: "👏",
  haha: "😂",
  wow: "😮",
};

/** Names for buttons, menus and screen readers. */
export const reactionLabel: Record<ReactionType, string> = {
  like: "Like",
  love: "Love",
  fire: "Fire",
  clap: "Clap",
  haha: "Haha",
  wow: "Wow",
};

export const reactionTypeSchema = z.enum(reactionTypes);

export const isReactionType = (v: unknown): v is ReactionType =>
  typeof v === "string" && (reactionTypes as readonly string[]).includes(v);

/** `PUT …/reaction`: react, or change a reaction. `DELETE …/reaction` removes it. */
export const setReactionRequestSchema = z.strictObject({ type: reactionTypeSchema });
export type SetReactionRequest = z.infer<typeof setReactionRequestSchema>;

/** A parent document's `reactionCounts`: people per reaction (missing reads as 0). */
export type ReactionCounts = Partial<Record<ReactionType, number>>;

/** Most reactions shown next to the total ("👍🔥❤️ 12"). */
export const reactionTopMax = 3;

/** One post's or comment's reactions, as everyone sees them. */
export interface ReactionSummary {
  /** Only types with at least one person; never negative. */
  counts: ReactionCounts;
  /** Everyone who reacted. */
  total: number;
  /** The most used types (up to reactionTopMax), most first, ties in picker order. */
  top: ReactionType[];
}

export const emptyReactions: ReactionSummary = { counts: {}, total: 0, top: [] };

/**
 * A summary from stored counts (a parent's `reactionCounts`, or anything a
 * client got). Unknown types, non-numbers, fractions and counts below 1
 * are dropped, so a bad or half-written document can't show nonsense.
 */
export function summarizeReactions(stored: unknown): ReactionSummary {
  const counts: ReactionCounts = {};
  let total = 0;
  if (stored && typeof stored === "object") {
    for (const type of reactionTypes) {
      const n = (stored as Record<string, unknown>)[type];
      if (typeof n === "number" && Number.isInteger(n) && n > 0) {
        counts[type] = n;
        total += n;
      }
    }
  }
  const top = reactionTypes
    .filter((t) => counts[t])
    .map((t, i) => ({ t, n: counts[t]!, i }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, reactionTopMax)
    .map((x) => x.t);
  return { counts, total, top };
}

/**
 * [counts] after one person goes from reaction [from] to [to] (null is no
 * reaction). The same type twice, or null to null, changes nothing. Never
 * goes below 0. Used by the API inside its transaction and by both clients
 * for the optimistic update.
 */
export function applyReaction(counts: ReactionCounts, from: ReactionType | null, to: ReactionType | null): ReactionCounts {
  const next: ReactionCounts = { ...summarizeReactions(counts).counts };
  if (from === to) return next;
  if (from) {
    const n = (next[from] ?? 0) - 1;
    if (n > 0) next[from] = n;
    else delete next[from];
  }
  if (to) next[to] = (next[to] ?? 0) + 1;
  return next;
}

/** After `PUT|DELETE …/reaction`: the caller's reaction now, and the new totals. */
export interface ReactionResult extends ReactionSummary {
  reaction: ReactionType | null;
}

/** The caller's reaction and the totals for one post (its original's, for a repost). */
export interface ReactionState {
  myReaction: ReactionType | null;
  reactions: ReactionSummary;
}

/** Most posts one `GET /v1/teams/posts/state` asks about (as postStateLimit). */
export const teamPostStateLimit = 50;

/** A team post's reference in a state request: `teamId/postId`. */
export const teamPostRef = (teamId: string, postId: string) => `${teamId}/${postId}`;

/**
 * One team post's state. `canListReactors` says whether the caller may open
 * its "who reacted" list (`GET …/reactions`): false for non-members of youth,
 * private-host and drafted-league teams (owner S1), so clients hide the tap
 * target instead of showing an error. The list route still checks on its own.
 */
export interface TeamPostState extends ReactionState {
  canListReactors: boolean;
}

/** `GET /v1/teams/posts/state?refs=t/p,…`: by ref; posts the caller can't see are left out. */
export type TeamPostStates = Record<string, TeamPostState>;

/**
 * `GET …/comments/reactions/mine`: the caller's reaction on each comment of
 * one post that they reacted to (comments they didn't react to are left
 * out). The totals come with the comments themselves (`reactionCounts`).
 */
export type MyCommentReactions = Record<string, ReactionType>;

/** One person on the "who reacted" list. */
export interface Reactor {
  uid: string;
  name: string;
  photoUrl?: string;
  type: ReactionType;
}

/** People per page of `GET …/reactions`. */
export const reactorPageSize = 50;

/** `GET …/reactions?type=&after=`: newest first; pass `next` back as `after`. */
export interface ReactorPage {
  reactors: Reactor[];
  /** Opaque cursor for the next page, or null at the end. */
  next: string | null;
}

export const reactorPageQuerySchema = z.strictObject({
  type: reactionTypeSchema.optional(),
  after: z.string().max(200).optional(),
});
