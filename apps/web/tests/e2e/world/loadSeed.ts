import { pathToFileURL } from "node:url";
import { join } from "node:path";

// Root cause of the dead "world" projects: Playwright compiles the TypeScript specs to CommonJS, and when a
// spec statically imports seed.mjs it also rewrites that file's `export` and `import.meta` to CommonJS, but
// Node still loads a .mjs file as an ES module, so the first line fails with "exports is not defined".
// A real ES-module `import()` (built at run time so Playwright's transform leaves it alone) loads seed.mjs
// untouched, and the same file still runs on its own with `node tests/e2e/world/seed.mjs`.
type Seed = typeof import("./seed.mjs");
const realImport = new Function("url", "return import(url)") as (url: string) => Promise<Seed>;
let cached: Promise<Seed> | undefined;

export function loadSeed(): Promise<Seed> {
  cached ??= realImport(pathToFileURL(join(__dirname, "seed.mjs")).href);
  return cached;
}
