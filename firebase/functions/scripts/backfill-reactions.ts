// One-off backfill from likes to reactions (docs/specifications/contracts/
// reactions-and-home-feed.md section 6). For every player post and every
// comment on one that has `likedBy`, writes a reaction document per liker,
// `{post}/reactions/{uid}` = { uid, type: "like", createdAt, updatedAt,
// backfill: true }, then sets the totals on the parent (`reactionCounts`,
// `reactionCount`). `likedBy` itself stays (the API keeps it in step while
// older app builds are in use).
//
// - Safe to rerun: a reaction document that already exists is kept (a person
//   who changed their reaction since keeps the new one), and the totals are
//   recounted from the documents.
// - No notices: the notification triggers skip reaction documents with
//   `backfill: true`, so nobody is told about a like that is years old.
// - Dry run by default (reads only, prints each parent that would change).
//
// Emulator (the default; start one with `firebase emulators:start --only firestore`
// and set FIRESTORE_EMULATOR_HOST):
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/backfill-reactions.ts
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/backfill-reactions.ts --apply
//
// The dev project only with the owner's approval, and only by naming it:
//   npx tsx scripts/backfill-reactions.ts --project frisbee-app-brianrhonea-dev [--apply]
// (Application Default Credentials: `gcloud auth application-default login`.)
// Any other project is refused. Never run against prod.

import { initializeApp } from "firebase-admin/app";
import { type DocumentReference, type Firestore, getFirestore, Timestamp } from "firebase-admin/firestore";

import { assertAllowedProject } from "./backfill-fid-owners";

/** The reactions offered (packages/shared reactionTypes; this package can't import shared). */
const reactionTypes = ["like", "love", "fire", "clap", "haha", "wow"] as const;
type ReactionType = (typeof reactionTypes)[number];
const isReactionType = (v: unknown): v is ReactionType => typeof v === "string" && (reactionTypes as readonly string[]).includes(v);

/** The most people one item takes (postReactionMax). */
const cap = 20000;

/** The id used with an emulator when --project is left out. */
export const emulatorProject = "demo-frisbee";

export type Counts = Partial<Record<ReactionType, number>>;

export interface ParentPlan {
  /** People in likedBy with no reaction document yet. */
  toCreate: string[];
  /** The totals once they exist. */
  counts: Counts;
  total: number;
  /** Whether the parent's stored totals already say so and nothing needs creating. */
  current: boolean;
}

/** Strings only, once each, up to the cap. */
export function likers(likedBy: unknown): string[] {
  if (!Array.isArray(likedBy)) return [];
  return [...new Set(likedBy.filter((u): u is string => typeof u === "string" && u.length > 0 && !u.includes("/")))].slice(0, cap);
}

/** [counts] as the API stores them: positive whole numbers of known types only. */
export function cleanCounts(stored: unknown): Counts {
  const out: Counts = {};
  if (stored && typeof stored === "object") {
    for (const t of reactionTypes) {
      const n = (stored as Record<string, unknown>)[t];
      if (typeof n === "number" && Number.isInteger(n) && n > 0) out[t] = n;
    }
  }
  return out;
}

const sameCounts = (a: Counts, b: Counts) => reactionTypes.every((t) => (a[t] ?? 0) === (b[t] ?? 0));

/**
 * What one post or comment needs: [existing] is its reaction documents'
 * types by person, [likedBy] and [stored] (`reactionCounts`, `reactionCount`)
 * are its fields. Pure.
 */
export function planParent(a: {
  likedBy: unknown;
  existing: ReadonlyMap<string, string>;
  storedCounts: unknown;
  storedTotal: unknown;
}): ParentPlan {
  const toCreate = likers(a.likedBy).filter((u) => !a.existing.has(u));
  const counts: Counts = {};
  for (const type of a.existing.values()) {
    if (isReactionType(type)) counts[type] = (counts[type] ?? 0) + 1;
  }
  counts.like = (counts.like ?? 0) + toCreate.length;
  if (!counts.like) delete counts.like;
  const total = reactionTypes.reduce((n, t) => n + (counts[t] ?? 0), 0);
  const current = toCreate.length === 0 && sameCounts(cleanCounts(a.storedCounts), counts) && a.storedTotal === total;
  return { toCreate, counts, total, current };
}

