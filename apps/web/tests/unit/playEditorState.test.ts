import { type DrawingColor, playLimits, savePlayRequestSchema } from "@stall10/shared";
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
  it("rounds every point to 4 decimals", () => {
    const p = { x: 0.123456789, y: 0.987654321 };
    const body = playBody(
      {
        ...empty,
        elements: [{ id: "e", kind: "offense", position: p, label: "1" }],
        arrows: [{ id: "a", kind: "cut", points: [p, p] }],
        steps: [{ id: "s", note: "", paths: { e: [p] } }],
        drawings: [{ id: "d", color: "ink", points: [p, p] }],
      },
      { name: "R", category: "offense", notes: "" },
    );
    const r = { x: 0.1235, y: 0.9877 };
    expect(body.elements[0]!.position).toEqual(r);
    expect(body.arrows[0]!.points).toEqual([r, r]);
    expect(body.steps[0]!.paths.e).toEqual([r]);
    expect(body.drawings[0]!.points).toEqual([r, r]);
  });
  it("keeps a heavily drawn play under the API's 64 KiB request limit", () => {
    // 15 field-length strokes of 100 unrounded points, plus 7 players moving
    // through 5 steps: over 64 KiB before rounding, about 53 KiB after. (The
    // schema allows far more; the API limit is the real ceiling.)
    const wiggle = (i: number, n: number) => Array.from({ length: n }, (_, k) => ({ x: (Math.sin(i + k) + 1) / 2.0000001, y: k / (n + 0.3333333) }));
    const elements = Array.from({ length: 7 }, (_, i) => ({ id: `o${i}`, kind: "offense" as const, position: { x: i / 7.3333333, y: 0.5 }, label: String(i + 1) }));
    const steps = Array.from({ length: 5 }, (_, s) => ({ id: `s${s}`, note: "", paths: Object.fromEntries(elements.map((e, i) => [e.id, wiggle(i + s, 20)])) }));
    const drawings = Array.from({ length: 15 }, (_, i) => ({ id: `d${i}`, color: "white" as const, points: wiggle(i, 100) }));
    const snap = { ...empty, elements, steps, drawings };
    const meta = { name: "Big", category: "offense" as const, notes: "" };
    const raw = JSON.stringify({ ...meta, kind: "play", ...snap });
    expect(raw.length).toBeGreaterThan(64 * 1024);
    const body = playBody(snap, meta);
    expect(JSON.stringify(body).length).toBeLessThan(64 * 1024);
    expect(savePlayRequestSchema.safeParse(body).success).toBe(true);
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
