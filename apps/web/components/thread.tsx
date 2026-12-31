"use client";
// The pieces of a chat thread drawn as the app draws them: day dividers, and
// for team rooms and groups each run's photo and name line.
import Link from "next/link";
import { usePerson } from "@/lib/people";
import { clockTime, dayLabel, feedStamp, type Placed } from "@/lib/threadRuns";
import { Avatar } from "./Avatar";
import "./thread.css";

const profileHref = (uid: string) => `/players/${encodeURIComponent(uid)}`;

/** [uid]'s photo, or their initials when there is none or it can't be read. */
export function PersonFace({ uid, name, size }: { uid: string | undefined; name?: string; size: number }) {
  const person = usePerson(uid);
  return <Avatar name={person?.name || name} url={person?.photoUrl || undefined} size={size} />;
}

/** The photo beside a run, opening their profile (the name beside it does too, for keyboards). */
export function AuthorFace({ uid, name }: { uid: string | undefined; name?: string }) {
  const face = <PersonFace uid={uid} name={name} size={36} />;
  if (!uid) return face;
  return (
    <Link href={profileHref(uid)} className="author-face" tabIndex={-1} aria-hidden="true">
      {face}
    </Link>
  );
}

/** Name (in [color], a role's), @username and time over the first message of a run. */
export function AuthorLine({ uid, name, color, iso, children }: { uid: string | undefined; name: string; color?: string | null; iso?: string; children?: React.ReactNode }) {
  const person = usePerson(uid);
  const style = color ? { color } : undefined;
  return (
    <p className="message-meta">
      {uid ? (
        <Link href={profileHref(uid)} className="author-name" style={style}>
          <b style={style}>{name}</b>
        </Link>
      ) : (
        <b style={style}>{name}</b>
      )}
      {person?.username && <span className="author-handle">@{person.username}</span>}
      {iso && <time dateTime={iso}>{feedStamp(iso)}</time>}
      {children}
    </p>
  );
}

/** What goes over a message: its day, or (one-to-one) the time after a quiet spell. */
export function ThreadBreak({ place, iso, times }: { place: Placed; iso?: string; times?: boolean }) {
  if (!iso) return null;
  if (place.newDay)
    return (
      <p className="day-divider">
        <span>{dayLabel(iso)}</span>
      </p>
    );
  if (times && place.gap)
    return (
      <p className="time-label">
        <time dateTime={iso}>{clockTime(iso)}</time>
      </p>
    );
  return null;
}
