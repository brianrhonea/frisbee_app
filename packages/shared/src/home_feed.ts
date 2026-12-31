// The single Home feed (owner, 2026-12-09; replaces the Your teams /
// Following / Everyone tabs, UI-Q10): posts from people and teams the
// member follows and the member's own teams, newest first, with suggested
// posts mixed in. Contract: docs/specifications/contracts/reactions-and-home-feed.md.
// The app has the same in lib/domain/models/feed_item.dart; fixtures/home_feed
// keeps the two in step.
import type { PublicPost, PublicTeamPost } from "./browse.js";

/** Suggestions `GET /v1/me/suggested` gives at most. */
export const suggestedMax = 30;

/** How far back suggestions look. */
export const suggestedWindowDays = 7;

/** One suggestion in the feed after this many of the member's own posts. */
export const suggestedEvery = 5;

/** A suggested post: a player's, or a public team post. */
export type SuggestedItem =
  | { kind: "user"; post: PublicPost }
  | { kind: "team"; teamId: string; teamName: string; teamPhotoUrl?: string; post: PublicTeamPost };

/** `GET /v1/me/suggested`: best first, one batch (no paging). */
export interface SuggestedPage {
  items: SuggestedItem[];
}

/**
 * Ranking used by the API: engagement over age. [hoursOld] below 0 counts
 * as 0. Comments and reposts weigh twice a reaction.
 */
export function suggestedScore(p: { reactionCount: number; commentCount: number; repostCount: number; hoursOld: number }): number {
  const engagement = Math.max(0, p.reactionCount) + 2 * Math.max(0, p.commentCount) + 2 * Math.max(0, p.repostCount);
  return engagement / Math.pow(Math.max(0, p.hoursOld) + 2, 1.5);
}

/** Where an item sits in the mixed feed. */
export type Placed<M, S> = { suggested: false; item: M } | { suggested: true; item: S };

/**
 * The feed as shown: [main] in its order, with one of [suggested] (in its
 * order) after every [every] main items. Suggestions whose key is already
 * in [main], or repeated, are dropped. Leftover suggestions come after
 * [main] only once it has ended ([mainEnded]: no older pages), so a page
 * still loading doesn't push them up; with an empty feed that's all of them.
 */
export function interleaveSuggested<M, S>(
  main: readonly M[],
  suggested: readonly S[],
  keys: { main: (m: M) => string; suggested: (s: S) => string },
  options: { every?: number; mainEnded: boolean },
): Placed<M, S>[] {
  const every = Math.max(1, Math.floor(options.every ?? suggestedEvery));
  const seen = new Set(main.map(keys.main));
  const extra: S[] = [];
  for (const s of suggested) {
    const k = keys.suggested(s);
    if (seen.has(k)) continue;
    seen.add(k);
    extra.push(s);
  }
  const out: Placed<M, S>[] = [];
  let next = 0;
  main.forEach((m, i) => {
    out.push({ suggested: false, item: m });
    if ((i + 1) % every === 0 && next < extra.length) out.push({ suggested: true, item: extra[next++] });
  });
  if (options.mainEnded) while (next < extra.length) out.push({ suggested: true, item: extra[next++] });
  return out;
}

/** Feed keys both clients use, so a post shows once: `user/{id}`, `team/{teamId}/{postId}`. */
export const userFeedKey = (postId: string) => `user/${postId}`;
export const teamFeedKey = (teamId: string, postId: string) => `team/${teamId}/${postId}`;
export const suggestedFeedKey = (s: SuggestedItem) =>
  s.kind === "user" ? userFeedKey(s.post.id) : teamFeedKey(s.teamId, s.post.id);
