// The play editor's pure rules, as plain TypeScript (no React): pen-stroke
// logic (thinning, the tiny-scribble filter, the cap), the editor's
// snapshot and save body, and the geometry the field uses to hit-test and
// smooth strokes. Mirrors the app's play editor view model.
import {
  type DrawingColor,
  type FieldPoint,
  fieldYards,
  type PlayArrow,
  type PlayCategory,
  type PlayDrawing,
  type PlayElement,
  type PlayElementKind,
  type PlayStep,
  playLimits,
} from "@stall10/shared";

/** What an edit changes (and undo restores): pieces, arrows, steps and pen strokes. */
export interface Snapshot {
  elements: PlayElement[];
  arrows: PlayArrow[];
  steps: PlayStep[];
  /** Pen strokes, stored once for the whole play: they stay visible while pieces animate. */
  drawings: PlayDrawing[];
}

export const maxHistory = 100;
export const penColors: Array<[DrawingColor, string]> = [
  ["white", "White pen"],
  ["ink", "Navy pen"],
  ["turf", "Turf pen"],
  ["amber", "Amber pen"],
];

export const isBlank = (s: Snapshot) => s.elements.length === 0 && s.arrows.length === 0 && s.steps.length === 0 && s.drawings.length === 0;
export const strokesFull = (s: Pick<Snapshot, "drawings">) => s.drawings.length >= playLimits.drawings;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const clampPoint = (p: FieldPoint): FieldPoint => ({ x: clamp(p.x), y: clamp(p.y) });

/** The lowest number not yet taken by a player of [kind] (_nextLabel). */
export function nextLabel(elements: PlayElement[], kind: PlayElementKind): string {
  if (kind !== "offense" && kind !== "defense") return "";
  const used = new Set(elements.filter((e) => e.kind === kind).map((e) => Number.parseInt(e.label, 10)));
  let n = 1;
  while (used.has(n)) n++;
  return String(n);
}

/** Halves a stroke (keeping its last point) until it fits [playLimits.drawingPoints]. */
export function thin(points: FieldPoint[]): FieldPoint[] {
  let pts = points;
  while (pts.length > playLimits.drawingPoints) pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
  return pts;
}

/**
 * [drawings] with a new stroke added. Returns the same array when the stroke
 * is ignored: a dot or tiny scribble, or the board already holds
 * [playLimits.drawings] strokes. Long strokes are thinned.
 */
export function withStroke(drawings: PlayDrawing[], id: string, color: DrawingColor, points: FieldPoint[]): PlayDrawing[] {
  if (points.length < 2 || drawings.length >= playLimits.drawings) return drawings;
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i]!.x - points[i - 1]!.x;
    const dy = points[i]!.y - points[i - 1]!.y;
    len += dx * dx + dy * dy;
  }
  if (len < 0.00005) return drawings;
  return [...drawings, { id, color, points: thin(points.map(clampPoint)) }];
}

/**
 * [points] cut down to at most [max], keeping the first and last and
 * spreading the rest evenly (a cut or throw drawn past the rule's limit).
 */
export function decimate(points: FieldPoint[], max: number): FieldPoint[] {
  if (points.length <= max) return points;
  if (max < 2) return points.slice(0, max);
  const out: FieldPoint[] = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round((i * (points.length - 1)) / (max - 1))]!);
  return out;
}

export const arrowsFull = (s: Pick<Snapshot, "arrows">) => s.arrows.length >= playLimits.arrows;

/**
 * The body for POST/PUT /v1/teams/:id/plays. It always says kind "play": the
 * API keeps a stored "whiteboard" when the kind is left out, and a
 * whiteboard may not have steps. Strokes are always sent, so erased ones
 * don't come back.
 */
export function playBody(s: Snapshot, meta: { name: string; category: PlayCategory; notes: string }) {
  return {
    // The rules' caps, in case a value got past an input's own limit.
    name: meta.name.trim().slice(0, playLimits.name),
    category: meta.category,
    notes: meta.notes.slice(0, playLimits.notes),
    kind: "play" as const,
    elements: s.elements.map((e) => ({ ...e, position: roundPoint(e.position) })),
    arrows: s.arrows.map((a) => ({ ...a, points: a.points.map(roundPoint) })),
    steps: s.steps.map((st) => ({ ...st, paths: Object.fromEntries(Object.entries(st.paths).map(([id, path]) => [id, path.map(roundPoint)])) })),
    drawings: s.drawings.map((d) => ({ ...d, points: d.points.map(roundPoint) })),
  };
}

/**
 * A point to 4 decimals (about a centimetre on the field). The API takes at
 * most 64 KiB a request, and unrounded screen coordinates are ~45 bytes a
 * point, so a well-drawn play would not fit.
 */
export function roundPoint(p: FieldPoint): FieldPoint {
  return { x: Math.round(p.x * 1e4) / 1e4, y: Math.round(p.y * 1e4) / 1e4 };
}

// ---- Geometry ----------------------------------------------------------
// Distances are in yards (x across the 40-yard width, y along the 110), so
// a tolerance means the same both ways.

const yards = (p: FieldPoint) => ({ x: p.x * fieldYards.width, y: p.y * fieldYards.length });

function distanceToSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / len2);
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}

/** Id of the pen stroke within [tolerance] yards of [at], the top one first (hitDrawing). */
export function hitDrawing(drawings: PlayDrawing[], at: FieldPoint, tolerance: number): string | null {
  const o = yards(at);
  for (let k = drawings.length - 1; k >= 0; k--) {
    const d = drawings[k]!;
    const pts = d.points.map(yards);
    if (pts.length === 1 && Math.hypot(pts[0]!.x - o.x, pts[0]!.y - o.y) <= tolerance) return d.id;
    for (let i = 0; i < pts.length - 1; i++) {
      if (distanceToSegment(o, pts[i]!, pts[i + 1]!) <= tolerance) return d.id;
    }
  }
  return null;
}

/**
 * An SVG path through [pts] (already in the field's SVG units), smoothed
 * with quadratic curves through the midpoints as the app paints strokes.
 */
export function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length < 2) return "";
  const f = (n: number) => n.toFixed(2);
  let d = `M${f(pts[0]!.x)},${f(pts[0]!.y)}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!;
    if (i < pts.length - 1) {
      const n = pts[i + 1]!;
      d += ` Q${f(p.x)},${f(p.y)} ${f((p.x + n.x) / 2)},${f((p.y + n.y) / 2)}`;
    } else d += ` L${f(p.x)},${f(p.y)}`;
  }
  return d;
}
