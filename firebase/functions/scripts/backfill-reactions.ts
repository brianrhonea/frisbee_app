// One-off backfill from likes to reactions (docs/specifications/contracts/
// reactions-and-home-feed.md section 6). For every player post and every
// comment on one that has `likedBy`, writes a reaction document per liker,
// `{post}/reactions/{uid}` = { uid, type: "like", createdAt, updatedAt,
// backfill: true }, then sets the totals on the parent (`reactionCounts`,
// `reactionCount`).
//
// - A ONE-OFF THAT HF1 (retiring `likedBy`) MADE UNSAFE TO RE-RUN. Since HF1 the API no longer writes
//   `likedBy`, so what is left in it is stale: it still names people who took their like back and, with
//   account deletion, people whose accounts are gone. A re-run would turn those into live reactions again.
//   --apply therefore needs --allow-after-hf1 (to be passed only if you know `likedBy` is still current),
//   and a person with no `profiles/{uid}` (a deleted account) never gets a reaction document. A dry run
//   always works. To clear likedBy after HF1, use scripts/remove-liked-by.ts --even-if-not-backfilled.
//
// - Safe to rerun: a reaction document that already exists is kept (a person
//   who changed their reaction since keeps the new one), and the totals are
//   recounted from the documents inside a transaction, so a reaction the API
//   writes at the same moment is never lost from the count.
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
  /** Likers left out because their account no longer exists (no profile). */
  skippedDeleted: number;
  changed: number;
  reactionsCreated: number;
  written: number;
}

/** [uids] that have a `profiles/{uid}` (a deleted account has none), read in batches. */
export async function withProfiles(db: Firestore, uids: string[]): Promise<Set<string>> {
  const live = new Set<string>();
  for (let i = 0; i < uids.length; i += 300) {
    const slice = uids.slice(i, i + 300);
    const snaps = await db.getAll(...slice.map((u) => db.doc(`profiles/${u}`)), { fieldMask: [] });
    snaps.forEach((s, j) => {
      if (s.exists) live.add(slice[j]!);
    });
  }
  return live;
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
  // Someone with no reaction document and no profile is a deleted account: never brought back.
  const missing = likers(data.likedBy).filter((u) => !existing.has(u));
  const live = missing.length > 0 ? await withProfiles(db, missing) : new Set<string>();
  const gone = missing.filter((u) => !live.has(u));
  summary.skippedDeleted += gone.length;
  const likedBy = likers(data.likedBy).filter((u) => !gone.includes(u));
  const plan = planParent({ likedBy, existing, storedCounts: data.reactionCounts, storedTotal: data.reactionCount });
  if (plan.current) return;
  summary.changed++;
  summary.reactionsCreated += plan.toCreate.length;
  log(`${apply ? "backfill" : "would backfill"} ${parent.path}: +${plan.toCreate.length} reactions, ${plan.total} in all`);
  if (!apply) return;

  const at = Timestamp.fromDate(dateOf(data.updatedAt) ?? dateOf(data.createdAt) ?? now);
  await retryAborted(() => createMissing(db, parent, plan.toCreate, at));
  // Recount from what is stored at this moment, in a transaction: a reaction the API writes meanwhile
  // (it changes the documents and the totals in one transaction) either lands before the recount reads
  // or makes it retry, so the totals can't be written from a stale count.
  if (await retryAborted(() => recount(db, parent))) summary.written++;
}

/**
 * Runs [fn] again, after a short jittered wait, when its transaction was aborted for contention (a popular
 * item takes many reactions at once; the SDK's own few retries can run out). Anything else is thrown.
 */
export async function retryAborted<T>(fn: () => Promise<T>, attempts = 8): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const err = e as { code?: unknown; message?: unknown } | null;
      const aborted = err?.code === 10 || err?.code === "aborted" || /ABORTED|lock timeout|too much contention|transaction is invalid or closed/i.test(String(err?.message ?? ""));
      if (i >= attempts || !aborted) throw e;
      await new Promise((r) => setTimeout(r, Math.round((100 + Math.random() * 200) * i)));
    }
  }
}