/** A stored time (Timestamp or Date) as a Date, or null. */
export function dateOf(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const ts = v as { toMillis?: () => number } | null | undefined;
  return ts && typeof ts.toMillis === "function" ? new Date(ts.toMillis()) : null;
}

export interface Summary {
  parents: number;
  changed: number;
  reactionsCreated: number;
  written: number;
}

async function existingReactions(parent: DocumentReference): Promise<Map<string, string>> {
  const snap = await parent.collection("reactions").select("type").get();
  return new Map(snap.docs.map((d) => [d.id, String(d.get("type") ?? "")]));
}

async function backfillParent(
  db: Firestore,
  parent: DocumentReference,
  data: Record<string, unknown>,
  apply: boolean,
  now: Date,
  log: (m: string) => void,
  summary: Summary,
): Promise<void> {
  summary.parents++;
  if (!Array.isArray(data.likedBy) || data.likedBy.length === 0) return;
  const existing = await existingReactions(parent);
  const plan = planParent({ likedBy: data.likedBy, existing, storedCounts: data.reactionCounts, storedTotal: data.reactionCount });
  if (plan.current) return;
  summary.changed++;
  summary.reactionsCreated += plan.toCreate.length;
  log(`${apply ? "backfill" : "would backfill"} ${parent.path}: +${plan.toCreate.length} reactions, ${plan.total} in all`);
  if (!apply) return;

  const at = Timestamp.fromDate(dateOf(data.updatedAt) ?? dateOf(data.createdAt) ?? now);
  const writer = db.bulkWriter();
  let failed = 0;
  writer.onWriteError((e) => {
    // Someone reacted through the API between the read and the write: theirs stands.
    if (e.code === 6) return false;
    failed++;
    return e.failedAttempts < 5;
  });
  for (const uid of plan.toCreate) {
    void writer.create(parent.collection("reactions").doc(uid), { uid, type: "like", createdAt: at, updatedAt: at, backfill: true }).catch(() => undefined);
  }
  await writer.close();
  if (failed > 0) throw new Error(`${failed} reaction writes failed under ${parent.path}`);
  // Recount from what is stored now, so a reaction made meanwhile is counted.
  const final = planParent({ likedBy: [], existing: await existingReactions(parent), storedCounts: undefined, storedTotal: undefined });
  await parent.update({ reactionCounts: final.counts, reactionCount: final.total });
  summary.written++;
}

export async function runBackfill(db: Firestore, apply: boolean, log: (m: string) => void = console.log, now: Date = new Date()): Promise<Summary> {
  const summary: Summary = { parents: 0, changed: 0, reactionsCreated: 0, written: 0 };
  const pageSize = 300;
  let after: string | undefined;
  for (;;) {
    let q = db.collection("posts").orderBy("__name__").limit(pageSize);
    if (after) q = q.startAfter(db.collection("posts").doc(after));
    const page = await q.get();
    if (page.empty) break;
    for (const post of page.docs) {
      await backfillParent(db, post.ref, post.data(), apply, now, log, summary);
      const comments = await post.ref.collection("comments").get();
      for (const c of comments.docs) await backfillParent(db, c.ref, c.data(), apply, now, log, summary);
    }
    after = page.docs[page.docs.length - 1]!.id;
    if (page.size < pageSize) break;
  }
  log(`${summary.parents} posts and comments looked at, ${summary.changed} ${apply ? "backfilled" : "to backfill"}, ${summary.reactionsCreated} reactions ${apply ? "created" : "to create"}.`);
  if (!apply) log("Dry run: nothing written. Rerun with --apply.");
  return summary;
}

/** The project id after --project, or undefined. */
export function projectArg(args: string[]): string | undefined {
  const i = args.indexOf("--project");
  const v = i >= 0 ? args[i + 1] : undefined;
  return v && !v.startsWith("--") ? v : undefined;
}

async function main() {
  const args = process.argv.slice(2);
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  // The emulator by default; anything else has to be named, and only the dev project passes.
  const project = projectArg(args) ?? (emulator ? emulatorProject : undefined);
  if (!project) {
    console.error("usage: FIRESTORE_EMULATOR_HOST=host:port tsx scripts/backfill-reactions.ts [--apply]\n   or: tsx scripts/backfill-reactions.ts --project <dev project id> [--apply]");
    process.exit(2);
  }
  try {
    assertAllowedProject(project, emulator);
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
