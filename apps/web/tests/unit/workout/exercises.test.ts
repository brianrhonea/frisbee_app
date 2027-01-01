import { describe, expect, it } from "vitest";
import { commonExercises, recentExerciseNames, suggestExercises } from "@/lib/exercises";
import { blankBox, blankWorkout, boxInUse, commitBox, lineDetail, type WorkoutDraft, workoutOf } from "@/lib/workoutDraft";

const contractList =
  "Back squat, Front squat, Goblet squat, Bulgarian split squat, Split squat, Lunge, Walking lunge, Lateral lunge, Step-up, Deadlift, Romanian deadlift, Single-leg deadlift, Trap bar deadlift, Hip thrust, Glute bridge, Nordic curl, Hamstring curl, Leg press, Calf raise, Bench press, Incline press, Overhead press, Push-up, Dip, Pull-up, Chin-up, Row, Lat pulldown, Face pull, Biceps curl, Triceps extension, Power clean, Hang clean, Snatch, Kettlebell swing, Box jump, Box squat, Box step-up, Broad jump, Vertical jump, Lateral bound, Depth jump, Pogo jump, Skater jump, Medicine ball throw, Plank, Side plank, Dead bug, Hollow hold, Russian twist, Copenhagen plank, Pallof press, Farmer's carry, Burpee, Mountain climber, Jump rope, Sprint, Shuttle run, Cone drill, Ladder drill";

describe("suggestions", () => {
  it("the common list is the contract's, in its order", () => {
    expect(commonExercises.join(", ")).toBe(contractList);
  });

  it("matches the start of any word, ignoring case, up to 6", () => {
    expect(suggestExercises("BOX", [], [])).toEqual(["Box jump", "Box squat", "Box step-up"]);
    expect(suggestExercises("squat", [], [])).toEqual(["Back squat", "Front squat", "Goblet squat", "Bulgarian split squat", "Split squat", "Box squat"]);
    expect(suggestExercises("up", [], [])).toEqual(["Step-up", "Push-up", "Pull-up", "Chin-up", "Box step-up"]);
    expect(suggestExercises("split sq", [], [])).toEqual(["Bulgarian split squat", "Split squat"]);
    expect(suggestExercises("quat", [], [])).toEqual([]);
  });

  it("needs a letter", () => {
    for (const typed of ["", "  ", "3", "-"]) expect(suggestExercises(typed, ["3-2-1 sprints"], [])).toEqual([]);
  });

  it("puts the member's recent ones first, once each, and leaves out what is already in the workout", () => {
    expect(suggestExercises("b", ["Bear crawl", "box JUMP"], ["back squat", " Bench press "])).toEqual([
      "Bear crawl",
      "box JUMP",
      "Bulgarian split squat",
      "Trap bar deadlift",
      "Glute bridge",
      "Biceps curl",
    ]);
  });

  it("reads recent names from untrusted post documents", () => {
    const long = "x".repeat(80);
    expect(
      recentExerciseNames([
        { workout: { exercises: [{ name: " Sled push " }, { name: "" }, { name: 4 }, null, { name: long }] } },
        { body: "no workout" },
        { workout: { exercises: "nope" } },
        null,
        { workout: { exercises: [{ name: "sled PUSH" }, { name: "Row" }] } },
      ]),
    ).toEqual(["Sled push", "x".repeat(60), "Row"]);
  });
});

const draft = (patch: Partial<WorkoutDraft> = {}, box: Partial<WorkoutDraft["box"]> = {}): WorkoutDraft => ({
  ...blankWorkout(),
  minutes: "45",
  ...patch,
  box: { ...blankBox(), ...box },
});
const line = (id: string, name: string) => ({ id, name, sets: "", reps: "", weight: "" });

describe("the add box", () => {
  it("only the name is needed; without one it says so", () => {
    expect(commitBox(draft({}, { name: "  Plank " })).draft.exercises).toMatchObject([{ name: "Plank", sets: "", reps: "", weight: "" }]);
    for (const box of [{}, { sets: "3" }, { reps: "5" }, { weight: "135 lb" }]) {
      const done = commitBox(draft({}, box));
      expect(done.ok).toBe(false);
      expect(done.draft.box).toMatchObject({ ...box, error: { field: "name", text: "Name the exercise." } });
      expect(done.draft.exercises).toEqual([]);
    }
  });

  it("refuses sets and reps outside the limits and accepts the ends", () => {
    for (const sets of ["0", "101"]) expect(commitBox(draft({}, { name: "Row", sets })).draft.box.error).toEqual({ field: "sets", text: "Sets go from 1 to 100." });
    for (const reps of ["0", "1001"]) expect(commitBox(draft({}, { name: "Row", reps })).draft.box.error).toEqual({ field: "reps", text: "Reps go from 1 to 1,000." });
    expect(commitBox(draft({}, { name: "Row", sets: "1", reps: "1000" })).ok).toBe(true);
    expect(commitBox(draft({}, { name: "Row", sets: "100", reps: "1" })).ok).toBe(true);
  });

  it("stops at 20, but a line can still be saved", () => {
    const exercises = Array.from({ length: 20 }, (_, i) => line(`l${i}`, `E${i}`));
    expect(commitBox(draft({ exercises }, { name: "One more" })).ok).toBe(false);
    const saved = commitBox(draft({ exercises }, { name: "Changed", editing: "l3" }));
    expect(saved.draft.exercises).toHaveLength(20);
    expect(saved.draft.exercises[3]).toMatchObject({ id: "l3", name: "Changed" });
  });

  it("knows when it holds something", () => {
    expect(boxInUse(blankBox())).toBe(false);
    expect(boxInUse({ ...blankBox(), weight: "45" })).toBe(true);
    expect(boxInUse({ ...blankBox(), editing: "l1" })).toBe(true);
  });

  it("shows only the parts that are set", () => {
    const of = (sets: string, reps: string, weight: string) => lineDetail({ id: "a", name: "n", sets, reps, weight });
    expect(of("3", "5", "185 lb")).toBe("3 × 5 · 185 lb");
    expect(of("4", "6", "")).toBe("4 × 6");
    expect(of("3", "", "")).toBe("3 sets");
    expect(of("1", "", "")).toBe("1 set");
    expect(of("", "8", "20 kg")).toBe("8 reps · 20 kg");
    expect(of("", "", "bar")).toBe("bar");
    expect(of("", "", "")).toBe("");
  });

  it("sends the saved shape: numbers, and only the parts that are set", () => {
    const d = draft({ exercises: [{ id: "a", name: "Back squat", sets: "3", reps: "5", weight: "185 lb" }, line("b", "Plank")] });
    expect(workoutOf(d)).toEqual({
      activity: "run",
      durationMinutes: 45,
      exercises: [{ name: "Back squat", sets: 3, reps: 5, weight: "185 lb" }, { name: "Plank" }],
    });
    expect(workoutOf(draft({ minutes: "" }))).toBe("Give the workout's length in whole minutes (up to 24 hours).");
  });
});
