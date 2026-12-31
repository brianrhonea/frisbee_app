// Automatic score posts on the website (tournament-dashboard G3): how a post of kind "score" reads and where
// it links. Pure. The shared isScorePost decides whether a post is one; a score map that is missing a name
// reads as an ordinary post (its generated body shows as text). The app mirrors the labels and the link.
import { isScorePost, parseTournamentKey } from "@stall10/shared";

/** What a score row shows, and where it goes. */
export interface ScoreView {
  teamA: string;
  teamB: string;
  scoreA: number;
  scoreB: number;
  /** "Club Women · Pool A" (either part left out when empty). */
  meta: string;
  /** The event's page, opened on that game (?division= and ?game=); a group's pickup event adds ?host=. */
  href: string;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** The score row for [post], or null when it is not a well-formed score post (show its body as text). */
export function scoreViewOf(input: object | null | undefined): ScoreView | null {
  const post = input as { kind?: unknown; score?: unknown; tournamentKey?: unknown } | null | undefined;
  if (!post || !isScorePost(post)) return null;
  const s = post.score as Record<string, unknown>;
  const teamA = text(s.teamAName);
  const teamB = text(s.teamBName);
  const scoreA = num(s.scoreA);
  const scoreB = num(s.scoreB);
  const tournamentId = text(s.tournamentId);
  const divisionId = text(s.divisionId);
  const gameId = text(s.gameId);
  if (!teamA || !teamB || scoreA === null || scoreB === null || !tournamentId || !divisionId || !gameId) return null;
  const q = new URLSearchParams();
  const key = typeof post.tournamentKey === "string" ? parseTournamentKey(post.tournamentKey) : null;
  if (key && key.tournamentId === tournamentId) q.set("host", key.hostId);
  q.set("division", divisionId);
  q.set("game", gameId);
  return {
    teamA,
    teamB,
    scoreA,
    scoreB,
    meta: [text(s.divisionLabel), text(s.roundLabel)].filter(Boolean).join(" · "),
    href: `/tournaments/${encodeURIComponent(tournamentId)}?${q.toString()}`,
  };
}

/** Posts without the automatic score ones: the host team's own page lists them out (the tournament's News and followers' Home show them). */
export function withoutScorePosts<T extends object>(posts: readonly T[]): T[] {
  return posts.filter((p) => (p as { kind?: unknown }).kind !== "score");
}