/** Documents a transaction creates at once (well inside Firestore's limits). */
const createChunk = 400;

/**
 * Writes the like documents for [uids], [createChunk] at a time, each chunk in a transaction that reads the
 * parent again and only makes one for someone still in its likedBy and without a document: a person who
 * took their like back, or reacted through the API, since the plan was made keeps what they did. A parent
 * deleted meanwhile is skipped. Returns how many it made.
 */
export async function createMissing(db: Firestore, parent: DocumentReference, uids: string[], at: Timestamp): Promise<number> {
  let made = 0;
  for (let i = 0; i < uids.length; i += createChunk) {
    const slice = uids.slice(i, i + createChunk);
    made += await db.runTransaction(async (tx) => {
      const snap = await tx.get(parent);
      if (!snap.exists) return 0;
      const still = new Set(likers(snap.get("likedBy")));
      const refs = slice.filter((u) => still.has(u)).map((u) => parent.collection("reactions").doc(u));
      if (refs.length === 0) return 0;
      const found = await tx.getAll(...refs);
      let n = 0;
      found.forEach((d, j) => {
        if (d.exists) return;
        tx.create(refs[j]!, { uid: refs[j]!.id, type: "like", createdAt: at, updatedAt: at, backfill: true });
        n++;
      });
      return n;
    });
  }
  return made;
}

/**
 * Sets the parent's `reactionCounts` and `reactionCount` from its reaction documents, reading the parent
 * and the documents in one transaction. False (nothing written) when the parent has been deleted.
 */
export async function recount(db: Firestore, parent: DocumentReference): Promise<boolean> {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(parent);
    if (!snap.exists) return false;
    const docs = await tx.get(parent.collection("reactions").select("type"));
    const existing = new Map<string, string>(docs.docs.map((d) => [d.id, String(d.get("type") ?? "")]));
    const final = planParent({ likedBy: [], existing, storedCounts: undefined, storedTotal: undefined });
    tx.update(parent, { reactionCounts: final.counts, reactionCount: final.total });
    return true;
  });
}

export async function runBackfill(db: Firestore, apply: boolean, log: (m: string) => void = console.log, now: Date = new Date()): Promise<Summary> {
  const summary: Summary = { parents: 0, skippedDeleted: 0, changed: 0, reactionsCreated: 0, written: 0 };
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
  if (summary.skippedDeleted > 0) log(`${summary.skippedDeleted} likes of deleted accounts (no profile) were left out.`);
  log(`${summary.parents} posts and comments looked at, ${summary.changed} ${apply ? "backfilled" : "to backfill"}, ${summary.reactionsCreated} reactions ${apply ? "created" : "to create"}.`);
  if (!apply) log("Dry run: nothing written. Rerun with --apply.");
  return summary;
}

/** Whether --apply may run: only with --allow-after-hf1 (likedBy is stale since HF1, so a re-run could revive likes). */
export function applyAllowed(args: string[]): boolean {
  return !args.includes("--apply") || args.includes("--allow-after-hf1");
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
  if (!applyAllowed(args)) {
    console.error(
      "Refusing --apply: since HF1 the API no longer keeps likedBy in step, so it holds likes people took back and people whose accounts are gone,\n" +
        "and this backfill would make them live reactions again. Pass --allow-after-hf1 only if you are sure likedBy is still current.\n" +
        "To clear likedBy instead, use scripts/remove-liked-by.ts --even-if-not-backfilled.",
    );
    process.exit(2);
  }
  console.warn("WARNING: after HF1 likedBy is stale; do not re-run this backfill. Use scripts/remove-liked-by.ts --even-if-not-backfilled to clear it.");
  initializeApp({ projectId: project });
  await runBackfill(getFirestore(), args.includes("--apply"));
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
