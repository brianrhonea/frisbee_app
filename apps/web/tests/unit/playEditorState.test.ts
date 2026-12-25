import { type DrawingColor, playLimits } from "@stall10/shared";
import { describe, expect, it } from "vitest";
import { hitDrawing, isBlank, nextLabel, penColors, playBody, smoothPath, strokesFull, thin, withStroke } from "@/components/team/playbook/play_editor_state";

const pts = (n: number, step = 0.01) => Array.from({ length: n }, (_, i) => ({ x: 0.1 + i * step * 0.1, y: 0.1 + i * step }));
const empty = { elements: [], arrows: [], steps: [], drawings: [] };

describe("pen stroke logic", () => {
  it("adds a stroke with its colour", () => {
    const out = withStroke([], "s1", "turf", pts(5));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "s1", color: "turf" });
  });
  it("ignores a dot and a tiny scribble (returns the same array)", () => {
    const base = [{ id: "a", color: "white" as DrawingColor, points: pts(3) }];
    expect(withStroke(base, "x", "white", [{ x: 0.5, y: 0.5 }])).toBe(base);
    expect(withStroke(base, "x", "white", [{ x: 0.5, y: 0.5 }, { x: 0.5001, y: 0.5001 }])).toBe(base);
  });
  it("thins long strokes to the point limit, keeping the last point", () => {
    const long = pts(playLimits.drawingPoints * 3 + 1);
    const out = thin(long);
    expect(out.length).toBeLessThanOrEqual(playLimits.drawingPoints);
    expect(out[out.length - 1]).toEqual(long[long.length - 1]);
    expect(withStroke([], "s", "ink", long)[0]!.points.length).toBeLessThanOrEqual(playLimits.drawingPoints);
  });
  it("stops at the stroke cap", () => {
    const full = Array.from({ length: playLimits.drawings }, (_, i) => ({ id: `d${i}`, color: "white" as DrawingColor, points: pts(3) }));
    expect(strokesFull({ drawings: full })).toBe(true);
    expect(withStroke(full, "more", "white", pts(5))).toBe(full);
    expect(strokesFull({ drawings: full.slice(1) })).toBe(false);
  });
  it("clamps points into the field", () => {
    const out = withStroke([], "s", "white", [{ x: -1, y: 2 }, { x: 2, y: -1 }]);
    expect(out[0]!.points).toEqual([{ x: 0, y: 1 }, { x: 1, y: 0 }]);
  });
  it("offers the four pen colours", () => {
    expect(penColors.map(([c]) => c)).toEqual(["white", "ink", "turf", "amber"]);
  });
});

describe("board and body", () => {
  it("knows a blank board", () => {
    expect(isBlank(empty)).toBe(true);
    expect(isBlank({ ...empty, drawings: [{ id: "a", color: "white", points: pts(2) }] })).toBe(false);
  });
  it("always saves as a play, with steps and strokes", () => {
    const body = playBody({ ...empty, drawings: [{ id: "a", color: "white", points: pts(2) }], steps: [{ id: "s", note: "", paths: {} }] }, { name: "  Vert stack ", category: "offense", notes: "n" });
    expect(body).toMatchObject({ kind: "play", name: "Vert stack", category: "offense", notes: "n" });
    expect(body.drawings).toHaveLength(1);
    expect(body.steps).toHaveLength(1);
  });
  it("numbers players from the lowest free number", () => {
    const els = [{ id: "1", kind: "offense" as const, position: { x: 0, y: 0 }, label: "1" }, { id: "3", kind: "offense" as const, position: { x: 0, y: 0 }, label: "3" }];
    expect(nextLabel(els, "offense")).toBe("2");
    expect(nextLabel(els, "defense")).toBe("1");
    expect(nextLabel(els, "disc")).toBe("");
  });
});

describe("geometry", () => {
  it("hits the top stroke near a point, none far away", () => {
    const d = [{ id: "a", color: "white" as DrawingColor, points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.5 }] }];
    expect(hitDrawing(d, { x: 0.1, y: 0.3 }, 1)).toBe("a");
    expect(hitDrawing(d, { x: 0.9, y: 0.9 }, 1)).toBeNull();
  });
  it("smooths a path and returns nothing for a dot", () => {
    expect(smoothPath([{ x: 1, y: 1 }])).toBe("");
    expect(smoothPath([{ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 4, y: 0 }])).toMatch(/^M0\.00,0\.00 Q2\.00,2\.00 3\.00,1\.00 L4\.00,0\.00$/);
  });
});
