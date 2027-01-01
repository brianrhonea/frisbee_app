// The exercises offered while a name is typed (docs/specifications/contracts/workout-form.md). The app
// keeps the same list in the same order.
export const commonExercises = [
  "Back squat", "Front squat", "Goblet squat", "Bulgarian split squat", "Split squat", "Lunge", "Walking lunge",
  "Lateral lunge", "Step-up", "Deadlift", "Romanian deadlift", "Single-leg deadlift", "Trap bar deadlift", "Hip thrust",
  "Glute bridge", "Nordic curl", "Hamstring curl", "Leg press", "Calf raise", "Bench press", "Incline press",
  "Overhead press", "Push-up", "Dip", "Pull-up", "Chin-up", "Row", "Lat pulldown", "Face pull", "Biceps curl",
  "Triceps extension", "Power clean", "Hang clean", "Snatch", "Kettlebell swing", "Box jump", "Box squat",
  "Box step-up", "Broad jump", "Vertical jump", "Lateral bound", "Depth jump", "Pogo jump", "Skater jump",
  "Medicine ball throw", "Plank", "Side plank", "Dead bug", "Hollow hold", "Russian twist", "Copenhagen plank",
  "Pallof press", "Farmer's carry", "Burpee", "Mountain climber", "Jump rope", "Sprint", "Shuttle run", "Cone drill",
  "Ladder drill",
];

export const suggestionsMax = 6;

const key = (name: string) => name.trim().toLowerCase();

/** Where [typed] starts a word of [name], ignoring case, or -1; a space or a hyphen starts a word. */
export function wordMatch(name: string, typed: string): number {
  const n = name.toLowerCase();
  const query = typed.toLowerCase();
  for (let i = 0; i < n.length; i++) {
    if ((i === 0 || /[\s-]/.test(n[i - 1]!)) && n.startsWith(query, i)) return i;
  }
  return -1;
}

/** Up to 6 names for what's typed: the member's own recent ones first, then the common ones; never one in [taken]. */
export function suggestExercises(typed: string, recent: string[], taken: string[]): string[] {
  const query = key(typed);
  if (!/\p{L}/u.test(query)) return [];
  const seen = new Set(taken.map(key));
  const out: string[] = [];
  for (const name of [...recent, ...commonExercises]) {
    if (out.length === suggestionsMax) break;
    if (seen.has(key(name)) || wordMatch(name, query) < 0) continue;
    seen.add(key(name));
    out.push(name);
  }
  return out;
}

/** The exercise names on the member's posts, newest first, once each. The documents are read as untrusted. */
export function recentExerciseNames(posts: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const post of posts) {
    const list = (post as { workout?: { exercises?: unknown } } | undefined)?.workout?.exercises;
    if (!Array.isArray(list)) continue;
    for (const x of list) {
      const name: unknown = (x as { name?: unknown } | null)?.name;
      if (typeof name !== "string") continue;
      const clean = name.trim().slice(0, 60);
      if (!clean || seen.has(key(clean))) continue;
      seen.add(key(clean));
      out.push(clean);
    }
  }
  return out;
}
