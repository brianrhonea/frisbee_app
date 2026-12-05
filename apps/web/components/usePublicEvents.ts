"use client";
import type { EventsPage } from "@stall10/shared";
import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { getPublicApi } from "@/lib/client";
import { publicScope, readCache, writeCache } from "@/lib/swrCache";
import { useAuth } from "./AuthProvider";

// One `/v1/public/events` read for every part of the page that lists
// upcoming events (Events itself and the right column's Upcoming card),
// reused for a minute. Public: visitors read it without a token, members
// with theirs (so they're limited by uid, not IP).
const fresh = 60_000;
let cached: { who: string; at: number; page: Promise<EventsPage> } | null = null;

function load(user: User | null): Promise<EventsPage> {
  const who = user?.uid ?? "";
  if (cached && cached.who === who && Date.now() - cached.at < fresh) return cached.page;
  const page = getPublicApi<EventsPage>(user, "/v1/public/events");
  const entry = { who, at: Date.now(), page };
  cached = entry;
  // A failure isn't kept: the next view asks again.
  page.catch(() => {
    if (cached === entry) cached = null;
  });
  return page;
}

const cacheName = "events";
const dayMs = 24 * 60 * 60 * 1000;

/** When an event or tournament is over, or null when it has no usable time (then it is kept). */
function endOf(end: string | undefined, start: string | undefined, endIsDate: boolean): number | null {
  const t = Date.parse((end ?? start) ?? "");
  if (Number.isNaN(t)) return null;
  // A tournament's endsOn is a day: it runs to the end of that day.
  return end && endIsDate ? t + dayMs : t;
}

/** A saved page, without what has since ended (a game that is over is not "upcoming", however old the copy; as the app's cachedEvents). */
export function stillUpcoming(page: EventsPage, now = Date.now()): EventsPage {
  const keep = (end: number | null) => end === null || end > now;
  return {
    ...page,
    events: (page.events ?? []).filter((e) => keep(endOf(e.endsAt, e.startsAt, false))),
    tournaments: (page.tournaments ?? []).filter((t) => keep(endOf(t.endsOn, t.startsAt, true))),
  };
}

/**
 * Upcoming public events and tournaments, for members and visitors alike:
 * undefined while loading, null if it failed.
 *
 * Stale-while-revalidate: after mounting, the last good answer saved in
 * this browser (public scope: it doesn't depend on who asks) shows at
 * once, then the fresh read replaces it. If the read fails the saved
 * answer stays. Pass `useCache: false` where the server already rendered
 * a fresher list.
 */
export function usePublicEvents({ useCache = true }: { useCache?: boolean } = {}): EventsPage | null | undefined {
  const { user } = useAuth();
  const [page, setPage] = useState<EventsPage | null | undefined>(undefined);
  // Read after mounting, so the first client render matches the server's.
  useEffect(() => {
    if (!useCache) return;
    const saved = readCache<EventsPage>(publicScope, cacheName);
    if (saved) setPage((p) => p ?? stillUpcoming(saved));
  }, [useCache]);
  useEffect(() => {
    // Still finding out whether someone's signed in.
    if (user === undefined) return;
    let live = true;
    load(user).then(
      (p) => {
        if (!live) return;
        setPage(p);
        if (useCache) writeCache(publicScope, cacheName, p);
      },
      // A failure keeps what's showing (the saved answer), else says it failed.
      () => live && setPage((cur) => cur ?? null),
    );
    return () => {
      live = false;
    };
  }, [user, useCache]);
  return page;
}
