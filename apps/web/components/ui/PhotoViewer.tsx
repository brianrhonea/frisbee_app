"use client";
import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { clampPan, VIEWER_MAX_ZOOM, VIEWER_STEP, type ViewerView, zoomViewer } from "@/lib/cropMath";
import type { PhotoSource } from "../PostPhotoGrid";
import { Dialog } from "../Dialog";
import { NavIcon } from "../NavIcons";
import "./ui.css";

/** The least horizontal travel (px) that counts as a swipe between photos. */
const SWIPE_MIN = 50;

/**
 * A photo full screen on a dark backdrop (Instagram's profile photo): zoom with the wheel, a pinch, the
 * + and - buttons or keys, or a double click; drag to move it while zoomed. Esc, the close button or a
 * click on the backdrop closes it. It is a modal <dialog>, so focus stays inside and goes back to what
 * opened it.
 */
export function PhotoViewer({
  url,
  sources,
  startIndex = 0,
  label,
  onClose,
}: {
  /** One photo (the profile photo). Or give [sources] for a gallery. */
  url?: string;
  /** Gallery mode: resolved sources: null while a photo's link isn't known yet, false when it failed to load. */
  sources?: PhotoSource[];
  startIndex?: number;
  label: string;
  onClose: () => void;
}) {
  const multi = !!sources && sources.length > 1;
  const list: PhotoSource[] = sources ?? [url ?? null];
  const [index, setIndex] = useState(Math.min(Math.max(startIndex, 0), Math.max(list.length - 1, 0)));
  const current = list[index] || null;
  const failed = list[index] === false;
  const [view, setViewState] = useState<ViewerView>({ zoom: 1, pan: { x: 0, y: 0 } });
  const viewRef = useRef(view);
  const stage = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [dragging, setDragging] = useState(false);

  const set = (v: ViewerView) => {
    viewRef.current = v;
    setViewState(v);
  };
  /** The stage's and the picture's size on screen at zoom 1. */
  const sizes = () => {
    const s = stage.current;
    const p = picture.current;
    const stageSize = { width: s?.clientWidth || 1, height: s?.clientHeight || 1 };
    const pic = { width: p?.offsetWidth || stageSize.width, height: p?.offsetHeight || stageSize.height };
    return { stageSize, pic };
  };
  function zoomTo(next: number, anchor?: { x: number; y: number }) {
    const { stageSize, pic } = sizes();
    set(zoomViewer(stageSize, pic, viewRef.current, next, anchor));
  }
  /** Screen position of a pointer relative to the stage's centre. */
  const fromCentre = (clientX: number, clientY: number) => {
    const r = stage.current?.getBoundingClientRect();
    return r ? { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 } : { x: 0, y: 0 };
  };

  useEffect(() => {
    close.current?.focus();
  }, []);

  const goTo = (i: number) => {
    if (i < 0 || i >= list.length || i === index) return;
    set({ zoom: 1, pan: { x: 0, y: 0 } });
    setIndex(i);
  };
  const goRef = useRef(goTo);
  goRef.current = goTo;
  const indexRef = useRef(index);
  indexRef.current = index;
  // ArrowLeft/ArrowRight move between photos (while not zoomed in, where they pan).
  useEffect(() => {
    if (!multi) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (viewRef.current.zoom > 1) return;
      if (e.key === "ArrowLeft") goRef.current(indexRef.current - 1);
      else if (e.key === "ArrowRight") goRef.current(indexRef.current + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [multi]);

  // Wheel zoom needs a non-passive listener.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { stageSize, pic } = sizes();
      const r = el.getBoundingClientRect();
      const anchor = { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
      set(zoomViewer(stageSize, pic, viewRef.current, viewRef.current.zoom * Math.exp(-e.deltaY * 0.002), anchor));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const moved = useRef(false);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    swipeStart.current = pointers.current.size === 1 ? { x: e.clientX, y: e.clientY } : null;
    moved.current = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    }
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    const v = viewRef.current;
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      zoomTo(v.zoom * (dist / pinch.current), fromCentre((a!.x + b!.x) / 2, (a!.y + b!.y) / 2));
      pinch.current = dist;
      moved.current = true;
    } else if (v.zoom > 1) {
      const dx = now.x - last.x;
      const dy = now.y - last.y;
      if (dx || dy) moved.current = true;
      const { stageSize, pic } = sizes();
      set({ zoom: v.zoom, pan: clampPan(stageSize, pic, v.zoom, { x: v.pan.x + dx, y: v.pan.y + dy }) });
      setDragging(true);
    }
  }
  function up(e: ReactPointerEvent<HTMLDivElement>) {
    // A horizontal swipe (not zoomed in) moves to the next or previous photo.
    const start = swipeStart.current;
    swipeStart.current = null;
    if (multi && start && e.type === "pointerup" && viewRef.current.zoom <= 1) {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) {
        moved.current = true;
        goTo(index + (dx < 0 ? 1 : -1));
      }
    }
    pointers.current.delete(e.pointerId);
    pinch.current = null;
    setDragging(false);
  }

  function key(e: KeyboardEvent<HTMLDivElement>) {
    const v = viewRef.current;
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomTo(v.zoom * VIEWER_STEP);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      zoomTo(v.zoom / VIEWER_STEP);
    } else if (e.key === "0") {
      e.preventDefault();
      zoomTo(1);
    } else if (v.zoom > 1 && e.key.startsWith("Arrow") && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      const d = 60;
      const { stageSize, pic } = sizes();
      const dx = e.key === "ArrowLeft" ? d : e.key === "ArrowRight" ? -d : 0;
      const dy = e.key === "ArrowUp" ? d : e.key === "ArrowDown" ? -d : 0;
      set({ zoom: v.zoom, pan: clampPan(stageSize, pic, v.zoom, { x: v.pan.x + dx, y: v.pan.y + dy }) });
    }
  }

  return (
    <Dialog label={label} onClose={onClose} className="ui-viewer" dismissOnBackdrop>
      <div
        ref={stage}
        className={`ui-viewer-stage${view.zoom > 1 ? " zoomed" : ""}${dragging ? " dragging" : ""}`}
        data-testid="viewer-stage"
        onKeyDown={key}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        // A click on the empty backdrop closes; one that ended a drag, or lands on the picture, does not.
        // (Pointer capture makes the stage the click's target even over the picture, so the point decides.)
        onClick={(e) => {
          if (moved.current) return;
          const r = picture.current?.getBoundingClientRect();
          const onPicture = !!r && r.width > 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          if (e.target === e.currentTarget && !onPicture) onClose();
        }}
        onDoubleClick={(e) => {
          const v = viewRef.current;
          if (v.zoom > 1) zoomTo(1);
          else zoomTo(2.5, fromCentre(e.clientX, e.clientY));
        }}
      >
        {current ? (
          /* eslint-disable-next-line @next/next/no-img-element -- the member's own uploaded photo */
          <img
            key={index}
            ref={picture}
            className="ui-viewer-img"
            src={current}
            alt={multi ? `${label}, photo ${index + 1} of ${list.length}` : label}
            draggable={false}
            style={{ transform: `translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.zoom})` }}
          />
        ) : (
          failed ? (
            <p className="ui-viewer-failed" role="status" data-testid="viewer-failed">
              This photo couldn&apos;t load.
            </p>
          ) : (
            <div className="ui-viewer-wait" role="img" aria-busy="true" aria-label="Photo loading" data-testid="viewer-wait" />
          )
        )}
      </div>
      {multi && (
        <>
          <span className="ui-viewer-count" aria-live="polite">
            {index + 1} / {list.length}
          </span>
          <button type="button" className="icon-btn ui-viewer-btn ui-viewer-nav prev" aria-label="Previous photo" aria-disabled={index <= 0 || undefined} onClick={() => goTo(index - 1)}>
            <span aria-hidden="true">
              <NavIcon name="chevronLeft" size={24} />
            </span>
          </button>
          <button type="button" className="icon-btn ui-viewer-btn ui-viewer-nav next" aria-label="Next photo" aria-disabled={index >= list.length - 1 || undefined} onClick={() => goTo(index + 1)}>
            <span aria-hidden="true">
              <NavIcon name="chevronRight" size={24} />
            </span>
          </button>
        </>
      )}
      <div className="ui-viewer-bar">
        <button type="button" className="icon-btn ui-viewer-btn" aria-label="Zoom out" disabled={view.zoom <= 1} onClick={() => zoomTo(view.zoom / VIEWER_STEP)}>
          <span aria-hidden="true">
            <NavIcon name="minus" size={20} />
          </span>
        </button>
        <span className="ui-viewer-level" aria-live="polite">
          {Math.round(view.zoom * 100)}%
        </span>
        <button type="button" className="icon-btn ui-viewer-btn" aria-label="Zoom in" disabled={view.zoom >= VIEWER_MAX_ZOOM} onClick={() => zoomTo(view.zoom * VIEWER_STEP)}>
          <span aria-hidden="true">
            <NavIcon name="plus" size={20} />
          </span>
        </button>
      </div>
      <button ref={close} type="button" className="icon-btn ui-viewer-btn ui-viewer-close" aria-label="Close" onClick={onClose}>
        <span aria-hidden="true">
          <NavIcon name="close" size={22} />
        </span>
      </button>
    </Dialog>
  );
}
