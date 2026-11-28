"use client";

/**
 * The optional "Ends" date and time of an event or meeting, with Clear.
 *
 * No `min`: iPhone Safari's picker has only Reset, which sets the field to
 * now, and a value below `min` silently blocks the form (Add did nothing).
 * The form checks "ends before it starts" itself and says so in words.
 * Clear sits outside the label (a button in a label takes the label's
 * name), on the label's line, so the fields in a .form-row stay level.
 */
export function EndsAtField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="ends-at-field">
      <label>
        Ends <small className="muted">(optional)</small>
        <input type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      {value && (
        <button type="button" className="text-btn ends-clear" aria-label="Clear end time" onClick={() => onChange("")}>
          Clear
        </button>
      )}
    </div>
  );
}

/** "It can't end before it starts." when [endsAt] is before [startsAt] (both form values), else null. */
export function endBeforeStart(startsAt: string, endsAt: string): string | null {
  if (!startsAt || !endsAt) return null;
  return Date.parse(endsAt) < Date.parse(startsAt) ? "It can't end before it starts." : null;
}
