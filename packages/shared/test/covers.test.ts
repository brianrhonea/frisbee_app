// Ready-made covers (covers.ts) against fixtures/cover_presets/cases.json,
// which the app's Dart port tests against too.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  coverPresetIdSchema,
  coverPresetPath,
  coverPresetUrl,
  coverPresets,
  defaultCoverPool,
  defaultCoverPreset,
  effectiveCover,
  isCoverPresetId,
  isWellFormedCoverId,
} from "../src/index.js";
import { fixture } from "./shared_fixtures.js";

interface Cases {
  presets: Array<{ id: string; name: string; group: string; fallback: string }>;
  pool: string[];
  defaults: Array<{ docId: string; hash: number; id: string }>;
  effectiveCover: Array<{
    docId: string;
    headerUrl?: string | null;
    coverPreset?: string | null;
    expected: { kind: string; url?: string; id?: string; known?: boolean };
  }>;
  wellFormed: Array<{ id: string; ok: boolean }>;
  paths: Array<{ id: string; full: string; thumb: string }>;
  urls: Array<{ bucket: string; id: string; size: "full" | "thumb"; url: string }>;
}
const [cases] = fixture<Cases>("cover_presets/cases.json").cases as [Cases];
const assets = (f: string) => new URL(`../assets/covers/${f}`, import.meta.url);

// IDS ARE APPEND-ONLY. If this fails you removed, renamed or reordered an id:
// put it back. Add new ids at the END of this list (and in the server
// allow-lists), never to defaultCoverPool.
const pinnedIds = [
  "golden-hour", "night-stadium", "beach-sunset", "misty-morning", "disc-closeup",
  "sunset-huck", "night-game", "beach", "field-lines", "disc-pattern", "park",
  "grad-indigo", "grad-ocean", "grad-sunrise", "grad-dusk",
  "solid-slate", "solid-teal", "solid-amber", "solid-zinc",
  "aerial-field", "golden-hour-disc", "sunset-stadium",
  "twilight-flight", "field-motion", "neon-flight", "summer-flight",
];
// FROZEN FOREVER: the default is picked by index into this list.
const pinnedPool = [
  "golden-hour", "night-stadium", "beach-sunset", "misty-morning", "disc-closeup",
  "sunset-huck", "night-game", "beach", "field-lines", "disc-pattern", "park",
  "grad-indigo", "grad-ocean", "grad-sunrise", "grad-dusk",
  "solid-slate", "solid-teal", "solid-amber", "solid-zinc",
  "aerial-field", "golden-hour-disc", "sunset-stadium",
  "twilight-flight", "field-motion", "neon-flight", "summer-flight",
];

