// Reads a stored play defensively. Plays come from Firestore, where a bad
// write (an older client, a direct edit) can leave a drawing without points
// or a step that isn't an object. One such entry must not stop the playbook
// list or the editor from showing the rest, so every entry is checked with
// the API's own schemas and the bad ones are skipped.
import {
  type FieldPoint,
  fieldPointSchema,
  type PlayArrow,
  type PlayCategory,
  type PlayDoc,
  type PlayDrawing,
  type PlayElement,
  type PlayStep,
  playArrowSchema,
  playCategories,
  playDrawingSchema,
  playElementSchema,
  playLimits,
  playStepSchema,
} from "@stall10/shared";

/** Just what the checks need of a zod schema. */
interface Schema<T> {
  safeParse(v: unknown): { success: true; data: T } | { success: false };
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The entries of [raw] that pass [schema], each id once. A value that isn't a list is no entries. */
function entries<T extends { id: string }>(raw: unknown, schema: Schema<T>): T[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of raw) {
    const r = schema.safeParse(item);
    if (!r.success || seen.has(r.data.id)) continue;
    seen.add(r.data.id);
    out.push(r.data);
  }
  return out;
}

const validId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
/** A waypoint list that fits; anything else is no path. */
function path(v: unknown): FieldPoint[] | null {
  if (!Array.isArray(v) || v.length > playLimits.pathPoints) return null;
  const pts: FieldPoint[] = [];
  for (const p of v) {
    const r = fieldPointSchema.safeParse(p);
    if (!r.success) return null;
    pts.push(r.data);
  }
  return pts;
}

/** A step with its bad paths dropped; a step that isn't one at all is skipped. */
function steps(raw: unknown, pieces: Set<string>): PlayStep[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PlayStep[] = [];
  for (const item of raw) {
    if (!record(item)) continue;
    const whole = playStepSchema.safeParse(item);
    let step: PlayStep;
    if (whole.success) step = whole.data;
    else {
      if (!validId(item.id)) continue;
      const paths: Record<string, FieldPoint[]> = {};
      if (record(item.paths)) {
        for (const [k, v] of Object.entries(item.paths)) {
          const p = validId(k) ? path(v) : null;
          if (p) paths[k] = p;
        }
      }
      step = { id: item.id, note: typeof item.note === "string" ? item.note.slice(0, playLimits.stepNote) : "", paths };
    }
    if (seen.has(step.id)) continue;
    seen.add(step.id);
    // A path for a piece that isn't on the field has nothing to move.
    step = { ...step, paths: Object.fromEntries(Object.entries(step.paths).filter(([k]) => pieces.has(k))) };
    out.push(step);
  }
  return out;
}

/** A play document made safe to draw, or null when it isn't an object at all. */
export function cleanPlay<T extends { id: string }>(raw: unknown): (PlayDoc & T) | null {
  if (!record(raw) || typeof raw.id !== "string") return null;
  const elements: PlayElement[] = entries(raw.elements, playElementSchema);
  const arrows: PlayArrow[] = entries(raw.arrows, playArrowSchema);
  const drawings: PlayDrawing[] = entries(raw.drawings, playDrawingSchema);
  const pieces = new Set(elements.map((e) => e.id));
  const category = playCategories.includes(raw.category as PlayCategory) ? (raw.category as PlayCategory) : undefined;
  return {
    ...raw,
    name: typeof raw.name === "string" ? raw.name : undefined,
    notes: typeof raw.notes === "string" ? raw.notes : undefined,
    category,
    elements,
    arrows,
    drawings,
    steps: steps(raw.steps, pieces),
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
