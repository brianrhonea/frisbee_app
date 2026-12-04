import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  assertAllowedProject,
  cacheControl,
  contentType,
  coverIds,
  coversPrefix,
  defaultAssetsDir,
  devProject,
  listCoverFiles,
  planUploads,
  projectArg,
  runUpload,
  type CoverBucket,
} from "../../scripts/upload-covers";

const shared = JSON.parse(
  readFileSync(join(__dirname, "../../../../packages/shared/fixtures/cover_presets/cases.json"), "utf8"),
) as { cases: Array<{ presets: Array<{ id: string }> }> };

describe("upload-covers: the files", () => {
  it("publishes exactly the shared designs, a full and a thumbnail each, under covers/v1/", () => {
    const files = listCoverFiles(readdirSync(defaultAssetsDir));
    const ids = shared.cases[0]!.presets.map((p) => p.id).sort();
    expect(coverIds(files)).toEqual(ids);
    expect(files).toHaveLength(ids.length * 2);
    for (const id of ids) {
      expect(files.map((f) => f.path)).toContain(`covers/v1/${id}.webp`);
      expect(files.map((f) => f.path)).toContain(`covers/v1/${id}.thumb.webp`);
    }
  });

  it("ignores sources, svg and json", () => {
    const files = listCoverFiles(["a.svg", "fallbacks.json", "sources", "a.webp", "a.thumb.webp", "b-c.webp", "Bad.webp", "x.png"]);
    expect(files.map((f) => f.path)).toEqual(["covers/v1/a.thumb.webp", "covers/v1/a.webp", "covers/v1/b-c.webp"]);
    expect(files.map((f) => f.id)).toEqual(["a", "a", "b-c"]);
  });

  it("serves webp, cached for a year, immutable", () => {
    expect(coversPrefix).toBe("covers/v1/");
    expect(contentType).toBe("image/webp");
    expect(cacheControl).toBe("public, max-age=31536000, immutable");
  });
});

describe("upload-covers: plan and run", () => {
  const files = listCoverFiles(["a.webp", "a.thumb.webp", "b.webp", "b.thumb.webp"]);

  it("skips objects that exist", () => {
    const plan = planUploads(files, new Set(["covers/v1/a.webp", "covers/v1/b.thumb.webp"]));
    expect(plan.skip.map((f) => f.path)).toEqual(["covers/v1/a.webp", "covers/v1/b.thumb.webp"]);
    expect(plan.upload.map((f) => f.path)).toEqual(["covers/v1/a.thumb.webp", "covers/v1/b.webp"]);
  });

  const fakeBucket = (existing: string[]) => {
    const created: Array<{ path: string; meta: unknown }> = [];
    const bucket: CoverBucket = {
      exists: async (p) => existing.includes(p),
      create: async (p, _d, meta) => {
        created.push({ path: p, meta });
      },
    };
    return { bucket, created };
  };

  it("a dry run writes nothing", async () => {
    const { bucket, created } = fakeBucket([]);
    const r = await runUpload(bucket, files, () => Buffer.from("x"), false, () => {});
    expect(r.written).toBe(0);
    expect(created).toEqual([]);
    expect(r.plan.upload).toHaveLength(4);
  });

  it("--apply writes the missing ones with the headers, and never an existing one", async () => {
    const { bucket, created } = fakeBucket(["covers/v1/a.webp"]);
    const log: string[] = [];
    const r = await runUpload(bucket, files, () => Buffer.from("x"), true, (m) => log.push(m));
    expect(r.written).toBe(3);
    expect(created.map((c) => c.path)).toEqual(["covers/v1/a.thumb.webp", "covers/v1/b.thumb.webp", "covers/v1/b.webp"]);
    expect(created.every((c) => JSON.stringify(c.meta) === JSON.stringify({ contentType, cacheControl }))).toBe(true);
    expect(log.some((m) => m.includes("skip covers/v1/a.webp"))).toBe(true);
  });

  it("a second run uploads nothing", async () => {
    const all = files.map((f) => f.path);
    const { bucket, created } = fakeBucket(all);
    const r = await runUpload(bucket, files, () => Buffer.from("x"), true, () => {});
    expect(r.written).toBe(0);
    expect(created).toEqual([]);
  });
});

describe("upload-covers: the project guard", () => {
  it("allows the dev project, and demo-* with an emulator", () => {
    expect(() => assertAllowedProject(devProject, undefined)).not.toThrow();
    expect(() => assertAllowedProject("demo-frisbee", "127.0.0.1:8080")).not.toThrow();
  });
  it("refuses anything else, and no project", () => {
    expect(() => assertAllowedProject("frisbee-app-brianrhonea", undefined)).toThrow();
    expect(() => assertAllowedProject("demo-frisbee", undefined)).toThrow();
    expect(() => assertAllowedProject(undefined, undefined)).toThrow();
  });
  it("reads --project", () => {
    expect(projectArg(["--project", "p", "--apply"])).toBe("p");
    expect(projectArg(["--apply"])).toBeUndefined();
    expect(projectArg(["--project", "--apply"])).toBeUndefined();
  });
});
