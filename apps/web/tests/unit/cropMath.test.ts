import { describe, expect, it } from "vitest";
import {
  clampCenter,
  clampPan,
  COVER_MAX_ZOOM,
  COVER_OUT,
  COVER_QUALITY,
  cropRect,
  decodeSize,
  desktopStrip,
  initialView,
  isSmallCrop,
  MAX_DECODE_SIDE,
  nudgeView,
  panView,
  viewSize,
  VIEWER_MAX_ZOOM,
  zoomView,
  zoomViewer,
} from "@/lib/cropMath";

const wide = { width: 4000, height: 1000 };
const tall = { width: 1000, height: 3000 };
const photo = { width: 3000, height: 2000 };

describe("cover output", () => {
  it("is exactly 1500 x 500 (3:1) at JPEG quality 0.85", () => {
    expect(COVER_OUT).toEqual({ width: 1500, height: 500 });
    expect(COVER_OUT.width / COVER_OUT.height).toBe(3);
    expect(COVER_QUALITY).toBe(0.85);
  });
});

describe("crop rectangle", () => {
  it("at zoom 1 is the largest 3:1 area, centred", () => {
    const r = cropRect(photo, initialView(photo));
    expect(r.width / r.height).toBeCloseTo(3);
    expect(r).toEqual({ x: 0, y: 500, width: 3000, height: 1000 });
  });
  it("fills the frame for a photo wider than 3:1 (uses all of the height)", () => {
    const r = cropRect(wide, initialView(wide));
    expect(r.height).toBe(1000);
    expect(r.width).toBe(3000);
    expect(r.x).toBe(500);
  });
  it("fills the frame for a tall photo (uses all of the width)", () => {
    const r = cropRect(tall, initialView(tall));
    expect(r.width).toBe(1000);
    expect(r.height).toBeCloseTo(1000 / 3);
  });
  it("zooming in shows a smaller area, always 3:1, never leaving the photo", () => {
    for (const z of [1, 1.5, 2, 3, COVER_MAX_ZOOM, 99]) {
      const r = cropRect(photo, { zoom: z, center: { x: 0, y: 0 } });
      expect(r.width / r.height).toBeCloseTo(3);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(photo.width + 1e-9);
      expect(r.y + r.height).toBeLessThanOrEqual(photo.height + 1e-9);
    }
  });
  it("zoom can't go below 1 (fill)", () => {
    expect(viewSize(photo, 0.2)).toEqual(viewSize(photo, 1));
  });
  it("keeps the centre inside the photo", () => {
    const c = clampCenter(photo, 2, { x: -50, y: 9999 });
    const v = viewSize(photo, 2);
    expect(c.x).toBe(v.width / 2);
    expect(c.y).toBe(photo.height - v.height / 2);
  });
});

describe("pan, zoom, keys", () => {
  it("dragging right moves the visible area left, in photo pixels per screen pixel", () => {
    const start = { zoom: 2, center: { x: 1500, y: 1000 } };
    const v = viewSize(photo, 2);
    const moved = panView(photo, start, 100, 0, 600);
    expect(moved.center.x).toBeCloseTo(1500 - (100 * v.width) / 600);
    expect(moved.center.y).toBe(1000);
  });
  it("dragging can't pull the photo past the frame's edge", () => {
    const moved = panView(photo, { zoom: 2, center: { x: 1500, y: 1000 } }, 100000, 100000, 600);
    const r = cropRect(photo, moved);
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
  });
  it("zooming keeps the point under the anchor still", () => {
    const view = { zoom: 2, center: { x: 1200, y: 900 } };
    const anchor = { x: 0.25, y: 0.5 };
    const r1 = cropRect(photo, view);
    const pt = { x: r1.x + anchor.x * r1.width, y: r1.y + anchor.y * r1.height };
    const next = zoomView(photo, view, 3, anchor);
    const r2 = cropRect(photo, next);
    expect(r2.x + anchor.x * r2.width).toBeCloseTo(pt.x);
    expect(r2.y + anchor.y * r2.height).toBeCloseTo(pt.y);
  });
  it("zoom is clamped between 1 and the maximum", () => {
    expect(zoomView(photo, initialView(photo), 0.1).zoom).toBe(1);
    expect(zoomView(photo, initialView(photo), 100).zoom).toBe(COVER_MAX_ZOOM);
  });
  it("arrow nudges move by a share of the visible area and stop at the edge", () => {
    const v = { zoom: 2, center: { x: 1500, y: 1000 } };
    const right = nudgeView(photo, v, 0.1, 0);
    expect(right.center.x).toBeCloseTo(1500 + 0.1 * viewSize(photo, 2).width);
    const edge = nudgeView(photo, { zoom: 2, center: { x: 100000, y: 1000 } }, 0.1, 0);
    expect(edge.center.x).toBeLessThanOrEqual(photo.width);
  });
});

describe("small photo warning", () => {
  it("warns when the crop has fewer pixels than the 1500 x 500 output", () => {
    expect(isSmallCrop(cropRect({ width: 900, height: 600 }, initialView({ width: 900, height: 600 })))).toBe(true);
    expect(isSmallCrop(cropRect({ width: 1200, height: 300 }, initialView({ width: 1200, height: 300 })))).toBe(true);
  });
  it("does not warn at or above the output size", () => {
    expect(isSmallCrop(cropRect({ width: 1500, height: 500 }, initialView({ width: 1500, height: 500 })))).toBe(false);
    expect(isSmallCrop(cropRect(photo, initialView(photo)))).toBe(false);
  });
  it("warns once zooming in leaves too few pixels", () => {
    expect(isSmallCrop(cropRect(photo, { zoom: 3, center: { x: 1500, y: 1000 } }))).toBe(true);
  });
});

describe("desktop strip guide", () => {
  it("is a centred 5.5:1 strip of the 3:1 frame", () => {
    const s = desktopStrip();
    expect(3 / s.height).toBeCloseTo(5.5);
    expect(s.top * 2 + s.height).toBeCloseTo(1);
  });
});

describe("huge photos", () => {
  it("are decoded smaller, keeping the proportions", () => {
    const d = decodeSize({ width: 12000, height: 8000 });
    expect(d.width).toBe(MAX_DECODE_SIDE);
    expect(d.height).toBe(Math.round(8000 * (MAX_DECODE_SIDE / 12000)));
  });
  it("normal photos are left alone", () => {
    expect(decodeSize(photo)).toEqual(photo);
  });
});

describe("viewer maths", () => {
  const stage = { width: 800, height: 600 };
  const pic = { width: 600, height: 600 };
  it("clamps panning to what overflows the stage", () => {
    expect(clampPan(stage, pic, 1, { x: 500, y: 500 })).toEqual({ x: 0, y: 0 });
    expect(clampPan(stage, pic, 3, { x: 5000, y: -5000 })).toEqual({ x: (1800 - 800) / 2, y: -(1800 - 600) / 2 });
  });
  it("zooms about the pointer and stays inside 1..max", () => {
    const z = zoomViewer(stage, pic, { zoom: 1, pan: { x: 0, y: 0 } }, 2, { x: 100, y: 0 });
    expect(z.zoom).toBe(2);
    expect(z.pan.x).toBe(-100);
    expect(zoomViewer(stage, pic, { zoom: 1, pan: { x: 0, y: 0 } }, 99).zoom).toBe(VIEWER_MAX_ZOOM);
    expect(zoomViewer(stage, pic, { zoom: 2, pan: { x: 30, y: 0 } }, 0.1)).toEqual({ zoom: 1, pan: { x: 0, y: 0 } });
  });
});
