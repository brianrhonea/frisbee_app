import type { ProfileGame } from "@stall10/shared";

const count = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/**
 * A profile game's stat line, as text: "4 goals, 1 assist, 2 blocks" (that order, singular for one, zeros
 * skipped). The app writes `line` as a StatTotals object; very old profiles hold a plain string, and a
 * game may have none: those give "" (a raw object or string is never printed).
 */
export function gameLine(line: ProfileGame["line"]): string {
  if (!line || typeof line !== "object") return "";
  const parts: string[] = [];
  const goals = count(line.goals);
  const assists = count(line.assists);
  const blocks = count(line.blocks);
  if (goals) parts.push(`${goals} ${goals === 1 ? "goal" : "goals"}`);
  if (assists) parts.push(`${assists} ${assists === 1 ? "assist" : "assists"}`);
  if (blocks) parts.push(`${blocks} ${blocks === 1 ? "block" : "blocks"}`);
  return parts.join(", ");
}