describe("cover presets", () => {
  it("pins the full id list in order (ids are append-only)", () => {
    expect(coverPresets.map((p) => p.id).slice(0, pinnedIds.length)).toEqual(pinnedIds);
    expect(coverPresets.length).toBeGreaterThanOrEqual(pinnedIds.length);
  });

  it("pins the frozen default pool", () => {
    expect([...defaultCoverPool]).toEqual(pinnedPool);
    expect(defaultCoverPool).toHaveLength(26);
    expect(cases.pool).toEqual(pinnedPool);
  });

  it("every pool id is a design", () => {
    for (const id of defaultCoverPool) expect(isCoverPresetId(id), id).toBe(true);
  });

  it("lists the 26 designs in the fixture's order with unique ids and #rrggbb fallbacks", () => {
    expect(coverPresets.map((p) => ({ ...p }))).toEqual(cases.presets);
    expect(coverPresets).toHaveLength(26);
    expect(new Set(coverPresets.map((p) => p.id)).size).toBe(26);
    for (const p of coverPresets) {
      expect(p.fallback, p.id).toMatch(/^#[0-9a-f]{6}$/);
      expect(isWellFormedCoverId(p.id), p.id).toBe(true);
    }
    const count = (g: string) => coverPresets.filter((p) => p.group === g).length;
    expect([count("scenes"), count("sport"), count("colors")]).toEqual([8, 10, 8]);
  });

  it("has artwork for every design, and fallbacks.json (made by the render script) agrees", () => {
    const fallbacks = JSON.parse(readFileSync(assets("fallbacks.json"), "utf8")) as Record<string, string>;
    for (const p of coverPresets) {
      for (const f of [`${p.id}.webp`, `${p.id}.thumb.webp`]) expect(existsSync(assets(f)), f).toBe(true);
      expect(existsSync(assets(`${p.id}.svg`)) || existsSync(assets(`sources/${p.id}.webp`)), `${p.id} source`).toBe(true);
      expect(fallbacks[p.id], p.id).toBe(p.fallback);
    }
    expect(Object.keys(fallbacks).sort()).toEqual(coverPresets.map((p) => p.id).sort());
  });

  it("renders the webp at 1500x500 and the thumbnail at 600x200", () => {
    for (const p of coverPresets) {
      const dims = (f: string) => {
        const b = readFileSync(assets(f));
        expect(b.toString("ascii", 0, 4)).toBe("RIFF");
        expect(b.toString("ascii", 8, 12)).toBe("WEBP");
        const kind = b.toString("ascii", 12, 16);
        if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
        if (kind === "VP8L") {
          const v = b.readUInt32LE(21);
          return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)];
        }
        return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; // VP8
      };
      expect(dims(`${p.id}.webp`), p.id).toEqual([1500, 500]);
      expect(dims(`${p.id}.thumb.webp`), p.id).toEqual([600, 200]);
    }
  });

  it("validates ids", () => {
    for (const p of coverPresets) expect(coverPresetIdSchema.parse(p.id)).toBe(p.id);
    for (const bad of ["", "Beach", "beach ", "nope", "../beach", null, 1, undefined]) {
      expect(coverPresetIdSchema.safeParse(bad).success, String(bad)).toBe(false);
      expect(isCoverPresetId(bad)).toBe(false);
    }
  });

  it("checks well-formed ids as the fixture says", () => {
    for (const c of cases.wellFormed) expect(isWellFormedCoverId(c.id), c.id).toBe(c.ok);
    for (const bad of [null, undefined, 1, {}, []]) expect(isWellFormedCoverId(bad)).toBe(false);
  });

  it("builds Storage paths and download URLs as the fixture says", () => {
    for (const c of cases.paths) {
      expect(coverPresetPath(c.id, "full")).toBe(c.full);
      expect(coverPresetPath(c.id, "thumb")).toBe(c.thumb);
    }
    for (const c of cases.urls) expect(coverPresetUrl(c.bucket, c.id, c.size), c.url).toBe(c.url);
  });

  it("picks the default design from the doc id as the fixture says", () => {
    for (const c of cases.defaults) expect(defaultCoverPreset(c.docId), c.docId).toBe(c.id);
  });

  it("is stable and spreads across the whole pool", () => {
    expect(defaultCoverPreset("team-1")).toBe(defaultCoverPreset("team-1"));
    const seen = new Set(Array.from({ length: 1000 }, (_, i) => defaultCoverPreset(`id${i}`)));
    expect(seen.size).toBe(26);
  });

  it("works out the cover to draw as the fixture says", () => {
    for (const c of cases.effectiveCover) {
      const { docId, expected, ...cover } = c;
      expect(effectiveCover(cover, docId), JSON.stringify(c)).toEqual(expected);
    }
  });

  it("still draws a well-formed id this client does not list, and defaults a malformed one", () => {
    expect(effectiveCover({ coverPreset: "future-design" }, "d1")).toEqual({ kind: "preset", id: "future-design", known: false });
    expect(effectiveCover({ coverPreset: "Future/Design" }, "d1")).toEqual({ kind: "preset", id: defaultCoverPreset("d1"), known: true });
    expect(effectiveCover({ coverPreset: "beach" }, "d1")).toEqual({ kind: "preset", id: "beach", known: true });
  });
});
