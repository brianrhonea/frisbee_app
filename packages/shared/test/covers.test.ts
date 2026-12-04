// Ready-made covers (covers.ts) against fixtures/cover_presets/cases.json,
// which the app's Dart port tests against too.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { coverPresetIdSchema, coverPresets, defaultCoverPreset, effectiveCover, isCoverPresetId } from "../src/index.js";
import { fixture } from "./shared_fixtures.js";

interface Cases {
  presets: Array<{ id: string; name: string; group: string }>;
  defaults: Array<{ docId: string; hash: number; id: string }>;
  effectiveCover: Array<{
    docId: string;
    headerUrl?: string | null;
    coverPreset?: string | null;
    expected: { kind: string; url?: string; id?: string };
  }>;
}
const [cases] = fixture<Cases>("cover_presets/cases.json").cases as [Cases];

describe("cover presets", () => {
  it("lists the 19 designs in the fixture's order: 5 scenes, 6 sport, 8 colors", () => {
    expect(coverPresets.map((p) => ({ ...p }))).toEqual(cases.presets);
    expect(coverPresets).toHaveLength(19);
    expect(coverPresets.slice(0, 5).every((p) => p.group === "scenes")).toBe(true);
    expect(coverPresets.slice(5, 11).every((p) => p.group === "sport")).toBe(true);
    expect(coverPresets.slice(11).every((p) => p.group === "colors")).toBe(true);
  });

  it("has artwork for every design", () => {
    for (const p of coverPresets) {
      for (const f of [`${p.id}.svg`, `${p.id}.webp`, `${p.id}.thumb.webp`]) {
        expect(existsSync(new URL(`../assets/covers/${f}`, import.meta.url)), f).toBe(true);
      }
    }
  });

  it("renders the webp at 1500x500 and the thumbnail at 600x200", () => {
    for (const p of coverPresets) {
      const dims = (f: string) => {
        const b = readFileSync(new URL(`../assets/covers/${f}`, import.meta.url));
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

  it("picks the default design from the doc id as the fixture says", () => {
    for (const c of cases.defaults) expect(defaultCoverPreset(c.docId), c.docId).toBe(c.id);
  });

  it("is stable and spreads across designs", () => {
    expect(defaultCoverPreset("team-1")).toBe(defaultCoverPreset("team-1"));
    const seen = new Set(Array.from({ length: 400 }, (_, i) => defaultCoverPreset(`id${i}`)));
    expect(seen.size).toBe(19);
  });

  it("works out the cover to draw as the fixture says", () => {
    for (const c of cases.effectiveCover) {
      const { docId, expected, ...cover } = c;
      expect(effectiveCover(cover, docId), JSON.stringify(c)).toEqual(expected);
    }
  });
});
