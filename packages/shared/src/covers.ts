// Ready-made cover designs for profiles, teams, groups and clubs.
//
// A person, or a team/group/club admin, can pick one of these instead of
// uploading a header photo. The choice is stored as a short design id in a
// `coverPreset` field (profiles/{uid}.coverPreset beside headerUrl;
// teams/{id}.coverPreset and teamDirectory/{id}.coverPreset). The artwork is
// in packages/shared/assets/covers/<id>.svg (source), <id>.webp (1500x500)
// and <id>.thumb.webp (600x200); scripts/render-covers.mjs rebuilds them.
//
// The list order is part of the contract: defaultCoverPreset() indexes it,
// and the Dart port in the app mirrors both. Never reorder or remove an id;
// append new ones (which changes the default for pages that rely on it, so
// that needs an owner decision).
import { z } from "zod";

export type CoverPresetGroup = "scenes" | "sport" | "colors";

export interface CoverPreset {
  readonly id: string;
  readonly name: string;
  readonly group: CoverPresetGroup;
}

export const coverPresets = [
  { id: "golden-hour", name: "Golden hour", group: "scenes" },
  { id: "night-stadium", name: "Night stadium", group: "scenes" },
  { id: "beach-sunset", name: "Beach sunset", group: "scenes" },
  { id: "misty-morning", name: "Misty morning", group: "scenes" },
  { id: "disc-closeup", name: "Disc in the grass", group: "scenes" },
  { id: "sunset-huck", name: "Sunset huck", group: "sport" },
  { id: "night-game", name: "Night game", group: "sport" },
  { id: "beach", name: "Beach", group: "sport" },
  { id: "field-lines", name: "Field lines", group: "sport" },
  { id: "disc-pattern", name: "Disc pattern", group: "sport" },
  { id: "park", name: "Pickup park", group: "sport" },
  { id: "grad-indigo", name: "Indigo", group: "colors" },
  { id: "grad-ocean", name: "Ocean", group: "colors" },
  { id: "grad-sunrise", name: "Sunrise", group: "colors" },
  { id: "grad-dusk", name: "Dusk", group: "colors" },
  { id: "solid-slate", name: "Slate", group: "colors" },
  { id: "solid-teal", name: "Teal", group: "colors" },
  { id: "solid-amber", name: "Amber", group: "colors" },
  { id: "solid-zinc", name: "Light gray", group: "colors" },
] as const satisfies readonly CoverPreset[];

export type CoverPresetId = (typeof coverPresets)[number]["id"];

// TextEncoder exists in every runtime this runs on (Node, browsers); this lib set has no DOM types.
declare const TextEncoder: new () => { encode(s: string): Uint8Array };

const ids = coverPresets.map((p) => p.id) as [CoverPresetId, ...CoverPresetId[]];

/** One of the design ids. */
export const coverPresetIdSchema = z.enum(ids);

/** Whether [v] is a known design id. */
export function isCoverPresetId(v: unknown): v is CoverPresetId {
  return typeof v === "string" && (ids as readonly string[]).includes(v);
}

/**
 * The design shown when a page has no cover photo and no chosen design.
 * Nothing is written for it.
 *
 * Algorithm (the Dart port mirrors it exactly):
 *   1. Take [docId] as UTF-8 bytes (the empty string has none).
 *   2. FNV-1a, 32 bit: h = 0x811C9DC5; for each byte b: h = h XOR b, then
 *      h = (h * 0x01000193) mod 2^32.
 *   3. The design is coverPresets[h mod coverPresets.length] (all 19 designs).
 */
export function defaultCoverPreset(docId: string): CoverPresetId {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(docId)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return coverPresets[(h >>> 0) % coverPresets.length]!.id;
}

export type EffectiveCover = { kind: "photo"; url: string } | { kind: "preset"; id: CoverPresetId };

/**
 * What to draw: the cover photo when there is one (a non-empty `headerUrl`),
 * else the chosen design, else the default for [docId]. The photo wins if a
 * stale doc somehow holds both (the rules and API never write both). An
 * unknown design id is ignored, as if none were chosen.
 */
export function effectiveCover(
  cover: { headerUrl?: string | null; coverPreset?: string | null },
  docId: string,
): EffectiveCover {
  const url = typeof cover.headerUrl === "string" ? cover.headerUrl.trim() : "";
  if (url) return { kind: "photo", url };
  if (isCoverPresetId(cover.coverPreset)) return { kind: "preset", id: cover.coverPreset };
  return { kind: "preset", id: defaultCoverPreset(docId) };
}
