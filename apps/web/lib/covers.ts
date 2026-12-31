import { type CoverPreset, coverPresetUrl, coverPresets, effectiveCover } from "@stall10/shared";

/** The Storage bucket the ready-made cover designs are hosted in (covers/v1/, public read). */
const bucket = () => process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "demo-stall10.appspot.com";

/** What a page's cover holds: the photo and/or the chosen design id (`coverPreset`), and the doc id the default design hashes. */
export interface CoverSource {
  headerUrl?: string | null;
  coverPreset?: string | null;
  docId: string;
}

/** What to paint for a cover: an image address and the colour behind it while it loads (none for a photo or a newer design). */
export interface CoverImage {
  kind: "photo" | "preset";
  url: string;
  fallback?: string;
  /** The design's id, for a preset. */
  id?: string;
}

/** The effective cover (photo, else the chosen design, else the default design) as an address, `thumb` in cards and `full` in headers. */
export function coverImage(cover: CoverSource, size: "full" | "thumb" = "full"): CoverImage {
  const c = effectiveCover(cover, cover.docId);
  if (c.kind === "photo") return { kind: "photo", url: c.url };
  const fallback = c.known ? coverPresets.find((p) => p.id === c.id)?.fallback : undefined;
  return { kind: "preset", id: c.id, url: coverPresetUrl(bucket(), c.id, size), fallback };
}

/** The picker's designs in the shared order, grouped for display. */
export const coverGroups: ReadonlyArray<{ id: CoverPreset["group"]; label: string; presets: readonly CoverPreset[] }> = [
  { id: "scenes", label: "Scenes", presets: coverPresets.filter((p) => p.group === "scenes") },
  { id: "sport", label: "Sport", presets: coverPresets.filter((p) => p.group === "sport") },
  { id: "colors", label: "Colors", presets: coverPresets.filter((p) => p.group === "colors") },
];

/** A design's thumbnail address. */
export const presetThumb = (id: string): string => coverPresetUrl(bucket(), id, "thumb");
