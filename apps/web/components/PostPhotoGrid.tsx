"use client";
import type { PostImage } from "@stall10/shared";
import { useCallback, useEffect, useState } from "react";
import { MemberImage } from "./MemberImage";
import { NavIcon } from "./NavIcons";
import { PhotoViewer } from "./ui/PhotoViewer";
import "./PostPhotoGrid.css";

/** A post photo as the grid needs it (the API adds a public [url] for photos anyone may see). */
export type PostGridImage = Pick<PostImage, "path"> & Partial<PostImage> & { url?: string };

const MAX_PHOTOS = 4;

/** A photo's source as the gallery sees it: its link, `null` while not known yet, `false` once it failed to load. */
export type PhotoSource = string | null | false;

function Tile({
  image,
  index,
  total,
  author,
  onResolved,
  onOpen,
  numberFrom,
}: {
  image: PostGridImage;
  index: number;
  total: number;
  /** The number in this tile's label (its index when the grid is the whole set). */
  numberFrom: number;
  author: string;
  onResolved: (index: number, src: PhotoSource) => void;
  onOpen: (index: number) => void;
}) {
  const [failed, setFailed] = useState(false);
  // Changing the key remounts the image, which tries its link (and Storage) again.
  const [attempt, setAttempt] = useState(0);
  const status = useCallback(
    (s: { src: string | null; failed: boolean }) => {
      setFailed(s.failed);
      onResolved(index, s.failed ? false : s.src);
    },
    [index, onResolved],
  );
  const label = `Photo ${numberFrom + 1} of ${total} from ${author}'s post`;
  return (
    <div className="post-photo-tile" data-testid="post-photo-tile">
      <button type="button" className="post-photo-open" aria-label={label} disabled={failed} hidden={failed} onClick={(e) => {
          e.currentTarget.focus(); // Safari does not focus a clicked button; the gallery gives focus back to this tile.
          onOpen(index);
        }}>
        <MemberImage key={attempt} path={image.path} url={image.url ?? ""} alt="" onStatus={status} failedView={null} />
      </button>
      {failed && (
        <button
          type="button"
          className="post-photo-retry"
          aria-label={`Photo ${numberFrom + 1} of ${total} from ${author}'s post could not load. Tap to retry`}
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          <NavIcon name="refresh" size={24} />
          <span aria-hidden="true">Tap to retry</span>
        </button>
      )}
    </div>
  );
}

/**
 * The photos of a post, 1 to 4: one at 4:5; two side by side at 4:5; three with a large one on the left
 * and two stacked; four as 2x2 squares. Each tile is a button that calls [onOpen] with its index and the
 * photos' resolved sources so far (null where one isn't known yet). Boxes are sized by aspect-ratio, so
 * nothing moves while the photos load.
 */
export function PostPhotoGrid({
  images,
  author,
  onOpen,
  onSourcesChange,
  className,
  labelOffset = 0,
  labelTotal,
}: {
  images: PostGridImage[];
  author: string;
  onOpen: (index: number, sources: PhotoSource[]) => void;
  /** Called as photos resolve, so a gallery that is already open can pick up the late ones. */
  onSourcesChange?: (sources: PhotoSource[]) => void;
  className?: string;
  /** When this grid is part of a longer set (a team post's hero is photo 1): how many photos come before it, and the set's size. */
  labelOffset?: number;
  labelTotal?: number;
}) {
  const shown = images.slice(0, MAX_PHOTOS);
  const [sources, setSources] = useState<PhotoSource[]>(() => shown.map(() => null));
  const resolved = useCallback((i: number, src: PhotoSource) => {
    setSources((prev) => {
      if (prev[i] === src) return prev;
      const next = [...prev];
      next[i] = src;
      return next;
    });
  }, []);
  useEffect(() => onSourcesChange?.(sources), [sources, onSourcesChange]);
  if (shown.length === 0) return null;
  return (
    <div className={`post-photo-grid n${shown.length}${className ? ` ${className}` : ""}`} data-testid="post-photo-grid">
      {shown.map((img, i) => (
        <Tile key={img.path} image={img} index={i} total={labelTotal ?? shown.length} numberFrom={labelOffset + i} author={author} onResolved={resolved} onOpen={(n) => onOpen(n, sources)} />
      ))}
    </div>
  );
}

/** The grid plus the full-screen gallery it opens (what the post cards use). */
export function PostPhotos({ images, author, className }: { images: PostGridImage[]; author: string; className?: string }) {
  const [open, setOpen] = useState<{ index: number; sources: PhotoSource[] } | null>(null);
  const live = useCallback((sources: PhotoSource[]) => setOpen((o) => (o ? { ...o, sources } : o)), []);
  return (
    <>
      <PostPhotoGrid images={images} author={author} className={className} onSourcesChange={live} onOpen={(index, sources) => setOpen({ index, sources })} />
      {open && <PhotoViewer sources={open.sources} startIndex={open.index} label={`Photos from ${author}'s post`} onClose={() => setOpen(null)} />}
    </>
  );
}
