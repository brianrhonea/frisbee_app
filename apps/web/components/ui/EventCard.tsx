import Link from "next/link";
import type { ReactNode } from "react";
import { NeedsPill, RsvpPill } from "../RsvpPill";
import { CalendarBlock, DateBadge } from "./DateBadge";
import { StatusPill } from "./StatusPill";
import "./ui.css";

/**
 * One event (the app's EventCard): the date badge, the title, a line of
 * details, and the states a schedule row shows: your RSVP answer (or "Needs
 * RSVP"), Cancelled and Repeats. Cancelled and Repeats are words in pills as
 * well as a struck-through title, so colour is never the only signal.
 *
 * With [href] the whole card is one link (its name is the title and details);
 * without it the card is plain content, for rows that hold their own buttons.
 */
export interface EventCardProps {
  startsAt?: string | null;
  title: string;
  /** Time, place: one line under the title. */
  meta?: ReactNode;
  /** "going", "maybe" or "notGoing"; leave out for an event without RSVPs. */
  answer?: string;
  /** Unanswered and still to come: shows "Needs RSVP". */
  needsRsvp?: boolean;
  cancelled?: boolean;
  recurring?: boolean;
  href?: string;
  /** The one open beside a list (marks the link current). */
  selected?: boolean;
  /** Link without scrolling to the top: for a list that opens its details beside it. */
  scroll?: boolean;
  /** The date tile: "badge" (weekday or month over the day, the default) or "calendar" (month, day and weekday: the team schedule's). */
  dateStyle?: "badge" | "calendar";
  /** A second grey line (who is going, the host). */
  detail?: ReactNode;
  /** The event's kind: a tournament's "going" reads "Attending". */
  type?: string;
  /** The date tile in grey, tinted only while the event needs an answer (chat, Explore and video links). */
  quietDate?: boolean;
  /** Your answer as a three-way control under the card (Going, Maybe, Can't go); leave out for no RSVP here. */
  rsvp?: EventRsvp;
  /** Layout hook from the caller (a width), never a colour. */
  className?: string;
  /** Extra pills or actions after the details. */
  children?: ReactNode;
}

/** The answers, in the order the schedule offers them. */
export const rsvpAnswers: ReadonlyArray<readonly [string, string]> = [
  ["going", "Going"],
  ["maybe", "Maybe"],
  ["notGoing", "Can't go"],
];

export interface EventRsvp {
  /** The saved answer: "going", "maybe", "notGoing" or none. */
  value?: string;
  /** Told the answer picked; the owner decides what picking the saved one again means. */
  onChange: (status: string) => void;
  disabled?: boolean;
  /** Other words for the three answers (a tournament's "Attending"), by status. */
  labels?: Record<string, string>;
  /** Answers so far per status, shown after each label. */
  counts?: Record<string, number>;
  /** The event detail's size: 48 px buttons in a 56 px track. */
  large?: boolean;
}

/** Going / Maybe / Can't go as one segmented control: 44 px buttons in a 48 px track, each pressed or not. */
export function RsvpChoice({ value, onChange, disabled, labels, counts, large = false }: EventRsvp) {
  return (
    <div className={`ui-rsvp${large ? " ui-rsvp-large" : ""}`} role="group" aria-label="Your answer">
      {rsvpAnswers.map(([status, label]) => (
        <button key={status} type="button" disabled={disabled} aria-pressed={value === status} onClick={() => onChange(status)}>
          {labels?.[status] ?? label}
          {counts ? <span className="ui-rsvp-count"> · {counts[status] ?? 0}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function EventCard({
  startsAt,
  title,
  meta,
  detail,
  answer,
  type,
  needsRsvp = false,
  cancelled = false,
  recurring = false,
  href,
  selected = false,
  scroll,
  dateStyle = "badge",
  quietDate = false,
  rsvp,
  className,
  children,
}: EventCardProps) {
  const body = (
    <>
      {dateStyle === "calendar" ? <CalendarBlock startsAt={startsAt} size="small" /> : <DateBadge startsAt={startsAt} />}
      <span className="ui-event-body">
        <b className="ui-event-title">{title}</b>
        {meta ? <small className="ui-event-meta">{meta}</small> : null}
        {detail ? <small className="ui-event-meta">{detail}</small> : null}
      </span>
    </>
  );
  return (
    <article
      className={`ui-event${cancelled ? " ui-event-cancelled" : ""}${selected ? " ui-event-selected" : ""}${quietDate ? " ui-event-quiet" : ""}${quietDate && needsRsvp ? " ui-event-needs" : ""}${className ? ` ${className}` : ""}`} data-cancelled={cancelled || undefined}>
      {href ? (
        <Link className="ui-event-main" href={href} scroll={scroll} aria-current={selected ? "true" : undefined}>
          {body}
        </Link>
      ) : (
        <div className="ui-event-main">{body}</div>
      )}
      <span className="ui-event-pills">
        {cancelled ? (
          <StatusPill tone="error" icon="alert">
            Cancelled
          </StatusPill>
        ) : (
          <RsvpPill answer={answer} type={type} needs={needsRsvp} />
        )}
        {recurring ? <StatusPill tone="neutral">Repeats</StatusPill> : null}
        {children}
      </span>
      {rsvp ? <RsvpChoice {...rsvp} /> : null}
    </article>
  );
}

export { NeedsPill };
