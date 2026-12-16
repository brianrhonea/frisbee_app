// Helpers for the format snapshot (fixtures/tournament_engine/format_baseline.json):
// a stable text and hash of a generated schedule.
import { createHash } from "node:crypto";
import { engineSettings, scheduleFor, type EngineGame } from "../src/index.js";
import { localIso } from "./shared_fixtures.js";

export const snapshotSettings = (format: string, pools: number) =>
  engineSettings({
    format,
    poolCount: pools,
    gameMinutes: 40,
    breakMinutes: 5,
    fields: 4,
    startsAt: "2026-07-10T17:00:00.000",
    laterDays: ["2026-07-11T08:00:00.000", "2026-07-12T09:00:00.000"],
  });

export const snapshotTeams = (n: number) => Array.from({ length: n }, (_, i) => `t${i + 1}`);

export const gameRow = (g: EngineGame) =>
  JSON.stringify([g.id, g.order, g.stage, g.round, g.label, g.pool, g.field, localIso(g.startsAt), g.teamA, g.teamB, g.sourceA, g.sourceB, g.ifNeeded, g.place ?? null]);

export function snapshotOf(format: string, teams: number, pools: number) {
  const plan = scheduleFor(snapshotTeams(teams), snapshotSettings(format, pools));
  const rows = plan.games.map(gameRow);
  const hash = createHash("sha256").update(rows.join("\n")).digest("hex");
  return { rows, hash };
}

export const formats = ["roundRobin", "poolsSingleElim", "singleElim", "doubleElim", "poolsPlacement"];
