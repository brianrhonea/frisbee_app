// The website's My schedule merge, mirroring the app's MySchedule
// (apps/mobile/lib/ui/schedule/view_models/my_schedule.dart: personal,
// calendar and team entries merged soonest first; meetings until ended),
// ScheduleViewModel's All / Team / Personal filter and
// TeamDetailViewModel.upcomingEvents' two-hour rule for events without an
// end.
import { describe, expect, it } from "vitest";
import {
  monthGrid,
  weekOf,
  sameDay,
  scheduleEntryOver,
  scheduleFilterMatches,
  type ScheduleItem,
  scheduleOnDay,
  scheduleTeamLabel,
  upcomingSchedule,
} from "../src/schedule.js";

const now = Date.parse("2026-11-15T12:00:00Z");
const at = (h: number) => new Date(now + h * 3_600_000).toISOString();

describe("scheduleEntryOver", () => {
  it("is over at its end", () => {
    expect(scheduleEntryOver(at(-3), at(-1), now)).toBe(true);
    expect(scheduleEntryOver(at(-3), at(1), now)).toBe(false);
  });

  it("without an end, is over two hours after it starts", () => {
    expect(scheduleEntryOver(at(-1.5), null, now)).toBe(false);
    expect(scheduleEntryOver(at(-2.5), undefined, now)).toBe(true);
  });

  it("an unreadable time is never over", () => {
    expect(scheduleEntryOver("nope", null, now)).toBe(false);
  });
});

describe("upcomingSchedule", () => {
  const personal: ScheduleItem = { key: "cal-me/a", calendarId: "me", startsAt: at(5) };
  const shared: ScheduleItem = { key: "cal-c2/b", calendarId: "c2", startsAt: at(1) };
  const teamEvent: ScheduleItem = { key: "t1/e", teamId: "t1", startsAt: at(3) };
  const meeting: ScheduleItem = { key: "t2/m", teamId: "t2", startsAt: at(2) };

  it("merges personal, calendar and team entries, soonest first", () => {
    const list = upcomingSchedule([personal, teamEvent, meeting, shared], { now });
    expect(list.map((i) => i.key)).toEqual(["cal-c2/b", "t2/m", "t1/e", "cal-me/a"]);
  });

  it("leaves out finished entries but keeps live meetings", () => {
    const done: ScheduleItem = { key: "t1/old", teamId: "t1", startsAt: at(-5), endsAt: at(-4) };
    const live: ScheduleItem = { key: "t1/live", teamId: "t1", startsAt: at(-5), live: true };
    expect(upcomingSchedule([done, live], { now }).map((i) => i.key)).toEqual(["t1/live"]);
  });

  it("drops an entry without an end once it has started, as the app's personal schedule does", () => {
    const started: ScheduleItem = { key: "t1/s", teamId: "t1", startsAt: at(-0.5) };
    expect(upcomingSchedule([started], { now })).toEqual([]);
  });

  it("filters to team or personal entries", () => {
    const all = [personal, shared, teamEvent, meeting];
    expect(upcomingSchedule(all, { now, filter: "team" }).map((i) => i.key)).toEqual(["t2/m", "t1/e"]);
    expect(upcomingSchedule(all, { now, filter: "personal" }).map((i) => i.key)).toEqual(["cal-c2/b", "cal-me/a"]);
    expect(scheduleFilterMatches(teamEvent, "all")).toBe(true);
  });

  it("leaves out hidden calendars, never team entries", () => {
    const list = upcomingSchedule([personal, shared, teamEvent], { now, hiddenCalendars: ["c2", "t1"] });
    expect(list.map((i) => i.key)).toEqual(["t1/e", "cal-me/a"]);
  });

  it("stops at the window's end, drops entries without a start and repeats", () => {
    const late: ScheduleItem = { key: "t1/late", teamId: "t1", startsAt: at(100) };
    const noStart: ScheduleItem = { key: "t1/none", teamId: "t1", startsAt: undefined };
    const list = upcomingSchedule([teamEvent, late, noStart, { ...teamEvent }], { now, until: now + 50 * 3_600_000 });
    expect(list.map((i) => i.key)).toEqual(["t1/e"]);
  });
});

describe("scheduleTeamLabel", () => {
  it("names the team only when the member is on several", () => {
    expect(scheduleTeamLabel("Ring", 1)).toBe("Team");
    expect(scheduleTeamLabel("Ring", 2)).toBe("Ring");
    expect(scheduleTeamLabel(undefined, 3)).toBe("Team");
  });
});

