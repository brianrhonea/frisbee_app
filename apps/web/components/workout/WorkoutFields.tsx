"use client";
// The workout's details in the composer: type, length, distance, effort and the exercises. The add box sits
// above the list, so it never moves as the list grows (docs/specifications/contracts/workout-form.md).
import { type WorkoutActivity, workoutActivities, workoutActivityLabels, workoutExercisesMax } from "@stall10/shared";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { suggestExercises, wordMatch } from "@/lib/exercises";
import { blankBox, boxInUse, commitBox, type ExerciseBox, type ExerciseLine, lineDetail, type WorkoutDraft } from "@/lib/workoutDraft";

const digits = (v: string, n: number) => v.replace(/\D/g, "").slice(0, n);

/** A suggestion's name, the typed part in bold (as the app). One span, so the option's flex keeps the spaces. */
function Suggestion({ name, typed }: { name: string; typed: string }) {
  const from = wordMatch(name, typed);
  if (from < 0) return <span>{name}</span>;
  const to = from + typed.length;
  return (
    <span>
      {name.slice(0, from)}
      <b>{name.slice(from, to)}</b>
      {name.slice(to)}
    </span>
  );
}

export function WorkoutFields({
  draft,
  recent,
  onChange,
  onRemove,
}: {
  draft: WorkoutDraft;
  /** The member's own recent exercise names, newest first. */
  recent: string[];
  onChange: (d: WorkoutDraft) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const listId = `${id}-suggestions`;
  const errorId = `${id}-error`;
  const { box, exercises } = draft;
  const root = useRef<HTMLFieldSetElement>(null);
  // Where focus goes once the next render is on the page (a data-focus value).
  const focusNext = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // "Back squat added" / "removed"; the count makes the same words announce again.
  const [said, setSaid] = useState({ text: "", n: 0 });

  const set = (patch: Partial<WorkoutDraft>) => onChange({ ...draft, ...patch });
  const type = (patch: Partial<ExerciseBox>) => set({ box: { ...box, ...patch, error: null } });
  const say = (text: string) => setSaid((s) => ({ text, n: s.n + 1 }));
  const focus = (where: string) => root.current?.querySelector<HTMLElement>(`[data-focus="${where}"]`)?.focus();

  useEffect(() => {
    if (!focusNext.current) return;
    focus(focusNext.current);
    focusNext.current = null;
  });
  // A refused add (here or from Post) puts the cursor in the box that needs it.
  useEffect(() => {
    if (box.error) focus(box.error.field);
  }, [box.error]);

  const full = exercises.length >= workoutExercisesMax && box.editing === null;
  const options = open ? suggestExercises(box.name, recent, exercises.filter((x) => x.id !== box.editing).map((x) => x.name)) : [];
  const shown = options.length > 0;
  const searching = open && /\p{L}/u.test(box.name);
  const count = !searching ? "" : options.length === 0 ? "No suggestions" : options.length === 1 ? "1 suggestion" : `${options.length} suggestions`;

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function commit() {
    const done = commitBox(draft);
    close();
    onChange(done.draft);
    if (!done.ok) return;
    if (done.added) {
      say(`${done.added} added`);
      focusNext.current = done.draft.exercises.length >= workoutExercisesMax ? "limit" : "name";
    } else {
      focusNext.current = `line:${done.saved}`;
    }
  }

  /** Loads a line into the box; what was typed there is kept first. */
  function change(line: ExerciseLine) {
    close();
    if (box.editing === line.id) return focus("name");
    let next = draft;
    if (boxInUse(box)) {
      const done = commitBox(draft);
      if (!done.ok) return onChange(done.draft);
      next = done.draft;
      if (done.added) say(`${done.added} added`);
    }
    // The line as it is after that save.
    const { name, sets, reps, weight } = next.exercises.find((x) => x.id === line.id) ?? line;
    focusNext.current = "name";
    onChange({ ...next, box: { name, sets, reps, weight, editing: line.id, error: null } });
  }

  function cancel() {
    close();
    focusNext.current = `line:${box.editing}`;
    set({ box: blankBox() });
  }

  function remove(line: ExerciseLine) {
    const at = exercises.findIndex((x) => x.id === line.id);
    const rest = exercises.filter((x) => x.id !== line.id);
    const neighbour = rest[at] ?? rest[at - 1];
    focusNext.current = neighbour ? `line:${neighbour.id}` : "name";
    say(`${line.name} removed`);
    set({ exercises: rest, ...(box.editing === line.id && { box: blankBox() }) });
  }

  function pick(name: string) {
    close();
    type({ name });
    focusNext.current = "sets";
  }

  /** Enter moves along the box and never submits the post. */
  function onEnter(e: KeyboardEvent, then: () => void) {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    then();
  }

  function onNameKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      if (!shown) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i < 0 ? (step > 0 ? 0 : options.length - 1) : (i + step + options.length) % options.length));
    } else if (e.key === "Escape" && shown) {
      e.preventDefault();
      close();
    } else {
      onEnter(e, () => {
        const option = options[active];
        if (option) return pick(option);
        close();
        focus("sets");
      });
    }
  }

  const invalid = (field: "name" | "sets" | "reps") =>
    box.error?.field === field ? { "aria-invalid": true, "aria-describedby": errorId } : {};

  return (
    <fieldset className="workout-fields" ref={root}>
      <legend>Workout</legend>
      <div className="workout-row">
        <label>
          Type of workout
          <select value={draft.activity} onChange={(e) => set({ activity: e.target.value as WorkoutActivity })}>
            {workoutActivities.map((a) => (
              <option key={a} value={a}>
                {workoutActivityLabels[a]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Minutes
          <input inputMode="numeric" value={draft.minutes} placeholder="e.g. 45" onChange={(e) => set({ minutes: digits(e.target.value, 4) })} />
        </label>
        <label>
          Distance (optional)
          <span className="workout-distance">
            <input
              inputMode="decimal"
              value={draft.distance}
              placeholder="e.g. 3.1"
              onChange={(e) => set({ distance: e.target.value.replace(/[^\d.]/g, "").slice(0, 7) })}
            />
            <select aria-label="Unit" value={draft.unit} onChange={(e) => set({ unit: e.target.value as "km" | "mi" })}>
              <option value="km">km</option>
              <option value="mi">mi</option>
            </select>
          </span>
        </label>
        <label>
          Effort
          <select value={draft.effort} onChange={(e) => set({ effort: e.target.value })}>
            <option value="">Not set</option>
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i + 1} value={String(i + 1)}>
                {i + 1}/10
              </option>
            ))}
          </select>
        </label>
      </div>

      {full ? (
        <p className="exercise-limit" tabIndex={-1} data-focus="limit">
          That&apos;s the most you can add ({workoutExercisesMax}).
        </p>
      ) : (
        <div className="exercise-box" role="group" aria-label={box.editing === null ? "Add an exercise" : "Change the exercise"}>
          <div
            className="exercise-name"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) close();
            }}
          >
            <label htmlFor={`${id}-name`}>{exercises.length ? "Next exercise" : "First exercise"}</label>
            <input
              id={`${id}-name`}
              data-focus="name"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={shown}
              aria-controls={listId}
              aria-activedescendant={shown && active >= 0 && active < options.length ? `${listId}-${active}` : undefined}
              autoComplete="off"
              enterKeyHint="next"
              maxLength={60}
              value={box.name}
              {...invalid("name")}
              onChange={(e) => {
                type({ name: e.target.value });
                setOpen(true);
                setActive(-1);
              }}
              onKeyDown={onNameKey}
            />
            <ul className="exercise-options" id={listId} role="listbox" aria-label="Suggested exercises" hidden={!shown}>
              {options.map((name, i) => (
                <li
                  key={name}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  // The bold part must not split the name when it is read out.
                  aria-label={name}
                  // Keep the focus in the box while the option is clicked.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(name)}
                >
                  <Suggestion name={name} typed={box.name.trimStart()} />
                </li>
              ))}
            </ul>
          </div>
          <label className="exercise-number">
            Sets
            <input
              data-focus="sets"
              inputMode="numeric"
              enterKeyHint="next"
              placeholder="e.g. 3"
              value={box.sets}
              {...invalid("sets")}
              onChange={(e) => type({ sets: digits(e.target.value, 3) })}
              onKeyDown={(e) => onEnter(e, () => focus("reps"))}
            />
          </label>
          <label className="exercise-number">
            Reps
            <input
              data-focus="reps"
              inputMode="numeric"
              enterKeyHint="next"
              placeholder="e.g. 10"
              value={box.reps}
              {...invalid("reps")}
              onChange={(e) => type({ reps: digits(e.target.value, 4) })}
              onKeyDown={(e) => onEnter(e, () => focus("weight"))}
            />
          </label>
          <label className="exercise-weight">
            Weight
            <input
              data-focus="weight"
              enterKeyHint="done"
              placeholder="e.g. 135 lb"
              maxLength={20}
              value={box.weight}
              onChange={(e) => type({ weight: e.target.value })}
              onKeyDown={(e) => onEnter(e, commit)}
            />
          </label>
          <span className="exercise-buttons">
            <Button variant="primary" size="small" onClick={commit}>
              {box.editing === null ? "Add" : "Save"}
            </Button>
            {box.editing !== null && (
              <Button size="small" onClick={cancel}>
                Cancel
              </Button>
            )}
          </span>
          {box.error && (
            <p className="exercise-error" id={errorId} role="alert">
              {box.error.text}
            </p>
          )}
        </div>
      )}

      {exercises.length > 0 && (
        <ul className="exercise-lines" aria-label="Exercises">
          {exercises.map((x) => (
            <li key={x.id} className={x.id === box.editing ? "editing" : undefined}>
              <button type="button" className="exercise-open" data-focus={`line:${x.id}`} aria-current={x.id === box.editing || undefined} onClick={() => change(x)}>
                <b>{x.name}</b> <span>{lineDetail(x)}</span>
              </button>
              <button type="button" className="exercise-remove" aria-label={`Remove ${x.name}`} onClick={() => remove(x)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="sr-only" role="status">
        {count}
      </p>
      <p className="sr-only" role="status">
        <span key={said.n}>{said.text}</span>
      </p>
      <div className="workout-actions">
        <Button size="small" onClick={onRemove}>
          Remove workout
        </Button>
      </div>
    </fieldset>
  );
}
