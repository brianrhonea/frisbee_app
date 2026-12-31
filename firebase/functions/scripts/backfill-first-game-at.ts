// One-off backfill for tournaments/{id}.firstGameAt (the live gate's start;
// the API keeps it up to date from now on, syncFirstGameAt). For every
// tournament, the earliest game startsAt over its divisions, else the start
// date, else null (firstGameAtOf in packages/shared), written when it
// differs from what is stored.
//
// Dry run (the default: reads only, prints each change):
//   npx tsx scripts/backfill-first-game-at.ts --project frisbee-app-brianrhonea-dev
// Then for real:
//   npx tsx scripts/backfill-first-game-at.ts --project frisbee-app-brianrhonea-dev --apply
//
// The project id must be passed and must be the dev project, or a demo-*
// project on a Firestore emulator (FIRESTORE_EMULATOR_HOST set), as
// backfill-fid-owners.ts. Needs Application Default Credentials for dev
// (`gcloud auth application-default login`). Never run against prod.

import { initializeApp } from "firebase-admin/app";
import { type Firestore, getFirestore, Timestamp } from "firebase-admin/firestore";

import { assertAllowedProject, devProject } from "./backfill-fid-owners";

export { assertAllowedProject, devProject };

/** A stored time (Timestamp, Date or ISO string) as a Date, or null. */
export function dateOf(v: unknown): Date | null {
  if (v == null) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "string") {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : new Date(t);
  }
  const ts = v as { toMillis?: () => number };
  return typeof ts.toMillis === "function" ? new Date(ts.toMillis()) : null;
}

/**
 * A copy of firstGameAtOf in packages/shared/src/tournaments.ts (the shared
 * package needs zod, which functions doesn't install): the earliest game
 * time, else the start date; null with no games. Tested against
 * packages/shared/fixtures/tournament_live_gate.
 */
export function firstGameAtOf(games: Array<{ startsAt?: Date | null }>, startsOn: Date | null): Date | null {
  if (games.length === 0) return null;
  let min: number | null = null;
  for (const g of games) {
    const at = g.startsAt?.getTime();
    if (at != null && (min === null || at < min)) min = at;
  }
  return min === null ? startsOn : new Date(min);
}

/** The firstGameAt a tournament should have (pure), as a Date or null. */
export function computeFirstGameAt(games: Array<{ startsAt?: unknown }>, startsOn: unknown): Date | null {
  return firstGameAtOf(
    games.map((g) => ({ startsAt: dateOf(g.startsAt) })),
    dateOf(startsOn),
  );
}

export interface Change {
  id: string;
  from: Date | null;
  /** False when the field was missing (an older event), even if null is what it computes to. */
  had: boolean;
  to: Date | null;
}

/** Whether [stored] already says [to] (a missing field counts as different). */
export const isCurrent = (had: boolean, from: Date | null, to: Date | null) => had && (from?.getTime() ?? null) === (to?.getTime() ?? null);

export async function runBackfill(db: Firestore, apply: boolean, log: (m: string) => void = console.log) {
  const tournaments = await db.collection("tournaments").get();
  const changes: Change[] = [];
  for (const t of tournaments.docs) {
    const games: Array<{ startsAt?: unknown }> = [];
    // listDocuments, so a division is found even without its own document.
    const divisions = await t.ref.collection("divisions").listDocuments();
    for (const d of divisions) {
      const snap = await d.collection("games").select("startsAt").get();
      for (const g of snap.docs) games.push({ startsAt: g.get("startsAt") });
    }
    const to = computeFirstGameAt(games, t.get("startsOn"));
    const data = t.data();
    const had = "firstGameAt" in data;
    const from = dateOf(data.firstGameAt);
    if (!isCurrent(had, from, to)) changes.push({ id: t.id, from, had, to });
  }
  log(`${tournaments.size} tournaments, ${changes.length} to change.`);
  for (const c of changes) log(`${apply ? "set" : "would set"} tournaments/${c.id}.firstGameAt: ${c.had ? (c.from?.toISOString() ?? "null") : "(missing)"} -> ${c.to?.toISOString() ?? "null"}`);
  if (!apply) {
    log("Dry run: nothing written. Rerun with --apply.");
    return { changes, written: 0 };
  }
  let written = 0;
  for (const c of changes) {
    await db.doc(`tournaments/${c.id}`).update({ firstGameAt: c.to ? Timestamp.fromDate(c.to) : null });
    written++;
  }
  log(`Wrote ${written} tournaments.`);
  return { changes, written };
}

/** The project id after --project, or undefined. */
export function projectArg(args: string[]): string | undefined {
  const i = args.indexOf("--project");
  const v = i >= 0 ? args[i + 1] : undefined;
  return v && !v.startsWith("--") ? v : undefined;
}

async function main() {
  const args = process.argv.slice(2);
  const project = projectArg(args);
  if (!project) {
    console.error("usage: tsx scripts/backfill-first-game-at.ts --project <id> [--apply]");
    process.exit(2);
  }
  try {
    assertAllowedProject(project, process.env.FIRESTORE_EMULATOR_HOST);
  } catch (e) {
    console.error(String(e instanceof Error ? e.message : e));
    process.exit(2);
  }
  initializeApp({ projectId: project });
  await runBackfill(getFirestore(), args.includes("--apply"));
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
