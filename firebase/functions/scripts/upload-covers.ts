// Uploads the ready-made cover designs (packages/shared/assets/covers/
// <id>.webp and <id>.thumb.webp) to Firebase Storage under covers/v1/, where
// clients download them (coverPresetPath in packages/shared/src/covers.ts;
// storage.rules lets anyone read covers/ and nobody write it).
//
// Objects are served as image/webp with
//   Cache-Control: public, max-age=31536000, immutable
// so they are NEVER overwritten: an object that already exists is skipped and
// reported, and the write itself carries a "does not exist yet" precondition.
// A changed design goes to a new id or to covers/v2/, never over v1.
//
// Dry run (the default: reads only, prints the plan):
//   npx tsx scripts/upload-covers.ts --project frisbee-app-brianrhonea-dev
// Then for real:
//   npx tsx scripts/upload-covers.ts --project frisbee-app-brianrhonea-dev --apply
//
// The project id must be passed and must be the dev project, or a demo-*
// project with the Storage emulator (FIRESTORE_EMULATOR_HOST set, and
// FIREBASE_STORAGE_EMULATOR_HOST for the emulator's Storage), as
// backfill-fid-owners.ts. Needs Application Default Credentials for dev
// (`gcloud auth application-default login`). Never run against prod.
//
// The files are read by path (this package doesn't install packages/shared);
// the list of designs is simply the assets folder, and a test keeps it equal
// to the shared fixture.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { initializeApp } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";

import { assertAllowedProject, devProject } from "./backfill-fid-owners";

export { assertAllowedProject, devProject };

export const coversPrefix = "covers/v1/";
export const contentType = "image/webp";
export const cacheControl = "public, max-age=31536000, immutable";

/** The folder of the artwork, relative to this script. */
export const defaultAssetsDir = join(__dirname, "../../../packages/shared/assets/covers");

export interface CoverFile {
  /** The design id. */
  id: string;
  /** "<id>.webp" or "<id>.thumb.webp". */
  file: string;
  /** The object path in the bucket. */
  path: string;
}

/**
 * The files to publish from the names in the assets folder: for every
 * <id>.webp (1500x500) and <id>.thumb.webp (600x200), sorted by path. Other
 * files (svg, fallbacks.json) and subfolders (sources/) are not published.
 */
export function listCoverFiles(names: string[]): CoverFile[] {
  const out: CoverFile[] = [];
  for (const file of names) {
    const m = /^([a-z0-9]+(?:-[a-z0-9]+)*?)(\.thumb)?\.webp$/.exec(file);
    if (!m) continue;
    out.push({ id: m[1]!, file, path: coversPrefix + file });
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** The design ids in [files], sorted. */
export const coverIds = (files: CoverFile[]) => [...new Set(files.map((f) => f.id))].sort();

export interface Plan {
  upload: CoverFile[];
  skip: CoverFile[];
}

/** Splits [files] into those to upload and those whose object already exists (never overwritten). */
export function planUploads(files: CoverFile[], existing: ReadonlySet<string>): Plan {
  const plan: Plan = { upload: [], skip: [] };
  for (const f of files) (existing.has(f.path) ? plan.skip : plan.upload).push(f);
  return plan;
}

/** The slice of a Storage bucket this script uses (a fake in tests). */
export interface CoverBucket {
  exists(path: string): Promise<boolean>;
  /** Writes [data] at [path] only if no object is there. */
  create(path: string, data: Buffer, meta: { contentType: string; cacheControl: string }): Promise<void>;
}

export async function runUpload(
  bucket: CoverBucket,
  files: CoverFile[],
  readFile: (file: string) => Buffer,
  apply: boolean,
  log: (m: string) => void = console.log,
): Promise<{ plan: Plan; written: number }> {
  const existing = new Set<string>();
  for (const f of files) if (await bucket.exists(f.path)) existing.add(f.path);
  const plan = planUploads(files, existing);
  log(`${files.length} files, ${plan.upload.length} to upload, ${plan.skip.length} already there (skipped, never overwritten).`);
  for (const f of plan.skip) log(`skip ${f.path} (exists)`);
  for (const f of plan.upload) log(`${apply ? "upload" : "would upload"} ${f.path}`);
  if (!apply) {
    log("Dry run: nothing written. Rerun with --apply.");
    return { plan, written: 0 };
  }
  let written = 0;
  for (const f of plan.upload) {
    await bucket.create(f.path, readFile(f.file), { contentType, cacheControl });
    written++;
  }
  log(`Wrote ${written} objects.`);
  return { plan, written };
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
    console.error("usage: tsx scripts/upload-covers.ts --project <id> [--apply]");
    process.exit(2);
  }
  try {
    assertAllowedProject(project, process.env.FIRESTORE_EMULATOR_HOST);
  } catch (e) {
    console.error(String(e instanceof Error ? e.message : e));
    process.exit(2);
  }
  initializeApp({ projectId: project, storageBucket: `${project}.firebasestorage.app` });
  const gcs = getStorage().bucket();
  const bucket: CoverBucket = {
    exists: async (path) => (await gcs.file(path).exists())[0],
    create: async (path, data, meta) => {
      // ifGenerationMatch 0: fails if the object appeared since the check.
      await gcs.file(path).save(data, { resumable: false, contentType: meta.contentType, metadata: { cacheControl: meta.cacheControl }, preconditionOpts: { ifGenerationMatch: 0 } });
    },
  };
  const files = listCoverFiles(readdirSync(defaultAssetsDir));
  await runUpload(bucket, files, (f) => readFileSync(join(defaultAssetsDir, f)), args.includes("--apply"));
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
