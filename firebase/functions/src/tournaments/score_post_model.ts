// The automatic score post for a final game (tournament dashboard C/B4).
// A copy of packages/shared/src/score_posts.ts (buildScorePost, scorePostId,
// clipText; deployed functions can't import the workspace package, as the
// other copies here); test/tournaments/score_post_model.test.ts holds the two
// equal. Plus the decision (scorePostChange) the trigger in score_post.ts
// applies. Pure, so it's unit-tested without Firestore.

import type { Data } from "../notifications/model";

export const scorePostLimits = { teamName: 60, divisionLabel: 60, roundLabel: 60, tournamentName: 100, idPart: 100, body: 300 } as const;

const divisionNames: Record<string, string> = { mixed: "Mixed", open: "Open", women: "Women", masters: "Masters" };
const levelNames: Record<string, string> = { club: "Club", college: "College", youth: "Youth", league: "League", pickup: "Pickup" };

/** "Club Women" (divisionLabel in packages/shared). */
export const divisionLabelOf = (d: Data): string => `${levelNames[String(d.level)] ?? levelNames.club} ${divisionNames[String(d.division)] ?? divisionNames.mixed}`;

export function clipText(s: unknown, max: number): string {
  const t = (typeof s === "string" ? s : "").replace(/\s+/g, " ").trim();
  const chars = Array.from(t);
  return chars.length <= max ? t : chars.slice(0, max - 1).join("").trimEnd() + "…";
}

const idPart = (s: string) => clipText(s, scorePostLimits.idPart).replace(/[^A-Za-z0-9_-]/g, "_");

/** The post's id: `score_{tournamentId}_{divisionId}_{gameId}`, one per game (division and game ids repeat across a host's events). */
export const scorePostId = (tournamentId: string, divisionId: string, gameId: string) => `score_${idPart(tournamentId)}_${idPart(divisionId)}_${idPart(gameId)}`;

const isoOf = (v: unknown): string | null => {
  if (v == null) return null;
  const ms =
    typeof v === "string"
      ? Date.parse(v)
      : v instanceof Date
        ? v.getTime()
        : typeof (v as { toMillis?: unknown }).toMillis === "function"
          ? (v as { toMillis: () => number }).toMillis()
          : NaN;
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
};

/** "Pool A · Round 2" becomes "Pool A". */
const roundLabelOf = (label: unknown) => clipText((typeof label === "string" ? label : "").replace(/ · Round \d+$/, ""), scorePostLimits.roundLabel);

export interface ScorePostInput {
  tournamentId: string;
  tournament: Data;
  divisionId: string;
  division: Data;
  gameId: string;
  game: Data;
  names: { a: string; b: string };
  finalAt: Date | string;
}

/** The post fields for a final game (without createdAt and updatedAt). */
export function buildScorePost(i: ScorePostInput): Data {
  const finalAt = isoOf(i.finalAt);
  if (finalAt === null) throw new RangeError("finalAt must be a date");
  const hostId = String(i.tournament.hostId ?? "");
  const score = {
    tournamentId: i.tournamentId,
    divisionId: i.divisionId,
    gameId: i.gameId,
    teamAId: String(i.game.teamA),
    teamAName: clipText(i.names.a, scorePostLimits.teamName),
    teamBId: String(i.game.teamB),
    teamBName: clipText(i.names.b, scorePostLimits.teamName),
    scoreA: Number(i.game.scoreA),
    scoreB: Number(i.game.scoreB),
    divisionLabel: clipText(typeof i.division.label === "string" ? i.division.label : divisionLabelOf(i.division), scorePostLimits.divisionLabel),
    roundLabel: roundLabelOf(i.game.label),
    field: typeof i.game.field === "number" ? i.game.field : null,
    startsAt: isoOf(i.game.startsAt),
    finalAt,
  };
  const parts = [`${score.teamAName} ${score.scoreA}–${score.scoreB} ${score.teamBName}`, score.divisionLabel, score.roundLabel].filter((p) => p !== "");
  return {
    kind: "score",
    score,
    tournamentKey: `tournament_${hostId}_${i.tournamentId}`,
    tournamentName: clipText(i.tournament.name, scorePostLimits.tournamentName),
    public: i.tournament.visibility === "public" && i.tournament.status !== "draft",
    title: "Final score",
    body: clipText(parts.join(" · "), scorePostLimits.body),
    location: "",
    links: [],
    images: [],
    authorId: "system",
    authorName: "Final scores",
  };
}

/** A game that is final: done, with both scores and both teams (becameFinal in notifications/tournament.ts). */
export function isFinalGame(g: Data | undefined): g is Data {
  return !!g && g.status === "done" && typeof g.scoreA === "number" && typeof g.scoreB === "number" && typeof g.teamA === "string" && g.teamA !== "" && typeof g.teamB === "string" && g.teamB !== "";
}

/** Deep equality of plain data; key order is ignored (Firestore returns map keys sorted). */
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon((v as Data)[k])])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

export type ScorePostChange = { action: "none" } | { action: "delete" } | { action: "set"; post: Data; create: boolean };

/**
 * What to do with the score post given the game's [before]/[after] and the
 * post as it is now ([existing], undefined when there is none). [build]
 * makes the post for the final game with a given final time.
 *
 * - no longer final (or deleted): delete it (only when the game was final
 *   before, so ordinary schedule edits cost no write);
 * - final: set it, unless it already says the same (a redelivery, or an
 *   edit to an unrelated field, writes nothing). finalAt moves only when the
 *   teams or scores changed.
 */
export function scorePostChange(
  before: Data | undefined,
  after: Data | undefined,
  existing: Data | undefined,
  build: (finalAt: Date | string) => Data,
  eventTime: Date | string,
): ScorePostChange {
  if (!isFinalGame(after)) return isFinalGame(before) ? { action: "delete" } : { action: "none" };
  const fresh = build(eventTime);
  const old = existing?.score as Data | undefined;
  const scoreUnchanged = !!old && old.teamAId === after.teamA && old.teamBId === after.teamB && old.scoreA === after.scoreA && old.scoreB === after.scoreB && typeof old.finalAt === "string";
  const post = scoreUnchanged ? { ...fresh, score: { ...(fresh.score as Data), finalAt: old.finalAt } } : fresh;
  if (existing && Object.keys(post).every((k) => same(post[k], existing[k]))) return { action: "none" };
  return { action: "set", post, create: !existing };
}
