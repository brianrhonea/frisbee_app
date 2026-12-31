"use client";
import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { decodeCover, drawCrop, renderCover } from "@/lib/coverImage";
import {
  COVER_MAX_ZOOM,
  COVER_OUT,
  type CropView,
  cropRect,
  desktopStrip,
  initialView,
  isSmallCrop,
  nudgeView,
  panView,
  smallPhotoWarning,
  zoomView,
} from "@/lib/cropMath";
import { Dialog } from "../Dialog";
import { NavIcon } from "../NavIcons";
import { Button } from "./Button";
import "./ui.css";

/**
 * Crop a cover photo (like LinkedIn's): a fixed 3:1 frame; drag to move the photo, zoom with the slider,
 * the wheel or a pinch (the smallest zoom fills the frame), or with the keyboard (arrow keys move,
 * + and - zoom). A dashed guide shows the centred 5.5:1 strip that wide desktop pages show; phones show
 * the whole frame. Apply hands back a 1500×500 JPEG.
 */
export function CoverCropper({ file, onApply, onCancel }: { file: File; onApply: (cropped: File) => void; onCancel: () => void }) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setViewState] = useState<CropView>({ zoom: 1, center: { x: 0, y: 0 } });
  const viewRef = useRef(view);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sliderId = useId();

  const setView = useCallback((v: CropView) => {
    viewRef.current = v;
    setViewState(v);
  }, []);

  // Decode once; free the bitmap on the way out.
  useEffect(() => {
    let live = true;
    let made: ImageBitmap | null = null;
    decodeCover(file).then(
      (b) => {
        made = b;
        if (!live) return b.close();
        setBitmap(b);
        setView(initialView({ width: b.width, height: b.height }));
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      made?.close();
    };
  }, [file, setView]);

  const size = bitmap ? { width: bitmap.width, height: bitmap.height } : null;
  const rect = size ? cropRect(size, view) : null;

  // Draw the preview: the same area the saved file gets.
  useEffect(() => {
    const el = canvas.current;
    const box = frame.current;
    if (!el || !bitmap || !rect || !box) return;
    const w = Math.max(1, Math.round((box.clientWidth || 600) * Math.min(2, window.devicePixelRatio || 1)));
    drawCrop(el, bitmap, rect, w, Math.round(w / 3));
  });
  // A resize of the frame (the window) redraws it.
  useEffect(() => {
    const box = frame.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setViewState((v) => ({ ...v })));
    ro.observe(box);
    return () => ro.disconnect();
  }, [bitmap]);

  // Wheel zoom needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const box = frame.current;
    if (!box || !bitmap) return;
    const dims = { width: bitmap.width, height: bitmap.height };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const anchor = { x: r.width ? (e.clientX - r.left) / r.width : 0.5, y: r.height ? (e.clientY - r.top) / r.height : 0.5 };
      const v = viewRef.current;
      setView(zoomView(dims, v, v.zoom * Math.exp(-e.deltaY * 0.0015), anchor));
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
  }, [bitmap, setView]);

  // Pointers: one drags, two pinch.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    }
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const last = pointers.current.get(e.pointerId);
    if (!last || !size) return;
    const width = e.currentTarget.clientWidth || 1;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    const v = viewRef.current;
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const r = e.currentTarget.getBoundingClientRect();
      const anchor = { x: r.width ? ((a!.x + b!.x) / 2 - r.left) / r.width : 0.5, y: r.height ? ((a!.y + b!.y) / 2 - r.top) / r.height : 0.5 };
      setView(zoomView(size, v, v.zoom * (dist / pinch.current), anchor));
      pinch.current = dist;
    } else {
      setView(panView(size, v, now.x - last.x, now.y - last.y, width));
    }
  }
  function up(e: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    pinch.current = null;
  }

  function key(e: KeyboardEvent<HTMLDivElement>) {
    if (!size) return;
    const v = viewRef.current;
    const step = e.shiftKey ? 0.25 : 0.06;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      setView(nudgeView(size, v, m[0], m[1]));
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      setView(zoomView(size, v, v.zoom * 1.1));
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      setView(zoomView(size, v, v.zoom / 1.1));
    }
  }

  async function apply() {
    if (!bitmap || !rect) return;
    setBusy(true);
    setError(null);
    try {
      onApply(await renderCover(bitmap, rect));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't prepare the photo. Try another.");
      setBusy(false);
    }
  }

  const strip = desktopStrip();
  const small = rect ? isSmallCrop(rect) : false;
  return (
    <Dialog label="Crop cover photo" onClose={onCancel} className="card cropper">
      <h2 className="card-title">Crop your cover photo</h2>
      {failed ? (
        <p className="form-error" role="alert">
          We couldn&apos;t open that photo. Try a JPEG, PNG or WebP.
        </p>
      ) : !bitmap ? (
        <p className="muted" role="status">
          Opening photo…
        </p>
      ) : (
        <>
          <div
            ref={frame}
            className="cropper-frame"
            role="group"
            tabIndex={0}
            aria-label="Cover crop area. Drag to move the photo. Arrow keys move it, plus and minus zoom."
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={key}
            data-testid="crop-frame"
          >
            <canvas ref={canvas} className="cropper-canvas" aria-hidden="true" />
            <div className="cropper-dim" style={{ top: 0, height: `${strip.top * 100}%` }} aria-hidden="true" />
            <div className="cropper-dim" style={{ bottom: 0, height: `${strip.top * 100}%` }} aria-hidden="true" />
            <div className="cropper-strip" style={{ top: `${strip.top * 100}%`, height: `${strip.height * 100}%` }} aria-hidden="true">
              <span>Desktop shows this strip</span>
            </div>
          </div>
          <p className="muted small cropper-note">Phones show the whole frame. Wide screens show only the strip inside the dashes.</p>
          <div className="cropper-zoom">
            <label htmlFor={sliderId}>Zoom</label>
            <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => size && setView(zoomView(size, view, view.zoom / 1.2))}>
              <span aria-hidden="true">
                <NavIcon name="minus" size={18} />
              </span>
            </button>
            <input
              id={sliderId}
              type="range"
              min={1}
              max={COVER_MAX_ZOOM}
              step={0.01}
              value={view.zoom}
              onChange={(e) => size && setView(zoomView(size, view, Number(e.target.value)))}
            />
            <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => size && setView(zoomView(size, view, view.zoom * 1.2))}>
              <span aria-hidden="true">
                <NavIcon name="plus" size={18} />
              </span>
            </button>
          </div>
          {small && (
            <p className="cropper-warn" role="status">
              {smallPhotoWarning}
            </p>
          )}
          <p className="muted small">
            Saved at {COVER_OUT.width} × {COVER_OUT.height} pixels.
          </p>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="confirm-actions">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <Button variant="primary" loading={busy} disabled={!bitmap} onClick={() => void apply()}>
          Apply
        </Button>
      </div>
    </Dialog>
  );
}
