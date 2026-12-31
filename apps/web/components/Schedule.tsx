"use client";
import { EndsAtField, endBeforeStart } from "@/components/EndsAtField";
import {
  type CalendarEvent,
  type CalendarEventResult,
  type CalendarEventsResponse,
  type CalendarColor,
  type CalendarInfo,
  type CalendarInvite,
  type CalendarInvitesResponse,
  type CalendarsResponse,
  calendarEventTypes,
  calendarWindowDays,
  type EventType,
  eventTypeLabels,
  monthGrid,
  sameDay,
  type ScheduleFilter,
  type ScheduleItem,
  scheduleFilters,
  scheduleOnDay,
  scheduleTeamLabel,
  type ShareRole,
  shareRoleLabels,
  shareRoles,
  type Repeat,
  upcomingSchedule,
  weekOf,
} from "@stall10/shared";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { colorOf, loadHidden, saveHidden } from "@/lib/calendar";
import { AddToCalendar } from "./AddToCalendar";
import { ApiError, callApi, problem, sessionRefused } from "@/lib/client";
import { type Doc, useLiveQueries } from "@/lib/live";
import { type Meeting, type MeetingData, meetingHref, teamBase, teamMeetingQueries } from "./team/meetings/model";
import { memberViewer, TeamDocProvider, type TeamDoc } from "./team/TeamContext";
import { TeamEventEditor } from "./team/TeamEventEditor";
import { scheduleMeetings, type TeamEventDoc, teamEventQueries } from "./team/TeamSchedule";
import { useAuth } from "./AuthProvider";
import { ScheduleMonthList } from "./ScheduleMonthList";
import { newEventId, postNewCalendar, postNewEvent } from "@/lib/createOnce";
import { useClientId } from "@/lib/useClientId";
import { findOverlap, overlapMessage, type Span } from "@/lib/overlap";
import { type ShareChoice, ShareEventField, shareEvent } from "./team/ShareEvent";
import { fromLocalInput, startOfToday, toLocalInput } from "@/lib/dates";
import { useMyTeams } from "./useMyTeams";
import { isCurrentMember, readCache, removeCache, writeCache } from "@/lib/swrCache";
import { useSwipe } from "./useSwipe";
import { browserTimeZone, RepeatField, RepeatNote, repeatFormProblem, scopeQuery, useSeriesScope } from "./Repeat";
import { type PickedPerson, PersonPicker } from "./PersonPicker";
import { ColorPicker } from "./settings/CalendarSettings";
import { meetingAnswer, needsRsvp } from "./RsvpPill";
import "./member.css";
import { Button } from "./ui/Button";
import { EventCard } from "./ui/EventCard";
import { SegmentedTabs } from "./ui/SegmentedTabs";
import { FilterChips } from "./ui/FilterChips";
import { useConfirm, useNotify } from "@/components/ui/ConfirmDialog";
import { ErrorNote } from "@/components/StatusViews";

const dayMs = 86_400_000;
const canEdit = (c: CalendarInfo | undefined) => c?.role === "owner" || c?.role === "edit";


const scheduleCache = "schedule-list";

interface Loaded {
  calendars: CalendarInfo[];
  invites: CalendarInvite[];
  events: CalendarEvent[];
}

/** One team's live events and meetings, as its listeners last answered (undefined while loading or refused). */
interface TeamFeedData {
  events?: Array<Doc<TeamEventDoc>>;
  meetings?: Meeting[];
}

/** An entry on My schedule: a calendar event, or a team's event or meeting (ScheduleEntry). */
type Row = ScheduleItem &
  (
    | { kind: "calendar"; event: CalendarEvent }
    | { kind: "event"; team: Doc<TeamDoc>; event: Doc<TeamEventDoc> }
    | { kind: "meeting"; team: Doc<TeamDoc>; meeting: Meeting }
  );

/** Team entries share one color, as in the app; calendars have their own. */

/** How far back team events are read, so multi-day ones under way stay in (MySchedule.lookBack). */
const lookBackDays = 7;
const teamColor = "var(--team)";

/**
 * Listens to one team's upcoming events and meetings for My schedule, with
 * the same reads (and so the same rules) as the team's own schedule, and
 * hands them up. Renders nothing. A refused or failed read leaves that
 * team out rather than blanking the schedule, as MySchedule logs and goes on.
 */
function TeamFeed({
  team,
  uid,
  lookBack = lookBackDays,
  onData,
}: {
  team: Doc<TeamDoc>;
  uid: string;
  /** Days before today to read from: further back for a past month in the month view. */
  lookBack?: number;
  onData: (teamId: string, data: TeamFeedData | null) => void;
}) {
  const member = memberViewer(team, uid);
  const ev = teamEventQueries(member, false, lookBack);
  const events = useLiveQueries<TeamEventDoc>(`teams/${team.id}/events`, ev.queries, ev.key);
  const mq = teamMeetingQueries(member);
  const meetings = useLiveQueries<MeetingData>(`teams/${team.id}/meetings`, mq.queries, mq.key);
  // The live states change only when a listener answers, so this doesn't loop.
  useEffect(
    () => onData(team.id, { events: events.data, meetings: meetings.data }),
    [team.id, events.data, meetings.data, onData],
  );
  useEffect(() => () => onData(team.id, null), [team.id, onData]);
  return null;
}

