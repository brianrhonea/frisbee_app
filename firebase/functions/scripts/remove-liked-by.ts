// One-off clean-up for the retired `likedBy` field (HF1 M2, docs/specifications/contracts/
// reactions-and-home-feed.md): deletes `likedBy` from every player post and every comment on one. The API and
// the functions no longer write or read it; the reactions are in `{item}/reactions/{uid}` and the totals in
// `reactionCounts` / `reactionCount`.
//
// - Dry run by default: reads only and prints what it would change. Writes happen only with --apply.
// - Refuses any project but the dev project (frisbee-app-brianrhonea-dev) or a Firestore emulator.
// - An item whose likedBy still lists a person with no reaction document is SKIPPED and reported. Once HF1 is
//   live those entries are stale (the API stopped writing likedBy: they are likes people took back, or accounts
//   that were deleted), so do NOT re-run scripts/backfill-reactions.ts, which would bring them back as reactions:
//   clear them with --even-if-not-backfilled.
// - Safe to rerun: an item without `likedBy` is left alone.
//
// Emulator (start one with `firebase emulators:start --only firestore`):
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/remove-liked-by.ts
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/remove-liked-by.ts --apply
// The dev project, only with the owner's approval and by naming it (Application Default Credentials):
//   npx tsx scripts/remove-liked-by.ts --project frisbee-app-brianrhonea-dev [--apply]
// Never run against prod.

import { initializeApp } from "firebase-admin/app";
import { type DocumentReference, FieldValue, type Firestore, getFirestore } from "firebase-admin/firestore";

import { assertAllowedProject } from "./backfill-fid-owners";
import { emulatorProject, likers, projectArg } from "./backfill-reactions";

export interface Summary {
  /** Posts and comments looked at. */
  looked: number;
  /** Items that had a likedBy field. */
  withField: number;
  /** Items whose likedBy was (or, in a dry run, would be) deleted. */
  removed: number;
  /** Items left alone because someone in likedBy has no reaction document yet. */
  skipped: number;
}

/** Whether every person in [liked] has a reaction document under [parent]. */
async function backfilled(db: Firestore, parent: DocumentReference, liked: string[]): Promise<boolean> {
  if (liked.length === 0) return true;
  for (let i = 0; i < liked.length; i += 300) {
    const refs = liked.slice(i, i + 300).map((u) => parent.collection("reactions").doc(u));
    if ((await db.getAll(...refs)).some((s) => !s.exists)) return false;
  }
  return true;
}

export async function runRemoveLikedBy(
  db: Firestore,
  opts: { apply: boolean; evenIfNotBackfilled?: boolean },
  log: (m: string) => void = console.log,
): Promise<Summary> {
  const summary: Summary = { looked: 0, withField: 0, removed: 0, skipped: 0 };
  const writer = opts.apply ? db.bulkWriter() : null;
  const handle = async (ref: DocumentReference, data: Record<string, unknown>) => {
    summary.looked++;
    if (!("likedBy" in data)) return;
    summary.withField++;
    if (!opts.evenIfNotBackfilled && !(await backfilled(db, ref, likers(data.likedBy)))) {
      summary.skipped++;
      log(`skipped ${ref.path}: a person in likedBy has no reaction document (stale since HF1: clear with --even-if-not-backfilled, do not re-run the backfill)`);
      return;
    }
    summary.removed++;
    if (writer) void writer.update(ref, { likedBy: FieldValue.delete() }).catch((e) => log(`failed ${ref.path}: ${String(e)}`));
    else log(`would remove likedBy from ${ref.path}`);
  };

  const pageSize = 300;
  let after: string | undefined;
  for (;;) {
    let q = db.collection("posts").orderBy("__name__").limit(pageSize);
    if (after) q = q.startAfter(db.collection("posts").doc(after));
    const page = await q.get();
    if (page.empty) break;
    for (const post of page.docs) {
      await handle(post.ref, post.data());
      for (const c of (await post.ref.collection("comments").get()).docs) await handle(c.ref, c.data());
    }
    after = page.docs[page.docs.length - 1]!.id;
    if (page.size < pageSize) break;
  }
  if (writer) await writer.close();
  log(
    `${summary.looked} posts and comments looked at, ${summary.withField} with likedBy, ${summary.removed} ${opts.apply ? "cleaned" : "to clean"}, ${summary.skipped} skipped (not backfilled).`,
  );
  if (summary.skipped > 0) {
    log(
      `${summary.skipped} items were skipped because a person in their likedBy has no reaction document. Once HF1 is live those entries are stale ` +
        "(likes taken back, deleted accounts), so rerun with --even-if-not-backfilled to clear them; do not re-run scripts/backfill-reactions.ts, which would revive them.",
    );
  }
  if (!opts.apply) log("Dry run: nothing written. Rerun with --apply.");
  return summary;
}

async function main() {
  const args = process.argv.slice(2);
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  const project = projectArg(args) ?? (emulator ? emulatorProject : undefined);
  if (!project) {
    console.error(
      "usage: FIRESTORE_EMULATOR_HOST=host:port tsx scripts/remove-liked-by.ts [--apply]\n   or: tsx scripts/remove-liked-by.ts --project <dev project id> [--apply]",
    );
    process.exit(2);
  }
  try {
    assertAllowedProject(project, emulator);
  } catch (e) {
    console.error(String(e instanceof Error ? e.message : e));
    process.exit(2);
  }
  initializeApp({ projectId: project });
  await runRemoveLikedBy(getFirestore(), { apply: args.includes("--apply"), evenIfNotBackfilled: args.includes("--even-if-not-backfilled") });
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