describe("month view", () => {
  it("weekOf is the picked day's Sunday-to-Saturday row", () => {
    // Wednesday 2026-11-18.
    const week = weekOf(new Date(2026, 10, 18, 15));
    expect(week[0]).toEqual(new Date(2026, 10, 15));
    expect(week[0].getDay()).toBe(0);
    expect(week[6]).toEqual(new Date(2026, 10, 21));
    // A Sunday starts its own week; a Saturday ends it.
    expect(weekOf(new Date(2026, 10, 15, 23))[0]).toEqual(new Date(2026, 10, 15));
    expect(weekOf(new Date(2026, 10, 21))[0]).toEqual(new Date(2026, 10, 15));
    // Across a month and a year.
    expect(weekOf(new Date(2026, 10, 1))[0]).toEqual(new Date(2026, 10, 1));
    expect(weekOf(new Date(2026, 11, 2))[0]).toEqual(new Date(2026, 10, 29));
    expect(weekOf(new Date(2027, 0, 1))[0]).toEqual(new Date(2026, 11, 27));
    expect(weekOf(new Date(2027, 0, 1))[6]).toEqual(new Date(2027, 0, 2));
    expect(weekOf(new Date(2026, 10, 1))).toHaveLength(7);
  });

  it("weekOf keeps seven calendar days across a DST change", () => {
    // US spring forward is Sunday 2026-03-08 and fall back Sunday 2026-11-01 (a 23- and a 25-hour day
    // where the tests run in such a zone); every day is still local midnight and one calendar day on.
    for (const [y, m, d] of [[2026, 2, 8], [2026, 2, 11], [2026, 10, 1], [2026, 10, 4], [2026, 2, 28]]) {
      const week = weekOf(new Date(y, m, d, 12));
      expect(week).toHaveLength(7);
      week.forEach((day, i) => {
        expect(day.getHours()).toBe(0);
        expect(day.getDay()).toBe(i);
        if (i > 0) expect(day.getDate() - week[i - 1].getDate() === 1 || day.getDate() === 1).toBe(true);
      });
    }
  });

  it("monthGrid runs Sunday to Saturday around the month", () => {
    // November 2026 starts on a Sunday and ends on a Monday: it starts on the 1st, ends Sat Dec 5.
    const nov = monthGrid(new Date(2026, 10, 1));
    expect(nov[0]).toEqual(new Date(2026, 10, 1));
    expect(nov[nov.length - 1]).toEqual(new Date(2026, 11, 5));
    expect(nov).toHaveLength(35);
    // March 2025 starts on a Saturday: the grid starts the Sunday before.
    const mar = monthGrid(new Date(2025, 2, 10));
    expect(new Date(2025, 2, 1).getDay()).toBe(6);
    expect(mar[0]).toEqual(new Date(2025, 1, 23));
    expect(mar[mar.length - 1]).toEqual(new Date(2025, 3, 5));
    expect(mar).toHaveLength(42);
    // February 2026 starts on a Sunday and ends on a Saturday: four weeks.
    const feb = monthGrid(new Date(2026, 1, 15));
    expect(feb[0]).toEqual(new Date(2026, 1, 1));
    expect(feb[feb.length - 1]).toEqual(new Date(2026, 1, 28));
    expect(feb).toHaveLength(28);
    // Leap February 2028 (29 days) starts on a Tuesday and ends on a Tuesday.
    const leap = monthGrid(new Date(2028, 1, 1));
    expect(leap[0]).toEqual(new Date(2028, 0, 30));
    expect(leap.some((d) => d.getTime() === new Date(2028, 1, 29).getTime())).toBe(true);
    expect(leap[leap.length - 1]).toEqual(new Date(2028, 2, 4));
    expect(leap).toHaveLength(35);
    for (const g of [nov, mar, feb, leap]) {
      expect(g.every((d) => d.getHours() === 0)).toBe(true);
      expect(g.length % 7).toBe(0);
      expect(g[0].getDay()).toBe(0);
      expect(g[g.length - 1].getDay()).toBe(6);
    }
  });

  it("scheduleOnDay keeps a day's entries, finished or not, filtered and once each", () => {
    const at = (d: number, h: number) => new Date(2026, 10, d, h).toISOString();
    const items: ScheduleItem[] = [
      { key: "b", startsAt: at(19, 18), teamId: "t1" },
      { key: "a", startsAt: at(19, 7) },
      { key: "a", startsAt: at(19, 7) },
      { key: "hidden", startsAt: at(19, 9), calendarId: "c2" },
      { key: "other-day", startsAt: at(20, 9) },
      { key: "no-start", startsAt: null },
    ];
    const day = new Date(2026, 10, 19);
    expect(scheduleOnDay(items, day, { hiddenCalendars: ["c2"] }).map((i) => i.key)).toEqual(["a", "b"]);
    expect(scheduleOnDay(items, day, { filter: "team" }).map((i) => i.key)).toEqual(["b"]);
    expect(scheduleOnDay(items, day, { filter: "personal" }).map((i) => i.key)).toEqual(["a", "hidden"]);
    expect(sameDay(new Date(2026, 10, 19, 23, 59), day)).toBe(true);
  });
});
