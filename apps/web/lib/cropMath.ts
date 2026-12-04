// The pure maths of the cover cropper and the photo viewer (no DOM, so it is unit-tested directly).
//
// Cover crop: the frame is 3:1. Zoom 1 shows the largest 3:1 area of the photo (it "fills" the frame);
// zooming in shows a smaller area. The view is described by the photo-pixel centre of the area, so
// the maths does not depend on how big the frame is on screen.

/** The cover is saved as exactly this many pixels (3:1). */
export const COVER_OUT = { width: 1500, height: 500 } as const;
/** JPEG quality of the saved cover. */
export const COVER_QUALITY = 0.85;
/** The frame's width over its height. */
export const COVER_RATIO = 3;
/** Desktop pages show a wider, shorter strip of the cover (width over height). */
export const DESKTOP_STRIP_RATIO = 5.5;
/** The most the cropper zooms in. */
export const COVER_MAX_ZOOM = 5;
/** A photo with a longer side than this is decoded smaller (memory), still far above the 1500 px output. */
export const MAX_DECODE_SIDE = 4096;

export interface Size {
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface CropView {
  /** 1 = the photo fills the frame; larger zooms in. */
  zoom: number;
  /** The centre of the visible area, in photo pixels. */
  center: Point;
}

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** The visible area's size in photo pixels at [zoom]. */
export function viewSize(img: Size, zoom: number): Size {
  const width0 = Math.min(img.width, COVER_RATIO * img.height);
  const z = clamp(zoom, 1, COVER_MAX_ZOOM);
  return { width: width0 / z, height: width0 / COVER_RATIO / z };
}

/** Keeps the visible area inside the photo. */
export function clampCenter(img: Size, zoom: number, center: Point): Point {
  const v = viewSize(img, zoom);
  return { x: clamp(center.x, v.width / 2, img.width - v.width / 2), y: clamp(center.y, v.height / 2, img.height - v.height / 2) };
}

/** The start: zoom 1, centred. */
export function initialView(img: Size): CropView {
  return { zoom: 1, center: { x: img.width / 2, y: img.height / 2 } };
}

/** The visible area in photo pixels: what is drawn into the 1500×500 output. */
export function cropRect(img: Size, view: CropView): Rect {
  const zoom = clamp(view.zoom, 1, COVER_MAX_ZOOM);
  const v = viewSize(img, zoom);
  const c = clampCenter(img, zoom, view.center);
  return { x: c.x - v.width / 2, y: c.y - v.height / 2, width: v.width, height: v.height };
}

/** Dragging the photo by [dx], [dy] screen pixels on a frame [frameWidth] px wide moves the area the other way. */
export function panView(img: Size, view: CropView, dx: number, dy: number, frameWidth: number): CropView {
  const v = viewSize(img, view.zoom);
  const perPx = v.width / frameWidth;
  return { zoom: view.zoom, center: clampCenter(img, view.zoom, { x: view.center.x - dx * perPx, y: view.center.y - dy * perPx }) };
}

/**
 * Sets the zoom, keeping the photo point under [anchor] (0..1 across the frame, 0.5 = its middle) where it is.
 */
export function zoomView(img: Size, view: CropView, zoom: number, anchor: Point = { x: 0.5, y: 0.5 }): CropView {
  const next = clamp(zoom, 1, COVER_MAX_ZOOM);
  const before = viewSize(img, view.zoom);
  const after = viewSize(img, next);
  // The photo point under the anchor now, kept under it after.
  const px = view.center.x - before.width / 2 + anchor.x * before.width;
  const py = view.center.y - before.height / 2 + anchor.y * before.height;
  return { zoom: next, center: clampCenter(img, next, { x: px - anchor.x * after.width + after.width / 2, y: py - anchor.y * after.height + after.height / 2 }) };
}

/** Moves the view by a share of the visible area (the arrow keys). */
export function nudgeView(img: Size, view: CropView, fx: number, fy: number): CropView {
  const v = viewSize(img, view.zoom);
  return { zoom: view.zoom, center: clampCenter(img, view.zoom, { x: view.center.x + fx * v.width, y: view.center.y + fy * v.height }) };
}

/** Whether the saved cover would be enlarged from fewer pixels than it has (it "may look blurry"). */
export function isSmallCrop(rect: Rect): boolean {
  return rect.width < COVER_OUT.width || rect.height < COVER_OUT.height;
}

export const smallPhotoWarning = "This photo is small and may look blurry";

/** The desktop strip inside the 3:1 frame, as shares of the frame's height from the top and of its height. */
export function desktopStrip(): { top: number; height: number } {
  const height = COVER_RATIO / DESKTOP_STRIP_RATIO;
  return { top: (1 - height) / 2, height };
}

/** The size to decode a [img] photo at: itself, or scaled down so its longer side is [MAX_DECODE_SIDE]. */
export function decodeSize(img: Size): Size {
  const longest = Math.max(img.width, img.height);
  if (longest <= MAX_DECODE_SIDE) return img;
  const k = MAX_DECODE_SIDE / longest;
  return { width: Math.max(1, Math.round(img.width * k)), height: Math.max(1, Math.round(img.height * k)) };
}

// --- The photo viewer: zoom and pan of one picture in a stage ------------------------------------------

export const VIEWER_MAX_ZOOM = 6;
export const VIEWER_STEP = 1.5;

export interface ViewerView {
  zoom: number;
  /** The picture's offset from the centre, in screen pixels. */
  pan: Point;
}

/** Keeps a zoomed picture's edges from leaving the stage: it may move only by what overflows. */
export function clampPan(stage: Size, picture: Size, zoom: number, pan: Point): Point {
  const maxX = Math.max(0, (picture.width * zoom - stage.width) / 2);
  const maxY = Math.max(0, (picture.height * zoom - stage.height) / 2);
  return { x: clamp(pan.x, -maxX, maxX), y: clamp(pan.y, -maxY, maxY) };
}

/** Zooms to [zoom] keeping the picture point under [anchor] (screen pixels from the stage's centre) still. */
export function zoomViewer(stage: Size, picture: Size, view: ViewerView, zoom: number, anchor: Point = { x: 0, y: 0 }): ViewerView {
  const next = clamp(zoom, 1, VIEWER_MAX_ZOOM);
  const k = next / view.zoom;
  return { zoom: next, pan: clampPan(stage, picture, next, { x: anchor.x - (anchor.x - view.pan.x) * k, y: anchor.y - (anchor.y - view.pan.y) * k }) };
}
