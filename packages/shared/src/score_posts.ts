// Automatic score posts (tournament-dashboard S2): one post per final game,
// kept by a Cloud Function (B4) in the host's posts,
// teams/{hostId}/posts/score_{tournamentId}_{divisionId}_{gameId}. A corrected score
// updates it; undoing the final or deleting the game deletes it.
//
// It is an ordinary team post with two extra fields, so every reader that
// doesn't know about them (an older app, the existing rules' key lists for
// clients) still shows it as a post: `kind: "score"` and a `score` map. A
// post with any other `kind` is an ordinary post (isScorePost is false).
// It satisfies the same shape as validPost in firestore.rules: a title and
// a non-empty body, `links` and `images` lists, a bool `public`, and a
// tournamentKey of 'tournament_{hostId}_.+'. Written with the Admin SDK, so
// the rules' client key lists don't apply; createdAt and updatedAt are the
// writer's (server time), not part of this pure builder.
//
// `public` follows the event, as News does: true only for a published
// (not draft) public event. An invite-only or draft event's score posts are
// members-only. Names and labels are copied at the time of the final: a
// later rename isn't carried to existing posts (a correction rewrites them).
import { divisionLabel, type TournamentVisibility } from "./tournaments.js";
import type { CompetitionLevel, Division } from "./team.js";
import { tournamentFollowKey } from "./hub.js";

/** The post's `kind` for a final score. */
export const scorePostKind = "score" as const;
/** Who a score post is by (no person: the system). */
export const scorePostAuthorId = "system" as const;
export const scorePostAuthorName = "Final scores";
export const scorePostTitle = "Final score";

/** Longest strings in a score post (clipped with an ellipsis). */
export const scorePostLimits = {
  teamName: 60,
  divisionLabel: 60,
  roundLabel: 60,
  tournamentName: 100,
  /** Each id part of the post id. */
  idPart: 100,
  body: 300,
} as const;

/** The `score` map of a score post. Times are ISO strings. */
export interface ScorePostScore {
  tournamentId: string;
  divisionId: string;
  gameId: string;
  teamAId: string;
  teamAName: string;
  teamBId: string;
  teamBName: string;
  scoreA: number;
  scoreB: number;
  divisionLabel: string;
  roundLabel: string;
  field: number | null;
  startsAt: string | null;
  finalAt: string;
}

/** A score post's fields as stored (without createdAt and updatedAt). */
export interface ScorePost {
  kind: typeof scorePostKind;
  score: ScorePostScore;
  tournamentKey: string;
  tournamentName: string;
  public: boolean;
  title: string;
  body: string;
  location: string;
  links: string[];
  images: never[];
  authorId: typeof scorePostAuthorId;
  authorName: string;
}

/** What buildScorePost reads. */
export interface ScorePostInput {
  tournament: { id: string; hostId: string; name: string; visibility: TournamentVisibility | string; status: string };
  division: { id: string; division: Division; level: CompetitionLevel; label?: string | null };
  game: {
    id: string;
    teamA: string;
    teamB: string;
    scoreA: number;
    scoreB: number;
    /** The game's label ("Pool A · Round 2", "Semifinal", "Week 3"). */
    label?: string | null;
    field?: number | null;
    startsAt?: Date | string | null;
  };
  names: { a: string; b: string };
  finalAt: Date | string;
}

const ellipsis = "…";

/** [s] trimmed, whitespace collapsed, and at most [max] characters (a cut ends in "…"). */
export function clipText(s: unknown, max: number): string {
  const t = (typeof s === "string" ? s : "").replace(/\s+/g, " ").trim();
  const chars = Array.from(t);
  return chars.length <= max ? t : chars.slice(0, max - 1).join("").trimEnd() + ellipsis;
}

const idPart = (s: string) => clipText(s, scorePostLimits.idPart).replace(/[^A-Za-z0-9_-]/g, "_");

/**
 * The post's id: `score_{tournamentId}_{divisionId}_{gameId}` (a valid,
 * bounded document id; one per game). The tournament is in it because
 * division and game ids are only unique within an event, and one host's
 * events share one posts collection.
 */
export function scorePostId(tournamentId: string, divisionId: string, gameId: string): string {
  return `score_${idPart(tournamentId)}_${idPart(divisionId)}_${idPart(gameId)}`;
}

const isoOf = (v: Date | string | null | undefined): string | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** "Pool A · Round 2" → "Pool A"; other labels as they are. */
export const scoreRoundLabel = (label: string | null | undefined) => clipText((label ?? "").replace(/ · Round \d+$/, ""), scorePostLimits.roundLabel);

/**
 * A score post's body: "Sirens 13–11 Kestrel · Club Women · Pool A" (the
 * division and round parts left out when empty).
 */
export function scorePostBody(s: Pick<ScorePostScore, "teamAName" | "teamBName" | "scoreA" | "scoreB" | "divisionLabel" | "roundLabel">): string {
  const parts = [`${s.teamAName} ${s.scoreA}–${s.scoreB} ${s.teamBName}`, s.divisionLabel, s.roundLabel].filter((p) => p !== "");
  return clipText(parts.join(" · "), scorePostLimits.body);
}

/** The post fields for a final game (pure: the same input gives the same post). */
export function buildScorePost(i: ScorePostInput): ScorePost {
  const finalAt = isoOf(i.finalAt);
  if (finalAt === null) throw new RangeError("finalAt must be a date");
  const score: ScorePostScore = {
    tournamentId: i.tournament.id,
    divisionId: i.division.id,
    gameId: i.game.id,
    teamAId: i.game.teamA,
    teamAName: clipText(i.names.a, scorePostLimits.teamName),
    teamBId: i.game.teamB,
    teamBName: clipText(i.names.b, scorePostLimits.teamName),
    scoreA: i.game.scoreA,
    scoreB: i.game.scoreB,
    divisionLabel: clipText(i.division.label ?? divisionLabel(i.division), scorePostLimits.divisionLabel),
    roundLabel: scoreRoundLabel(i.game.label),
    field: typeof i.game.field === "number" ? i.game.field : null,
    startsAt: isoOf(i.game.startsAt),
    finalAt,
  };
  return {
    kind: scorePostKind,
    score,
    tournamentKey: tournamentFollowKey(i.tournament.hostId, i.tournament.id),
    tournamentName: clipText(i.tournament.name, scorePostLimits.tournamentName),
    public: i.tournament.visibility === "public" && i.tournament.status !== "draft",
    title: scorePostTitle,
    body: scorePostBody(score),
    location: "",
    links: [],
    images: [],
    authorId: scorePostAuthorId,
    authorName: scorePostAuthorName,
  };
}

/** Whether [post] is an automatic score post (kind "score" with a well-formed score map). Any other kind is an ordinary post. */
export function isScorePost(post: { kind?: unknown; score?: unknown } | null | undefined): boolean {
  if (!post || post.kind !== scorePostKind) return false;
  const s = post.score as Record<string, unknown> | null | undefined;
  return (
    !!s &&
    typeof s === "object" &&
    typeof s.tournamentId === "string" &&
    typeof s.divisionId === "string" &&
    typeof s.gameId === "string" &&
    typeof s.scoreA === "number" &&
    typeof s.scoreB === "number"
  );
}
