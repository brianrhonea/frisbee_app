// Ready-made cover designs for profiles, teams, groups and clubs.
//
// A person, or a team/group/club admin, can pick one of these instead of
// uploading a header photo. The choice is stored as a short design id in a
// `coverPreset` field (profiles/{uid}.coverPreset beside headerUrl;
// teams/{id}.coverPreset and teamDirectory/{id}.coverPreset).
//
// Artwork: packages/shared/assets/covers/<id>.webp (1500x500) and
// <id>.thumb.webp (600x200), built by scripts/render-covers.mjs from the
// <id>.svg or sources/<id>.webp next to them. The images are HOSTED in Firebase
// Storage (covers/v1/, public read, written only by the upload script, never
// overwritten); clients download them from there (coverPresetPath,
// coverPresetUrl) and paint `fallback` while loading or offline.
//
// Contract rules (the tests pin them):
//   - Ids are APPEND-ONLY: never remove, rename or reorder one. The server
//     (API zod, Firestore rules, browse allow-list) accepts exactly this list.
//   - New designs go into `coverPresets` (the picker) only. They never join
//     `defaultCoverPool`, which is frozen.
//   - A changed picture is a new id (or the covers/v2/ path), never an
//     overwrite of covers/v1/.
import { z } from "zod";

export type CoverPresetGroup = "scenes" | "sport" | "colors";

export interface CoverPreset {
  readonly id: string;
  readonly name: string;
  readonly group: CoverPresetGroup;
  /** The image's average colour, "#rrggbb": painted while the image loads or when offline. */
  readonly fallback: string;
}

export const coverPresets = [
  { id: "golden-hour", name: "Golden hour", group: "scenes", fallback: "#738860" },
  { id: "night-stadium", name: "Night stadium", group: "scenes", fallback: "#2b4a35" },
  { id: "beach-sunset", name: "Beach sunset", group: "scenes", fallback: "#b17f7e" },
  { id: "misty-morning", name: "Misty morning", group: "scenes", fallback: "#809887" },
  { id: "disc-closeup", name: "Disc in the grass", group: "scenes", fallback: "#7ea052" },
  { id: "sunset-huck", name: "Sunset huck", group: "sport", fallback: "#a453a2" },
  { id: "night-game", name: "Night game", group: "sport", fallback: "#13242d" },
  { id: "beach", name: "Beach", group: "sport", fallback: "#a2d3c7" },
  { id: "field-lines", name: "Field lines", group: "sport", fallback: "#21974c" },
  { id: "disc-pattern", name: "Disc pattern", group: "sport", fallback: "#463cca" },
  { id: "park", name: "Pickup park", group: "sport", fallback: "#83aa97" },
  { id: "grad-indigo", name: "Indigo", group: "colors", fallback: "#7547e1" },
  { id: "grad-ocean", name: "Ocean", group: "colors", fallback: "#0fafb5" },
  { id: "grad-sunrise", name: "Sunrise", group: "colors", fallback: "#f7593a" },
  { id: "grad-dusk", name: "Dusk", group: "colors", fallback: "#6e1a54" },
  { id: "solid-slate", name: "Slate", group: "colors", fallback: "#324155" },
  { id: "solid-teal", name: "Teal", group: "colors", fallback: "#0e766e" },
  { id: "solid-amber", name: "Amber", group: "colors", fallback: "#d87706" },
  { id: "solid-zinc", name: "Light gray", group: "colors", fallback: "#e4e4e6" },
  { id: "aerial-field", name: "Aerial Field", group: "scenes", fallback: "#456515" },
  { id: "golden-hour-disc", name: "Golden Hour Disc", group: "scenes", fallback: "#776e40" },
  { id: "sunset-stadium", name: "Sunset Stadium", group: "scenes", fallback: "#7b4635" },
  { id: "twilight-flight", name: "Twilight Flight", group: "sport", fallback: "#254370" },
  { id: "field-motion", name: "Field Motion", group: "sport", fallback: "#276a49" },
  { id: "neon-flight", name: "Neon Flight", group: "sport", fallback: "#2d2e3b" },
  { id: "summer-flight", name: "Summer Flight", group: "sport", fallback: "#56a97a" },
] as const satisfies readonly CoverPreset[];

