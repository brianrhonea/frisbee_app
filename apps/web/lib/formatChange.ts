import type { TournamentFormat } from "@stall10/shared";

// FMT1: pool play with a placement bracket has new shapes for exactly 6 teams in 1 pool, 10 in 2 and
// 16 in 4. Games already published never change until the host publishes again, so the confirm says so.
const newShapes: Record<string, string> = {
  "6/1": "one pool of 6, then semifinals, a final and placement games.",
  "10/2": "two pools of 5 and four crossovers; pool winners enter at the semifinals.",
  "16/4": "four pools of 4, crossovers into the quarterfinals, and a game for every place.",
};

type Shaped = { stage: string; round?: number | null };

/** A cheap structure signature: the game count plus the sorted (stage, round) of every game. */
export const shapeSignature = (games: Shaped[]) =>
  `${games.length}:${games
    .map((g) => `${g.stage}/${g.round ?? 0}`)
    .sort()
    .join(",")}`;

/**
 * The sentence added to the re-publish confirm, or "" when the division's shape is unchanged: the
 * format is not one of the new shapes, or the published games already match what the engine
 * generates now ([published] and [fresh], compared by [shapeSignature]).
 */
export function newFormatNote(format: TournamentFormat | string, teams: number, pools: number, published?: Shaped[], fresh?: Shaped[]): string {
  if (format !== "poolsPlacement") return "";
  if (published && fresh && shapeSignature(published) === shapeSignature(fresh)) return "";
  const shape = newShapes[`${teams}/${Math.min(Math.max(pools, 1), Math.floor(teams / 2))}`];
  return shape ? `This division will switch to the new format for ${teams} teams: ${shape}` : "";
}

/** Joins the confirm's parts, skipping empty ones. */
export const confirmMessage = (...parts: string[]) => parts.filter(Boolean).join(" ");
