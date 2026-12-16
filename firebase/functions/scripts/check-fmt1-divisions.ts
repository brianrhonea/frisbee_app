// READ-ONLY check for FMT1 (tournament formats, owner decisions 2026-12-15):
// lists tournament divisions with 6, 10 or 16 teams and says whether the new
// format applies to them. Nothing is written.
//
// The engine builds a division's games when the host publishes the schedule
// (packages/shared tournament_engine.ts, poolsPlacement). The new formats
// apply only to pool play with a placement bracket (poolsPlacement) with
// exactly 6 teams in 1 pool, 10 in 2 or 16 in 4. A division that already
// has games keeps them until its host publishes again; one with no games
// gets the new format the first time its schedule is generated.
//
//   npx tsx scripts/check-fmt1-divisions.ts --project frisbee-app-brianrhonea-dev
//
// The project id must be passed and must be the dev project, or a demo-*
// project on a Firestore emulator (FIRESTORE_EMULATOR_HOST set), as
// backfill-fid-owners.ts. Needs Application Default Credentials for dev
// (`gcloud auth application-default login`; set
// GOOGLE_CLOUD_QUOTA_PROJECT=frisbee-app-brianrhonea-dev). Never run against prod.

import { initializeApp } from "firebase-admin/app";
import { type Firestore, getFirestore } from "firebase-admin/firestore";

import { assertAllowedProject, devProject } from "./backfill-fid-owners";

export { assertAllowedProject, devProject };

export type Verdict =
  /** Not a 6/10/16-team division. */
  | "other"
  /** 6, 10 or 16 teams, but not in a format FMT1 changes. */
  | "unchanged-format"
  /** Games already exist: they keep the old format (a new publish would use the new one). */
  | "already-generated"
  /** No games yet: the new format applies when the schedule is generated. */
  | "gets-new-format";

export interface DivisionFacts {
  tournamentId: string;
  divisionId: string;
  teams: number;
  format: string;
  poolCount: number;
  games: number;
  seedsConfirmed: boolean;
}

/** The pool count the engine uses (clampPools): between 1 and half the teams. */
export const poolsUsed = (teams: number, poolCount: number) => Math.min(Math.max(poolCount, 1), Math.floor(teams / 2));

/** Whether FMT1 builds a different schedule for [teams] teams in [format] with [poolCount] pools. */
export const fmt1Applies = (teams: number, format: string, poolCount: number) => {
  if (format !== "poolsPlacement") return false;
  const pools = poolsUsed(teams, poolCount);
  return (teams === 6 && pools === 1) || (teams === 10 && pools === 2) || (teams === 16 && pools === 4);
};

export function classify(d: DivisionFacts): Verdict {
  if (![6, 10, 16].includes(d.teams)) return "other";
  if (!fmt1Applies(d.teams, d.format, d.poolCount)) return "unchanged-format";
  return d.games > 0 ? "already-generated" : "gets-new-format";
}

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** Reads every division (no writes) and reports each with 6, 10 or 16 teams. */
export async function runCheck(db: Firestore, log: (m: string) => void = console.log) {
  const tournaments = await db.collection("tournaments").get();
  const rows: Array<DivisionFacts & { verdict: Verdict; tournament: string }> = [];
  let divisions = 0;
  for (const t of tournaments.docs) {
    // listDocuments, so a division is found even without its own document.
    for (const ref of await t.ref.collection("divisions").listDocuments()) {
      divisions++;
      const d = await ref.get();
      const settings = (d.get("settings") ?? {}) as Record<string, unknown>;
      const seeds = d.get("seeds");
      const games = (await ref.collection("games").count().get()).data().count;
      const facts: DivisionFacts = {
        tournamentId: t.id,
        divisionId: ref.id,
        teams: Array.isArray(seeds) ? seeds.length : 0,
        format: typeof settings.format === "string" ? settings.format : "poolsSingleElim",
        poolCount: num(settings.poolCount, 2),
        games,
        seedsConfirmed: d.get("seedsConfirmedAt") != null,
      };
      const verdict = classify(facts);
      if (verdict !== "other") rows.push({ ...facts, verdict, tournament: String(t.get("name") ?? "") });
    }
  }
  log(`${tournaments.size} tournaments, ${divisions} divisions; ${rows.length} with 6, 10 or 16 teams.`);
  for (const r of rows) {
    log(
      `${r.verdict.padEnd(18)} tournaments/${r.tournamentId}/divisions/${r.divisionId} "${r.tournament}": ${r.teams} teams, ${r.format}, ${r.poolCount} pools, ${r.games} games, seeds ${r.seedsConfirmed ? "confirmed" : "not confirmed"}`,
    );
  }
  const count = (v: Verdict) => rows.filter((r) => r.verdict === v).length;
  log(
    `Summary: ${count("gets-new-format")} would get the new format when generated, ${count("already-generated")} already generated (unaffected until published again), ${count("unchanged-format")} in a format FMT1 does not change.`,
  );
  log("Read only: nothing written.");
  return rows;
}

/** The project id after --project, or undefined. */
export function projectArg(args: string[]): string | undefined {
  const i = args.indexOf("--project");
  const v = i >= 0 ? args[i + 1] : undefined;
  return v && !v.startsWith("--") ? v : undefined;
}

async function main() {
  const project = projectArg(process.argv.slice(2));
  if (!project) {
    console.error("usage: tsx scripts/check-fmt1-divisions.ts --project <id>");
    process.exit(2);
  }
  try {
    assertAllowedProject(project, process.env.FIRESTORE_EMULATOR_HOST);
  } catch (e) {
    console.error(String(e instanceof Error ? e.message : e));
    process.exit(2);
  }
  initializeApp({ projectId: project });
  await runCheck(getFirestore());
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