/**
 * The member's schedule on the website (the app's MySchedule), like
 * Outlook or Apple Calendar: every calendar they're on (their own and ones
 * they accepted), each in its color and hidden or shown on this browser,
 * with invites to accept, plus the events and meetings of every team
 * they're on, merged soonest first, with the app's All / Team / Personal
 * filter. Calendars go through the API, which checks each calendar's
 * members; team events and meetings are live Firestore reads under the
 * same rules as each team's schedule. Events are added to any calendar the
 * member may change; team events on the team's page.
 */
export function Schedule() {
  const { user } = useAuth();
  // Keyed by member: another account never inherits this one's state or its in-flight reads.
  return <ScheduleBody key={user?.uid ?? "none"} />;
}

function ScheduleBody() {
  const askConfirm = useConfirm();
  const notify = useNotify();
  const { user } = useAuth();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [editing, setEditing] = useState<(Partial<CalendarEvent> & { calendarId?: string }) | null>(null);
  const [filter, setFilter] = useState<ScheduleFilter>("all");
  // Every team the member is on (watchMyTeams), each listened to by a TeamFeed.
  const teamsLive = useMyTeams<TeamDoc>(user?.uid);
  const [feeds, setFeeds] = useState<Record<string, TeamFeedData>>({});
  const onFeed = useCallback((teamId: string, d: TeamFeedData | null) => {
    setFeeds((f) => {
      if (d) return { ...f, [teamId]: d };
      const next = { ...f };
      delete next[teamId];
      return next;
    });
  }, []);

  // List or Month (the app's Week / Month), kept in this browser; the
  // month shown and the day picked in it.
  const [view, setView] = useState<ScheduleView>("list");
  const [month, setMonth] = useState(() => firstOfMonth(new Date()));
  const [picked, setPicked] = useState(() => startOfToday());
  // Which way the last move went, for the slide (null until one: nothing slides on open).
  const [slide, setSlide] = useState<"next" | "prev" | null>(null);
  // "This event or this and following" for deleting a repeating event.
  const scope = useSeriesScope();
  useEffect(() => setView(loadView()), []);
  // Month and Week both read the month grid's range and show the picked day; List is the upcoming run.
  const monthView = view !== "list";
  const weekView = view === "week";
  const grid = monthGrid(month);
  // The List pages by month too: on another month than this one it lists that month's days, read like the Month view.
  const listMonth = !monthView && !sameMonth(month, new Date());
  const monthRead = monthView || listMonth;
  // Calendars are read for the list's window, or the month's whole grid.
  const rangeFrom = monthRead ? grid[0].getTime() : startOfToday().getTime() - dayMs;
  const rangeTo = monthRead ? grid[grid.length - 1].getTime() + dayMs : rangeFrom + (calendarWindowDays - 1) * dayMs;
  // Team events are read from a week back, or from the grid's first day for a past month.
  const feedLookBack = monthRead
    ? Math.max(lookBackDays, Math.ceil((startOfToday().getTime() - grid[0].getTime()) / dayMs))
    : lookBackDays;

  useEffect(() => setHidden(loadHidden()), []);

  // Paging months fast can overlap loads: only the latest one's answer counts.
  const loadSeq = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const load = useCallback(async () => {
    if (!user) return;
    const seq = ++loadSeq.current;
    // A late answer (after a newer read, leaving, sign-out or another member) changes and saves nothing.
    const current = () => mounted.current && seq === loadSeq.current && isCurrentMember(user.uid);
    const qs = new URLSearchParams({
      from: new Date(rangeFrom).toISOString(),
      to: new Date(rangeTo).toISOString(),
    });
    try {
      const [c, i, e] = await Promise.all([
        callApi<CalendarsResponse>(user, "/v1/me/calendars"),
        callApi<CalendarInvitesResponse>(user, "/v1/me/calendar-invites"),
        callApi<CalendarEventsResponse>(user, `/v1/me/calendar-events?${qs}`),
      ]);
      if (!current()) return;
      const loaded = { calendars: c.calendars, invites: i.invites, events: e.events };
      setData(loaded);
      setError(null);
      // Only the List's usual window is kept (another month's read isn't what opens first).
      if (!monthRead) writeCache(user.uid, scheduleCache, loaded);
    } catch (err) {
      if (!current()) return;
      // The session was refused (revoked or disabled): the saved List is dropped, not shown on.
      if (sessionRefused(err)) {
        removeCache(user.uid, scheduleCache);
        setData(null);
      }
      setError(problem(err));
    }
  }, [user, rangeFrom, rangeTo, monthRead]);

  // This member's last List, saved in this browser, shows at once (read after mounting, so nothing mismatches); the read then replaces it, and a failed read keeps it (with the error note).
  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    const saved = readCache<Loaded>(uid, scheduleCache);
    if (saved && Array.isArray(saved.calendars) && Array.isArray(saved.invites) && Array.isArray(saved.events)) setData((d) => d ?? saved);
  }, [uid]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user) return null;
  const me = user;

  function toggle(id: string) {
    const next = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
    setHidden(next);
    saveHidden(next);
  }

  const byId = new Map((data?.calendars ?? []).map((c) => [c.id, c]));
  const writable = (data?.calendars ?? []).filter(canEdit);
  const teams = (teamsLive.data ?? []).filter((t) => t.memberIds?.includes(me.uid));
  const rows: Row[] = [
    ...(data?.events ?? []).map(
      (e): Row => ({
        kind: "calendar",
        key: `cal-${e.calendarId}/${e.id}`,
        calendarId: e.calendarId,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        event: e,
      }),
    ),
    ...teams.flatMap((t): Row[] => [
      ...(feeds[t.id]?.events ?? []).map(
        (e): Row => ({ kind: "event", key: `${t.id}/${e.id}`, teamId: t.id, startsAt: e.startsAt, endsAt: e.endsAt, team: t, event: e }),
      ),
      // The month shows past days too: every meeting that hasn't ended, as the app's MySchedule.
      ...[...scheduleMeetings(feeds[t.id]?.meetings, false), ...(monthRead ? scheduleMeetings(feeds[t.id]?.meetings, true) : [])].map(
        (m): Row => ({
          kind: "meeting",
          key: `${t.id}/meeting-${m.id}`,
          teamId: t.id,
          startsAt: m.startsAt,
          endsAt: m.endsAt,
          live: m.status === "live",
          team: t,
          meeting: m,
        }),
      ),
    ]),
  ];
  // Team entries stop where the calendars' window does, so the list has one horizon.
  const windowEnd = startOfToday().getTime() - dayMs + (calendarWindowDays - 1) * dayMs;
  const upcoming = upcomingSchedule(rows, { now: Date.now(), until: windowEnd, filter, hiddenCalendars: hidden });
  // The month view: each day's entries (the app's eventsOn), the picked day's week listed below the grid.
  const onDay = (d: Date) => scheduleOnDay(rows, d, { filter, hiddenCalendars: hidden });
  const pickedWeek = weekOf(picked);
  const monthLabel = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  // The month's days that have entries, for the List on another month.
  const monthDays = grid
    .filter((d) => d.getMonth() === month.getMonth())
    .map((d) => ({ day: d, items: onDay(d) }))
    .filter((x) => x.items.length > 0);
  const pickedItems = onDay(picked);
  const weekCount = pickedWeek.reduce((n, d) => n + onDay(d).length, 0);
  const monthCount = grid.filter((d) => d.getMonth() === month.getMonth()).reduce((n, d) => n + onDay(d).length, 0);
  /** The dots on a day: team, personal, and one still to answer (DayMarks in the app). */
  function marksOn(d: Date) {
    const items = onDay(d);
    return {
      team: items.some((x) => x.kind !== "calendar"),
      personal: items.some((x) => x.kind === "calendar"),
      needs: items.some((x) =>
        x.kind === "event"
          ? needsRsvp(x.event.rsvps?.[me.uid], x.event.startsAt, x.event.endsAt)
          : x.kind === "meeting" && needsRsvp(meetingAnswer(x.meeting.rsvps?.[me.uid]), x.meeting.startsAt, x.meeting.endsAt),
      ),
    };
  }
  function chooseView(v: ScheduleView) {
    setView(v);
    saveView(v);
    setSlide(null);
  }
  function moveMonth(by: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + by, 1);
    setSlide(by > 0 ? "next" : "prev");
    setMonth(next);
    // Today when it's in that month, otherwise the 1st.
    setPicked(sameMonth(next, new Date()) ? startOfToday() : next);
  }
  function pickDay(d: Date) {
    setSlide(null);
    setPicked(d);
    if (!sameMonth(d, month)) setMonth(firstOfMonth(d));
  }
  /** A week on: today when it is in that week, otherwise the same weekday as before (calendar dates, so DST can't shift it). */
  function moveWeek(by: number) {
    let next = new Date(picked.getFullYear(), picked.getMonth(), picked.getDate() + by * 7);
    const today = startOfToday();
    if (weekOf(next).some((d) => sameDay(d, today))) next = today;
    setSlide(by > 0 ? "next" : "prev");
    setPicked(next);
    setMonth(firstOfMonth(next));
  }
  function goToToday() {
    const today = startOfToday();
    // Slides the way today lies from what is shown.
    setSlide(today.getTime() < (weekView ? weekOf(picked)[0].getTime() : month.getTime()) ? "prev" : "next");
    setMonth(firstOfMonth(new Date()));
    setPicked(today);
  }
  const atToday = sameMonth(month, new Date()) && sameDay(picked, new Date());
  // One step back or on in whatever the view pages by: a week, or a month.
  const step = (by: number) => (weekView ? moveWeek(by) : moveMonth(by));
  const swipe = useSwipe({ onPrev: () => step(-1), onNext: () => step(1) });
  const slideClass = slide ? ` sched-slide-${slide}` : "";
  /** The part that follows a swipe and slides: keyed by the period so a move replays the slide. */
  const periodKey = weekView ? weekOf(picked)[0].getTime() : month.getTime();

  /** One entry on the list or under the picked day: an event card (C8), with its actions under it. */
  function renderRow(x: Row) {
    if (x.kind === "event") {
      const e = x.event;
      const label = eventTypeLabels[e.type as EventType] ?? "Event";
      const answer = e.rsvps?.[me.uid];
      return (
        <li key={x.key} className="sched-item">
          <EventCard
            startsAt={e.startsAt}
            title={e.title || label}
            href={`${teamBase(x.team.id)}/schedule?event=${encodeURIComponent(e.id)}`}
            meta={`${timeSpan(e.startsAt, e.endsAt)} · ${scheduleTeamLabel(x.team.name, teams.length)} · ${label}${e.location ? ` · ${e.location}` : ""}`}
            answer={answer}
            needsRsvp={needsRsvp(answer, e.startsAt, e.endsAt)}
            recurring={!!e.series}
          />
        </li>
      );
    }
    if (x.kind === "meeting") {
      const m = x.meeting;
      const answer = meetingAnswer(m.rsvps?.[me.uid]);
      return (
        <li key={x.key} className="sched-item">
          <EventCard
            startsAt={m.startsAt}
            title={m.title || "Meeting"}
            href={meetingHref(x.team.id, m.id)}
            meta={`${timeSpan(m.startsAt, m.endsAt)} · ${scheduleTeamLabel(x.team.name, teams.length)} · Meeting · ${x.live ? "Live now" : "Video meeting"}`}
            answer={answer}
            needsRsvp={needsRsvp(answer, m.startsAt, m.endsAt)}
          />
        </li>
      );
    }
    const e = x.event;
    const cal = byId.get(e.calendarId);
    return (
      <li key={x.key} className="sched-item">
        <EventCard
          startsAt={e.startsAt}
          title={e.title}
          meta={`${timeSpan(e.startsAt, e.endsAt)} · ${cal ? (cal.role === "owner" ? cal.name : `${cal.name} · ${cal.owner.name}`) : "Personal"} · ${eventTypeLabels[e.type]}${e.location ? ` · ${e.location}` : ""}`}
          recurring={!!e.series}
        />
        {e.notes && <small className="muted sched-notes">{e.notes}</small>}
        <span className="event-actions">
          {canEdit(cal) && (
            <>
              <button type="button" className="text-btn" onClick={() => setEditing(e)}>
                Edit
              </button>
              <button type="button" className="text-btn" onClick={() => void remove(e)}>
                Delete
              </button>
            </>
          )}
          <AddToCalendar
            event={{
              uid: `${e.calendarId}-${e.id}@stall10.app`,
              title: e.title,
              startsAt: e.startsAt,
              endsAt: e.endsAt,
              location: e.location,
              description: e.notes,
            }}
          />
        </span>
      </li>
    );
  }
  async function remove(e: CalendarEvent) {
    const which = e.series ? await scope.ask(`Delete "${e.title}"?`, "Delete") : (await askConfirm({ message: "Delete this event?", confirmLabel: "Delete", destructive: true })) ? "one" : null;
    if (!which) return;
    try {
      await callApi(me, `/v1/calendars/${encodeURIComponent(e.calendarId)}/events/${encodeURIComponent(e.id)}${scopeQuery(which)}`, {
        method: "DELETE",
      });
      await load();
    } catch (err) {
      notify(problem(err));
    }
  }

  return (
    <div className="stack schedule-page">
      {scope.dialog}
      {teams.map((t) => (
        <TeamFeed key={t.id} team={t} uid={me.uid} lookBack={feedLookBack} onData={onFeed} />
      ))}
      {data && data.invites.length > 0 && <Invites invites={data.invites} onAnswered={load} />}
      <div className="card sched-card">
        <div className="card-head">
          <h2 className="card-title">{weekView ? "Week" : monthView ? "Month" : "Upcoming"}</h2>
          <SegmentedTabs className="schedule-view" label="View" items={scheduleViews.map(([id, label]) => ({ id, label }))} value={view} onChange={(v) => chooseView(v as typeof view)} />
          {!editing && writable.length > 0 && (
            <Button variant="primary" size="small" onClick={() => setEditing({})}>
              Add event
            </Button>
          )}
        </div>
        <FilterChips className="schedule-filter" label="Show" items={scheduleFilters.map(([id, label]) => ({ id, label }))} value={filter} onChange={(f) => setFilter(f as typeof filter)} />
        {editing && data && (
          <EventEditor
            key={editing.id ?? "new"}
            event={editing}
            calendars={writable}
            // Teams the member may add events to (the app's editableTeams).
            teams={editing.id ? [] : teams.filter((t) => memberViewer(t, me.uid).can("manageEvents"))}
            others={rows.map(spanOf)}
            onDone={(saved) => {
              setEditing(null);
              if (saved) void load();
            }}
          />
        )}
        {error && (
          <ErrorNote>
            {error}{" "}
            <button type="button" className="text-btn" onClick={() => void load()}>
              Retry
            </button>
          </ErrorNote>
        )}
        <div className="sched-month-head">
          <button type="button" className="btn btn-small btn-quiet" aria-label={weekView ? "Previous week" : "Previous month"} onClick={() => step(-1)}>
            ‹
          </button>
          <p>
            <b>{weekView ? weekRangeLabel(pickedWeek) : monthLabel}</b>
            <small className="muted">
              {weekView
                ? `${weekCount === 1 ? "1 event" : `${weekCount} events`} this week`
                : !monthRead
                  ? "Upcoming"
                  : monthCount === 1
                    ? "1 event"
                    : `${monthCount} events`}
            </small>
          </p>
          <button type="button" className="btn btn-small btn-quiet" aria-label={weekView ? "Next week" : "Next month"} onClick={() => step(1)}>
            ›
          </button>
          {!atToday && (
            <button type="button" className="text-btn" onClick={goToToday}>
              Today
            </button>
          )}
        </div>
        {/* What swipes: left goes on a week or month, right back. `pan-y` keeps vertical scrolling native. */}
        <div className="sched-swipe" {...swipe}>
          {monthView ? (
            <div key={periodKey} className={`sched-swipe-body${slideClass}`}>
              <div className={`sched-month${weekView ? " week" : ""}`} role="grid" aria-label={weekView ? weekRangeLabel(pickedWeek) : monthLabel}>
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <span key={i} className="sched-month-dow" aria-hidden>
                    {d}
                  </span>
                ))}
                {Array.from({ length: Math.ceil((weekView ? pickedWeek : grid).length / 7) }, (_, w) => (weekView ? pickedWeek : grid).slice(w * 7, w * 7 + 7)).map((row) => (
                  /* Rows are for assistive tech (a grid needs them); they take no space of their own. */
                  <div key={row[0].getTime()} role="row" className="sched-month-row">
                    {row.map((d) => {
                      const marks = marksOn(d);
                      const today = sameDay(d, new Date());
                      const on = sameDay(d, picked);
                      return (
                        <button
                          key={d.getTime()}
                          type="button"
                          role="gridcell"
                          aria-selected={on}
                          aria-label={d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
                          className={`sched-month-day${!weekView && d.getMonth() !== month.getMonth() ? " out" : ""}${today ? " today" : ""}${on ? " on" : ""}`}
                          onClick={() => pickDay(d)}
                        >
                          <b>{d.getDate()}</b>
                          <span className="sched-month-dots" aria-hidden>
                            {marks.team && <i style={{ background: teamColor }} />}
                            {marks.personal && <i style={{ background: "var(--personal)" }} />}
                            {marks.needs && <i style={{ background: "var(--disc)" }} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
              {weekView ? (
                /* Week: the picked day's events. */
                <section className="sched-day picked" aria-label={dayLabelOf(picked)}>
                  <h3 className="sched-day-head">{dayLabelOf(picked)}</h3>
                  {pickedItems.length === 0 ? <p className="muted small">Nothing scheduled</p> : <ul className="sched-list">{pickedItems.map(renderRow)}</ul>}
                </section>
              ) : (
                /* Month: the whole month as a scrollable list by day; the grid scrolls it to a day. */
                <ScheduleMonthList
                  label={dayLabelOf}
                  days={grid
                    .filter((d) => d.getMonth() === month.getMonth())
                    .map((d) => ({ day: d, items: onDay(d) }))
                    .filter((x) => x.items.length > 0)}
                  picked={picked}
                  renderRow={renderRow}
                />
              )}
            </div>
          ) : (
            <div key={periodKey} className={`sched-swipe-body${slideClass}`}>
              {!data && !error ? (
                <p className="muted">Loading…</p>
              ) : listMonth ? (
                /* Another month than this one: its days that have entries. */
                monthDays.length === 0 ? (
                  <p className="muted small">Nothing scheduled this month</p>
                ) : (
                  <div className="sched-days">
                    {monthDays.map(({ day, items }) => (
                      <section key={day.getTime()} className="sched-day" aria-label={dayLabelOf(day)}>
                        <h3 className="sched-day-head">{dayLabelOf(day)}</h3>
                        <ul className="sched-list">{items.map(renderRow)}</ul>
                      </section>
                    ))}
                  </div>
                )
              ) : data && upcoming.length === 0 ? (
                <p className="muted small">
                  {filter !== "team"
                    ? "Nothing coming up. Add a workout, a pickup game or anything else you're doing."
                    : teamsLive.data !== undefined && teams.length === 0
                      ? "You're not on a team yet."
                      : "Nothing coming up on your teams."}
                </p>
              ) : (
                <div className="sched-days">
                  {byDay(upcoming).map(([day, items]) => (
                    <section key={day} className="sched-day" aria-label={day}>
                      <h3 className="sched-day-head">{day}</h3>
                      <ul className="sched-list">{items.map(renderRow)}</ul>
                    </section>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {data && (
        <div className="card">
          <div className="card-head">
            <h2 className="card-title">Calendars</h2>
            <Link className="btn btn-small" href="/settings/calendar">
              Manage
            </Link>
          </div>
          <ul className="cal-list">
            {data.calendars.map((c) => (
              <li key={c.id}>
                <label className="cal-toggle">
                  <input
                    type="checkbox"
                    checked={!hidden.includes(c.id)}
                    onChange={() => toggle(c.id)}
                    style={{ accentColor: colorOf(c.color) }}
                  />
                  <span className="cal-dot" style={{ background: colorOf(c.color) }} aria-hidden />
                  <span>
                    {c.name}
                    {c.role !== "owner" && (
                      <small className="muted">
                        {" "}
                        · {c.owner.name} · {shareRoleLabels[c.role]}
                      </small>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="muted small">Share them or see them in Outlook, Apple or Google Calendar.</p>
        </div>
      )}
    </div>
  );
}

/** A row as the overlap check sees it (its id only for a calendar event: that is the one an edit replaces). */
function spanOf(r: Row): Span {
  if (r.kind === "calendar") return { id: r.event.id, series: r.event.series, title: r.event.title, startsAt: r.startsAt, endsAt: r.endsAt };
  if (r.kind === "event") return { series: r.event.series, title: r.event.title, startsAt: r.startsAt, endsAt: r.endsAt };
  return { title: r.meeting.title, startsAt: r.startsAt, endsAt: r.endsAt };
}

/** List or Month: how My schedule shows its days (the app's Week / Month). */
type ScheduleView = "list" | "week" | "month";
const scheduleViews: ReadonlyArray<readonly [ScheduleView, string]> = [
  ["month", "Month"],
  ["week", "Week"],
  ["list", "List"],
];
const viewKey = "stall10.schedule.view";

/** The view last picked in this browser (List when none, or storage is off). */
function loadView(): ScheduleView {
  try {
    const v = localStorage.getItem(viewKey);
    return v === "month" || v === "week" ? v : "list";
  } catch {
    return "list";
  }
}

function saveView(v: ScheduleView) {
  try {
    localStorage.setItem(viewKey, v);
  } catch {
    // The list next time; nothing else depends on it.
  }
}

const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const sameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

/** The picked day's heading under the month: "Thursday, Nov 19", with Today when it is. */
function dayLabelOf(d: Date): string {
  const label = d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
  return sameDay(d, new Date()) ? `Today · ${label}` : label;
}

/** "Today", "Tomorrow" or "Sat, Nov 21": a day's heading on the list. */
function dayLabel(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "Later";
  const today = startOfToday().getTime();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  // An event under way since an earlier day is listed under today.
  if (day <= today) return "Today";
  if (day - today < 1.5 * dayMs) return "Tomorrow";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

/** The list's entries under their days, soonest first (the order they came in). */
function byDay<T extends { startsAt?: string | null }>(items: T[]): Array<[string, T[]]> {
  const days: Array<[string, T[]]> = [];
  for (const x of items) {
    const label = dayLabel(x.startsAt);
    const last = days[days.length - 1];
    if (last && last[0] === label) last[1].push(x);
    else days.push([label, [x]]);
  }
  return days;
}

const timeOf = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "6:00 PM – 8:00 PM", or "6:00 PM – Nov 29" for one that ends another day, or just the start. */
function timeSpan(startsAt?: string, endsAt?: string | null): string {
  const start = startsAt ? new Date(startsAt) : null;
  if (!start || Number.isNaN(start.getTime())) return "";
  const end = endsAt ? new Date(endsAt) : null;
  if (!end || Number.isNaN(end.getTime())) return timeOf(start);
  return end.toDateString() === start.toDateString()
    ? `${timeOf(start)} – ${timeOf(end)}`
    : `${timeOf(start)} – ${end.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

/** "Nov 23 – 29", or "Nov 30 – Dec 6" across a month. */
function weekRangeLabel(week: Date[]): string {
  const a = week[0];
  const b = week[week.length - 1];
  const from = a.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const to = a.getMonth() === b.getMonth() ? String(b.getDate()) : b.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${from} – ${to}`;
}

/** Invites waiting for the member: nothing is shared until they accept. */
export function Invites({ invites, onAnswered }: { invites: CalendarInvite[]; onAnswered: () => void | Promise<void> }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;
  const me = user;

  async function answer(id: string, how: "accept" | "decline") {
    setBusy(id);
    setError(null);
    try {
      await callApi(me, `/v1/me/calendar-invites/${encodeURIComponent(id)}/${how}`, { method: "POST" });
      await onAnswered();
    } catch (e) {
      setError(problem(e));
      await onAnswered();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card cal-invites">
      <h2 className="card-title">Calendar invites</h2>
      <ul className="person-list">
        {invites.map((i) => (
          <li key={i.calendarId} className="person-row">
            <span className="cal-dot" style={{ background: colorOf(i.color) }} aria-hidden />
            <span>
              <b>{i.from.name}</b> invited you to <b>{i.calendarName}</b>
              <small className="muted"> · {shareRoleLabels[i.role]}</small>
            </span>
            <button
              type="button"
              className="btn btn-primary btn-small"
              disabled={busy !== null}
              onClick={() => void answer(i.calendarId, "accept")}
            >
              Accept
            </button>
            <button
              type="button"
              className="btn btn-small"
              disabled={busy !== null}
              onClick={() => void answer(i.calendarId, "decline")}
            >
              Decline
            </button>
          </li>
        ))}
      </ul>
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}

/**
 * Adding or changing an event, on any calendar the member may change. Its
 * types are the app's for a personal schedule (no pickup, which groups run).
 * An existing event may be moved to another calendar the member can change (a team event stays put).
 */
/** What a refused move says (the API's 403, 404, 409 and 429), in words for the editor. */
function moveProblem(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return "You can't edit one of these calendars.";
    if (err.status === 404) return "This event was already moved or deleted. Refresh and try again.";
    if (err.status === 409) return "An event with the same id is already on that calendar.";
    if (err.status === 429) return "You can't add events to that calendar right now.";
  }
  return problem(err);
}

/** A team's schedule in the Calendar picker: "team:<id>", apart from calendar ids. */
const TEAM_PREFIX = "team:";

export function EventEditor({
  event,
  teamEvent = false,
  calendars,
  teams = [],
  others = [],
  onDone,
}: {
  event: Partial<CalendarEvent> & { calendarId?: string };
  /** The event is on a team's schedule: it stays there, so the Calendar picker is locked. */
  teamEvent?: boolean;
  /** The calendars the member may change (owner or Can edit); an existing event may move to any of them. */
  calendars: CalendarInfo[];
  /** Teams whose schedule a new event may go on (manageEvents), as in the app's "Add to". */
  teams?: Doc<TeamDoc>[];
  /** The entries already loaded in the schedule, for the overlap warning (nothing more is read). */
  others?: Span[];
  onDone: (saved: boolean) => void;
}) {
  const notify = useNotify();
  const { user } = useAuth();
  const askConfirm = useConfirm();
  // Calendars made here (New shared calendar) join the list at once.
  const [made, setMade] = useState<CalendarInfo[]>([]);
  const [newCal, setNewCal] = useState(false);
  const [calendarId, setCalendarId] = useState(event.calendarId ?? calendars[0]?.id ?? "");
  // A team picked under Calendar: its own event form takes over.
  const [teamId, setTeamId] = useState<string | null>(null);
  const [title, setTitle] = useState(event.title ?? "");
  const [type, setType] = useState<EventType>(event.type ?? "workout");
  const [startsAt, setStartsAt] = useState(toLocalInput(event.startsAt));
  const [endsAt, setEndsAt] = useState(toLocalInput(event.endsAt));
  const [location, setLocation] = useState(event.location ?? "");
  const [notes, setNotes] = useState(event.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A new event may be posted for followers, as the app's editor offers on
  // My calendar and shared calendars (canShare); the list only offers
  // calendars the member can edit.
  const canShare = !event.id;
  const [share, setShare] = useState<ShareChoice>({ on: false, message: "" });
  // A new event may repeat; an event of a series asks "this or following" on save.
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const scope = useSeriesScope();
  // One id per form: a retry or a double-click sends the same one, so the API can't make two events.
  const eventId = useRef(newEventId());
  // The "share with my followers" post's id, the same on every try, so it is posted once.
  const sharePostId = useClientId();
  if (!user) return null;
  const me = user;
  const all = [...calendars, ...made.filter((m) => !calendars.some((c) => c.id === m.id))];
  const calendar = all.find((c) => c.id === calendarId);
  // An existing event picked onto another calendar is moved on save (the API's `calendarId`).
  const moving = Boolean(event.id && event.calendarId && calendarId !== event.calendarId);

  async function save(e: FormEvent) {
    e.preventDefault();
    const start = fromLocalInput(startsAt);
    if (!start) return setError("Pick when it starts.");
    const end = fromLocalInput(endsAt);
    const endProblem = endBeforeStart(startsAt, endsAt);
    if (endProblem) return setError(endProblem);
    if (!calendarId) return setError("Pick a calendar.");
    const rule = event.id ? null : repeat;
    const bad = repeatFormProblem(startsAt, rule);
    if (bad) return setError(bad);
    const which = event.series ? (moving ? await scope.ask(`Move "${title.trim()}"?`, "Move", { all: true }) : await scope.ask(`Save changes to "${title.trim()}"?`, "Save")) : "one";
    if (!which) return;
    // Not blocking: an overlap is asked about, and saving anyway is the user's call.
    const clash = findOverlap({ id: event.id, series: event.series, title, startsAt: start, endsAt: end }, others, event.id, rule && { repeat: rule, timeZone: browserTimeZone() });
    if (clash && !(await askConfirm({ title: "Overlapping event", message: overlapMessage(clash.title, clash.startsAt), confirmLabel: "Save anyway" }))) return;
    setBusy(true);
    setError(null);
    const body = {
      title,
      type,
      startsAt: start,
      endsAt: end,
      location,
      notes,
      ...(rule && { repeat: rule }),
      ...((rule || which === "following" || which === "all") && { timeZone: browserTimeZone() }),
      ...(moving && { calendarId }),
    };
    const base = `/v1/calendars/${encodeURIComponent(calendarId)}/events`;
    try {
      if (event.id) {
        // The route is the calendar the event is on now; a move names the destination in the body.
        const from = `/v1/calendars/${encodeURIComponent(event.calendarId ?? calendarId)}/events`;
        await callApi(me, `${from}/${encodeURIComponent(event.id)}${scopeQuery(which)}`, { method: "PATCH", body });
      } else {
        const res = await postNewEvent(me, base, body, eventId.current);
        // The event is saved either way, as in the app and TeamEventEditor.
        if (canShare && share.on && !(await shareEvent(me, null, res.id, share.message, calendarId, sharePostId.current))) {
          notify("Event created, but it couldn't be shared. Try posting it.");
        }
      }
      onDone(true);
    } catch (err) {
      setError(moving ? moveProblem(err) : problem(err));
      setBusy(false);
    }
  }

  const shared = calendar ? calendar.role !== "owner" || (calendar.members?.length ?? 1) > 1 : false;
  const pickedTeam = teamId ? teams.find((t) => t.id === teamId) : undefined;
  const calendarPicker = (
    <>
      <label>
        Calendar
        <select
          value={pickedTeam ? TEAM_PREFIX + pickedTeam.id : calendarId}
          disabled={teamEvent}
          onChange={(e) => {
            const v = e.target.value;
            if (v === NEW_CALENDAR) return setNewCal(true);
            if (v.startsWith(TEAM_PREFIX)) return setTeamId(v.slice(TEAM_PREFIX.length));
            setTeamId(null);
            setCalendarId(v);
          }}
        >
          {all.map((c) => (
            <option key={c.id} value={c.id}>
              {c.role === "owner" ? c.name : `${c.name} (${c.owner.name})`}
            </option>
          ))}
          {!event.id && teams.length > 0 && (
            <optgroup label="Team schedules">
              {teams.map((t) => (
                <option key={t.id} value={TEAM_PREFIX + t.id}>
                  {t.name ?? "Team"}
                </option>
              ))}
            </optgroup>
          )}
          {!event.id && <option value={NEW_CALENDAR}>New shared calendar…</option>}
        </select>
      </label>
      {teamEvent && <small className="muted">Team events stay on their team&apos;s schedule.</small>}
      {moving && calendar && (
        <small className="muted" role="status">
          Moves to {calendar.name} when you save.{shared ? " Its members will see it." : ""}
        </small>
      )}
    </>
  );
  if (pickedTeam && me) {
    return (
      <div className="settings-form team-pick">
        {calendarPicker}
        <TeamDocProvider team={pickedTeam} uid={me.uid}>
          <TeamEventEditor key={pickedTeam.id} others={others} onDone={(id) => onDone(id !== null)} />
        </TeamDocProvider>
      </div>
    );
  }
  return (
    <form className="settings-form event-editor" onSubmit={(e) => void save(e)}>
      {scope.dialog}
      {calendarPicker}
      {newCal && (
        <NewSharedCalendar
          me={me}
          onCancel={() => setNewCal(false)}
          onMade={(c) => {
            setMade((m) => [...m, c]);
            setCalendarId(c.id);
            setNewCal(false);
          }}
        />
      )}
      <label>
        Title
        <input value={title} required maxLength={100} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        Type
        <select value={type} onChange={(e) => setType(e.target.value as EventType)}>
          {[...calendarEventTypes, ...(event.type === "pickup" ? (["pickup"] as const) : [])].map((t) => (
            <option key={t} value={t}>
              {eventTypeLabels[t]}
            </option>
          ))}
        </select>
      </label>
      <div className="form-row">
        <label>
          Starts
          <input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </label>
        <EndsAtField value={endsAt} onChange={setEndsAt} />
      </div>
      {event.id ? event.series && <RepeatNote series={event.series} /> : <RepeatField startsAt={startsAt} value={repeat} onChange={setRepeat} />}
      <label>
        Where <small className="muted">(optional)</small>
        <input value={location} maxLength={200} onChange={(e) => setLocation(e.target.value)} />
      </label>
      <label>
        Notes{" "}
        <small className="muted">
          {shared ? "(people who can edit this calendar see these; viewers don't)" : "(only you see these)"}
        </small>
        <textarea value={notes} rows={3} maxLength={5000} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {canShare && <ShareEventField value={share} onChange={setShare} personal />}
      <div className="form-actions">
        {error && (
          <span className="form-error" role="alert">
            {error}
          </span>
        )}
        <button type="button" className="btn" disabled={busy} onClick={() => onDone(false)}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : event.id ? "Save" : "Add"}
        </button>
      </div>
    </form>
  );
}

const NEW_CALENDAR = "__new";

/**
 * From the event editor: a calendar to share, made on the spot (name,
 * color, who to invite and what they may do), so sharing an event needs no
 * trip to Calendars first. As the app's New shared calendar sheet.
 */
function NewSharedCalendar({
  me,
  onMade,
  onCancel,
}: {
  me: NonNullable<ReturnType<typeof useAuth>["user"]>;
  onMade: (c: CalendarInfo) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const notify = useNotify();
  const [color, setColor] = useState<CalendarColor>("blue");
  const [role, setRole] = useState<ShareRole>("view");
  const [people, setPeople] = useState<PickedPerson[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The calendar's id: made once, sent on every try. `creating` is the synchronous guard behind `busy`.
  const calendarClientId = useClientId();
  const creating = useRef(false);

  async function create() {
    if (!name.trim()) return setError("Name the calendar.");
    if (creating.current) return;
    creating.current = true;
    setBusy(true);
    setError(null);
    try {
      const cal = await postNewCalendar(me, name.trim(), color, calendarClientId.current);
      let missed = 0;
      for (const p of people) {
        try {
          await callApi(me, `/v1/calendars/${encodeURIComponent(cal.id)}/invites`, { method: "POST", body: { uid: p.uid, role } });
        } catch {
          missed++;
        }
      }
      if (missed > 0) notify(`${cal.name} is made, but ${missed} invite${missed === 1 ? "" : "s"} didn't send. Invite them from Calendars.`);
      onMade(cal);
    } catch (err) {
      setError(problem(err));
      creating.current = false;
      setBusy(false);
    }
  }

  return (
    <fieldset className="new-shared-cal">
      <legend>New shared calendar</legend>
      <p className="muted small">This event goes on it. People see it once they accept; add more later from Calendars.</p>
      <label>
        Name
        <input value={name} maxLength={60} placeholder="e.g. Family, Carpool" autoFocus onChange={(e) => setName(e.target.value)} />
      </label>
      <ColorPicker value={color} onChange={setColor} disabled={busy} />
      <label>
        They can
        <select value={role} disabled={busy} onChange={(e) => setRole(e.target.value as ShareRole)}>
          {shareRoles.map((r) => (
            <option key={r} value={r}>
              {shareRoleLabels[r]}
            </option>
          ))}
        </select>
      </label>
      {people.length > 0 && (
        <ul className="chip-list">
          {people.map((p) => (
            <li key={p.uid}>
              {p.name}{" "}
              <button type="button" className="text-btn" aria-label={`Remove ${p.name}`} onClick={() => setPeople(people.filter((x) => x.uid !== p.uid))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <PersonPicker
        label="Invite people by name or username"
        exclude={[me.uid, ...people.map((p) => p.uid)]}
        disabled={busy}
        onPick={(p) => setPeople((x) => [...x, p])}
      />
      <div className="form-actions">
        {error && (
          <span className="form-error" role="alert">
            {error}
          </span>
        )}
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" disabled={busy || !name.trim()} onClick={() => void create()}>
          {busy ? "Creating…" : people.length ? "Create and invite" : "Create calendar"}
        </button>
      </div>
    </fieldset>
  );
}
