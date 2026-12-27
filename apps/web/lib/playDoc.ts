// Reads a stored play defensively. Plays come from Firestore, where a bad
// write (an older client, a direct edit) can leave a drawing without points
// or a step that isn't an object. One such entry must not stop the playbook
// list or the editor from showing the rest. Entries are REPAIRED first (points
// clamped and thinned, long text cut, unknown keys stripped) so that a later
// save doesn't quietly delete them; only what can't be repaired is skipped.
import {
  drawingColors,
  type FieldPoint,
  type PlayArrow,
  type PlayCategory,
  type PlayDoc,
  type PlayDrawing,
  type PlayElement,
  playArrowKinds,
  playCategories,
  type PlayStep,
  playElementKinds,
  playLimits,
} from "@stall10/shared";
import { decimate } from "@/components/team/playbook/play_editor_state";

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** The usable points of [raw] (finite x and y), clamped to the field, at most [max] (ends kept). */
function points(raw: unknown, max: number): FieldPoint[] {
  if (!Array.isArray(raw)) return [];
  const pts: FieldPoint[] = [];
  for (const p of raw) {
    if (record(p) && typeof p.x === "number" && typeof p.y === "number" && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      pts.push({ x: clamp(p.x), y: clamp(p.y) });
    }
  }
  return decimate(pts, max);
}

/** Repairs each entry with [fix] (null = can't be), each id once, keeping the first [max]. A value that isn't a list is no entries. */
function entries<T extends { id: string }>(raw: unknown, fix: (r: Record<string, unknown>) => T | null, max: number): T[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of raw) {
    if (out.length >= max) break;
    if (!record(item) || !validId(item.id) || seen.has(item.id)) continue;
    const fixed = fix(item);
    if (!fixed) continue;
    seen.add(fixed.id);
    out.push(fixed);
  }
  return out;
}

const element = (r: Record<string, unknown>): PlayElement | null => {
  if (!oneOf(playElementKinds, r.kind) || !record(r.position)) return null;
  const [position] = points([r.position], 1);
  if (!position) return null;
  return { id: r.id as string, kind: r.kind, position, label: typeof r.label === "string" ? r.label.slice(0, playLimits.label) : "" };
};
const arrow = (r: Record<string, unknown>): PlayArrow | null => {
  const pts = points(r.points, playLimits.arrowPoints);
  return oneOf(playArrowKinds, r.kind) && pts.length >= 2 ? { id: r.id as string, kind: r.kind, points: pts } : null;
};
const drawing = (r: Record<string, unknown>): PlayDrawing | null => {
  const pts = points(r.points, playLimits.drawingPoints);
  return oneOf(drawingColors, r.color) && pts.length >= 2 ? { id: r.id as string, color: r.color, points: pts } : null;
};

/** A step with its paths repaired (a path for a piece that isn't on the field has nothing to move, so it goes). */
const stepFor = (pieces: Set<string>) => (r: Record<string, unknown>): PlayStep => {
  const paths: Record<string, FieldPoint[]> = {};
  if (record(r.paths)) {
    for (const [k, v] of Object.entries(r.paths)) {
      if (validId(k) && pieces.has(k) && Array.isArray(v)) paths[k] = points(v, playLimits.pathPoints);
    }
  }
  return { id: r.id as string, note: typeof r.note === "string" ? r.note.slice(0, playLimits.stepNote) : "", paths };
};

/** A play document made safe to draw, or null when it isn't an object at all. */
export function cleanPlay<T extends { id: string }>(raw: unknown): (PlayDoc & T) | null {
  if (!record(raw) || typeof raw.id !== "string") return null;
  const elements = entries(raw.elements, element, playLimits.elements);
  const pieces = new Set(elements.map((e) => e.id));
  const category = oneOf(playCategories, raw.category) ? (raw.category as PlayCategory) : undefined;
  return {
    ...raw,
    name: typeof raw.name === "string" ? raw.name.slice(0, playLimits.name) : undefined,
    notes: typeof raw.notes === "string" ? raw.notes.slice(0, playLimits.notes) : undefined,
    category,
    elements,
    arrows: entries(raw.arrows, arrow, playLimits.arrows),
    drawings: entries(raw.drawings, drawing, playLimits.drawings),
    steps: entries(raw.steps, stepFor(pieces), playLimits.steps),
  } as unknown as PlayDoc & T;
}

/** The playable plays among [rows]; one that can't be read is left out. */
export function cleanPlays<T extends { id: string }>(rows: unknown[] | undefined): Array<PlayDoc & T> | undefined {
  if (!rows) return rows;
  return rows.flatMap((r) => {
    const p = cleanPlay<T>(r);
    return p ? [p] : [];
  });
}
