import { type CalendarEvent, type MyEvent, scheduleEntryOver } from "@stall10/shared";

/** How many cards Home's Coming up shows, a tournament-day card included (the same on phones and wide screens). */
export const comingUpLimit = 3;

/** One entry in Coming up: a team's event (from /v1/me/home) or one on the person's own or a shared calendar. */
export type ComingUpEntry =
  | { kind: "team"; key: string; id: string; startsAt: string; endsAt?: string; event: MyEvent }
  | { kind: "calendar"; key: string; id: string; startsAt: string; endsAt?: string; event: CalendarEvent };

/**
 * What's coming up across the person's whole schedule, soonest first, as the app's schedule: the team events
 * Home already has plus their calendars' events (hidden calendars left out), each once (a team event wins over
 * a calendar event with the same id), not over yet (an entry without an end counts as under way for two hours,
 * as the team schedule), strictly by start time with the event id as the tie-break. Not cut to a count: the
 * caller shows the first few ([comingUpLimit] less any tournament-day cards) and counts the rest.
 */
export function comingUp(
  teamEvents: readonly MyEvent[],
  calendarEvents: readonly CalendarEvent[],
  now: number,
  hiddenCalendars: readonly string[] = [],
): ComingUpEntry[] {
  const hidden = new Set(hiddenCalendars);
  const keys = new Set<string>();
  const teamIds = new Set<string>();
  const out: ComingUpEntry[] = [];
  for (const e of teamEvents) {
    if (!e.startsAt || !Number.isFinite(Date.parse(e.startsAt)) || keys.has(`${e.teamId}/${e.id}`)) continue;
    if (scheduleEntryOver(e.startsAt, e.endsAt, now)) continue;
    keys.add(`${e.teamId}/${e.id}`);
    teamIds.add(e.id);
    out.push({ kind: "team", key: `${e.teamId}/${e.id}`, id: e.id, startsAt: e.startsAt, endsAt: e.endsAt, event: e });
  }
  for (const e of calendarEvents) {
    if (!e.startsAt || !Number.isFinite(Date.parse(e.startsAt)) || teamIds.has(e.id) || keys.has(`cal-${e.calendarId}/${e.id}`) || hidden.has(e.calendarId)) continue;
    if (scheduleEntryOver(e.startsAt, e.endsAt, now)) continue;
    keys.add(`cal-${e.calendarId}/${e.id}`);
    out.push({ kind: "calendar", key: `cal-${e.calendarId}/${e.id}`, id: e.id, startsAt: e.startsAt, endsAt: e.endsAt ?? undefined, event: e });
  }
  return out.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
