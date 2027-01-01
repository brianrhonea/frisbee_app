// A workout as it's being typed in the composer: numbers stay strings until it's posted. The exercise in
// the add box is part of the draft, so posting can't leave it behind.
import { type WorkoutActivity, type WorkoutInput, workoutExercisesMax } from "@stall10/shared";

export interface ExerciseLine {
  id: string;
  name: string;
  sets: string;
  reps: string;
  weight: string;
}

export interface ExerciseBox {
  name: string;
  sets: string;
  reps: string;
  weight: string;
  /** The line being changed; null while adding. */
  editing: string | null;
  error: { field: "name" | "sets" | "reps"; text: string } | null;
}

export interface WorkoutDraft {
  activity: WorkoutActivity;
  minutes: string;
  distance: string;
  unit: "km" | "mi";
  effort: string;
  exercises: ExerciseLine[];
  box: ExerciseBox;
}

export const blankBox = (): ExerciseBox => ({ name: "", sets: "", reps: "", weight: "", editing: null, error: null });
export const blankWorkout = (): WorkoutDraft => ({
  activity: "run",
  minutes: "",
  distance: "",
  unit: "km",
  effort: "",
  exercises: [],
  box: blankBox(),
});

let lineId = 0;
const kmPerMile = 1.609344;

/** A whole number from 1 to [max]; undefined when blank, NaN when outside. */
function whole(v: string, max: number) {
  if (!v.trim()) return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : NaN;
}

/** Whether the add box holds anything that posting must not lose. */
export function boxInUse(box: ExerciseBox): boolean {
  return box.editing !== null || [box.name, box.sets, box.reps, box.weight].some((v) => v.trim() !== "");
}

export interface Committed {
  draft: WorkoutDraft;
  ok: boolean;
  /** The name put at the end of the list. */
  added?: string;
  /** The line saved in its place. */
  saved?: string;
}

/** Puts the add box's exercise on the list (or back in its line), or says on the box what's wrong. */
export function commitBox(d: WorkoutDraft): Committed {
  const { box } = d;
  const refuse = (field: "name" | "sets" | "reps", text: string): Committed => ({
    ok: false,
    draft: { ...d, box: { ...box, error: { field, text } } },
  });
  const name = box.name.trim().slice(0, 60);
  if (!name) return refuse("name", "Name the exercise.");
  if (Number.isNaN(whole(box.sets, 100))) return refuse("sets", "Sets go from 1 to 100.");
  if (Number.isNaN(whole(box.reps, 1000))) return refuse("reps", "Reps go from 1 to 1,000.");
  const line = { name, sets: box.sets.trim(), reps: box.reps.trim(), weight: box.weight.trim().slice(0, 20) };
  if (box.editing !== null) {
    return {
      ok: true,
      saved: box.editing,
      draft: { ...d, box: blankBox(), exercises: d.exercises.map((x) => (x.id === box.editing ? { ...line, id: x.id } : x)) },
    };
  }
  if (d.exercises.length >= workoutExercisesMax) return refuse("name", `That's the most you can add (${workoutExercisesMax}).`);
  return { ok: true, added: name, draft: { ...d, box: blankBox(), exercises: [...d.exercises, { ...line, id: `x${++lineId}` }] } };
}

/** "3 × 5 · 185 lb": only the parts that are set. */
export function lineDetail(x: ExerciseLine): string {
  const sets = whole(x.sets, 100);
  const reps = whole(x.reps, 1000);
  const volume = sets && reps ? `${sets} × ${reps}` : sets ? `${sets} ${sets === 1 ? "set" : "sets"}` : reps ? `${reps} ${reps === 1 ? "rep" : "reps"}` : "";
  return [volume, x.weight.trim()].filter(Boolean).join(" · ");
}

/** The workout to send, or what's wrong with it (validWorkout's limits). The add box is committed first. */
export function workoutOf(d: WorkoutDraft): WorkoutInput | string {
  const minutes = Number(d.minutes);
  if (!d.minutes.trim() || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    return "Give the workout's length in whole minutes (up to 24 hours).";
  }
  const exercises: NonNullable<WorkoutInput["exercises"]> = d.exercises.map((x) => {
    const sets = whole(x.sets, 100);
    const reps = whole(x.reps, 1000);
    return {
      name: x.name,
      ...(sets !== undefined && { sets }),
      ...(reps !== undefined && { reps }),
      ...(x.weight && { weight: x.weight }),
    };
  });
  const out: WorkoutInput = { activity: d.activity, durationMinutes: minutes, exercises };
  if (d.distance.trim()) {
    const km = Number(d.distance) * (d.unit === "mi" ? kmPerMile : 1);
    if (!Number.isFinite(km) || km <= 0 || km > 1000) return "Distances go up to 1,000 km.";
    out.distanceKm = Math.round(km * 100) / 100;
  }
  if (d.effort) out.effort = Number(d.effort);
  return out;
}
