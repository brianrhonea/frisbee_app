import { type CoverSource, coverImage } from "@/lib/covers";
import { CoverImg } from "./CoverImg";
import "./cover-card.css";

/**
 * The wide picture across the top of a CoverCard (the app's CoverStrip). Decoration only: hidden from
 * assistive tech, empty alt. The source is the uploaded photo, else the chosen design, else the default
 * design for `docId` (lib/covers.ts). Its colour is painted first (the design's own, or accent-soft behind a
 * photo, or the neutral field for a design this build doesn't know), so loading, a failed load and offline
 * keep the same height.
 *
 * Pass `cover` only where the data carries the cover fields; a surface without them gets no strip
 * (CoverCard does that), never a guessed default.
 */
export function CoverStrip({ cover }: { cover: CoverSource }) {
  // A card shows the small version of a design (600x200); a photo is the uploaded header.
  const image = coverImage(cover, "thumb");
  const color = image.fallback ?? (image.kind === "photo" ? "var(--accent-soft)" : "var(--field)");
  return (
    <div className="cover-strip" aria-hidden="true" data-cover={image.kind === "photo" ? "photo" : `design:${image.id}`} style={{ backgroundColor: color }}>
      <CoverImg src={image.url} />
    </div>
  );
}
