// How a thread's messages group, as the app's message list: a new day gets a
// divider; 15 quiet minutes get the time (one-to-one chats); a run is one
// author with under 5 minutes between messages.

export interface Placed {
  /** The first message of its day. */
  newDay: boolean;
  /** 15 minutes or more after the one before, the same day. */
  gap: boolean;
  /** Carries on the run above (no photo or name again). */
  grouped: boolean;
  /** The last of its run. */
  endsRun: boolean;
}

const minute = 60_000;

interface Line {
  authorId?: string;
  createdAt?: string;
}

const time = (l: Line) => (l.createdAt ? Date.parse(l.createdAt) : Number.NaN);
const day = (ms: number) => new Date(ms).toDateString();
/** Unknown times count as the same day and no time apart. */
const sameDay = (a: number, b: number) => Number.isNaN(a) || Number.isNaN(b) || day(a) === day(b);
const apart = (a: number, b: number) => (Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.abs(b - a));

const continues = (a: Line, b: Line) => a.authorId === b.authorId && sameDay(time(a), time(b)) && apart(time(a), time(b)) < 5 * minute;

export function placeInThread(lines: Line[], i: number): Placed {
  const m = lines[i]!;
  const prev = lines[i - 1];
  const next = lines[i + 1];
  const newDay = !prev || !sameDay(time(prev), time(m));
  return {
    newDay,
    gap: !newDay && apart(time(prev!), time(m)) >= 15 * minute,
    grouped: !newDay && continues(prev!, m),
    endsRun: !next || !continues(m, next),
  };
}

const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
/** Whole calendar days from [d] to [now] (a clock change doesn't count). */
const daysAgo = (d: Date, now: Date) => Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86_400_000);

/** "Today, December 31", "Yesterday, December 30", else "Mon, Dec 1, 2026". */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const ago = daysAgo(d, now);
  if (ago === 0 || ago === 1) return `${ago === 0 ? "Today" : "Yesterday"}, ${d.toLocaleDateString(undefined, { month: "long", day: "numeric" })}`;
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

/** A feed message's time beside the name: "Today at 3:45 PM", "Yesterday at 9:02 AM", else "10/14/2026 3:45 PM". */
export function feedStamp(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const ago = daysAgo(d, now);
  if (ago === 0 || ago === 1) return `${ago === 0 ? "Today" : "Yesterday"} at ${clock(d)}`;
  return `${d.toLocaleDateString()} ${clock(d)}`;
}

export const clockTime = (iso: string) => clock(new Date(iso));