export type CoverPresetId = (typeof coverPresets)[number]["id"];

/**
 * The designs a page without a cover draws by default, in a FIXED order.
 * THIS LIST MUST NEVER CHANGE (no additions, removals or reordering): the
 * default is picked by index, so any change would swap the cover shown on
 * every page that relies on it. Designs added later go in `coverPresets`
 * only. The Dart port mirrors it.
 */
export const defaultCoverPool: readonly CoverPresetId[] = [
  "golden-hour",
  "night-stadium",
  "beach-sunset",
  "misty-morning",
  "disc-closeup",
  "sunset-huck",
  "night-game",
  "beach",
  "field-lines",
  "disc-pattern",
  "park",
  "grad-indigo",
  "grad-ocean",
  "grad-sunrise",
  "grad-dusk",
  "solid-slate",
  "solid-teal",
  "solid-amber",
  "solid-zinc",
  "aerial-field",
  "golden-hour-disc",
  "sunset-stadium",
  "twilight-flight",
  "field-motion",
  "neon-flight",
  "summer-flight",
];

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
 * Whether [s] looks like a design id (lowercase words joined by single
 * hyphens, at most 40 characters). A client uses it for ids it does not know
 * (a design added after that app version shipped); it never trusts anything
 * else as a path.
 */
export function isWellFormedCoverId(s: unknown): s is string {
  return typeof s === "string" && s.length <= 40 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
}

/** The Storage object path of a design: covers/v1/<id>.webp (1500x500) or covers/v1/<id>.thumb.webp (600x200). */
export function coverPresetPath(id: string, size: "full" | "thumb"): string {
  return `covers/v1/${id}${size === "thumb" ? ".thumb.webp" : ".webp"}`;
}

/**
 * The download URL of a design in the Storage [bucket] (the client's
 * configured one), in the same form as the app's other Storage URLs minus the
 * token (these files are public):
 * https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<urlencoded path>?alt=media
 */
export function coverPresetUrl(bucket: string, id: string, size: "full" | "thumb"): string {
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(coverPresetPath(id, size))}?alt=media`;
}

/**
 * The design shown when a page has no cover photo and no chosen design.
 * Nothing is written for it.
 *
 * Algorithm (the Dart port mirrors it exactly):
 *   1. Take [docId] as UTF-8 bytes (the empty string has none).
 *   2. FNV-1a, 32 bit: h = 0x811C9DC5; for each byte b: h = h XOR b, then
 *      h = (h * 0x01000193) mod 2^32.
 *   3. The design is defaultCoverPool[h mod defaultCoverPool.length] (the
 *      frozen pool of 26).
 */
export function defaultCoverPreset(docId: string): CoverPresetId {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(docId)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return defaultCoverPool[(h >>> 0) % defaultCoverPool.length]!;
}

export type EffectiveCover =
  | { kind: "photo"; url: string }
  | {
      kind: "preset";
      id: string;
      /** False for a well-formed id this client's list lacks (a newer design): draw it from Storage with a neutral fallback colour. */
      known: boolean;
    };

/**
 * What to draw: the cover photo when there is one (a non-empty `headerUrl`),
 * else the chosen design, else the default for [docId]. The photo wins if a
 * stale doc somehow holds both (the rules and API never write both).
 *
 * A well-formed design id this client does not list is still returned
 * (`known: false`) so an older app shows designs added later; a malformed or
 * non-string id is ignored, as if none were chosen.
 */
export function effectiveCover(
  cover: { headerUrl?: string | null; coverPreset?: string | null },
  docId: string,
): EffectiveCover {
  const url = typeof cover.headerUrl === "string" ? cover.headerUrl.trim() : "";
  if (url) return { kind: "photo", url };
  if (isCoverPresetId(cover.coverPreset)) return { kind: "preset", id: cover.coverPreset, known: true };
  if (isWellFormedCoverId(cover.coverPreset)) return { kind: "preset", id: cover.coverPreset, known: false };
  return { kind: "preset", id: defaultCoverPreset(docId), known: true };
}
