"use client";
import { scrollBehavior } from "@/lib/motion";
import { type CalendarEvent, type CalendarEventsResponse, calendarWindowDays, type MeHome, type PostPage, type PublicPost } from "@stall10/shared";
import type { User } from "firebase/auth";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { newPostBox, onHomeRefresh } from "@/lib/homeRefresh";
import { callApi, problem, sessionRefused } from "@/lib/client";
import { loadHidden } from "@/lib/calendar";
import { type ComingUpEntry, comingUp, comingUpLimit } from "@/lib/comingUp";
import { startOfToday } from "@/lib/dates";
import { type Audience, Composer } from "./Composer";
import { LocalTime } from "./LocalTime";
import { LearnPromo, PickupCard } from "./HomeCards";
import { PostCard } from "./PostCard";
import { UsernameStep } from "./UsernameStep";
import { ForYouFeed, TeamsFeed } from "./home/ForYou";
import { NeedsYou } from "./home/NeedsYou";
import { TeamStrip } from "./home/TeamStrip";
import { FeedPager } from "./home/useInfiniteFeed";
import { TeamInvites } from "./TeamInvites";
import { canOn } from "./tournaments/useTournament";
import { TournamentDayCard } from "./tournaments/TournamentDayCard";
import { useTournamentDays } from "./tournaments/useTournamentDays";
import { useMyTeams } from "./useMyTeams";
import { needsRsvp } from "./RsvpPill";
import "./member.css";
import { EventCard } from "./ui/EventCard";
import { SegmentedTabs } from "./ui/SegmentedTabs";
import { SummaryTiles } from "./ui/SummaryTiles";
import { ErrorNote } from "@/components/StatusViews";
import { isCurrentMember, readCache, removeCache, writeCache } from "@/lib/swrCache";

/**
 * The feed's tabs, as the app's Home: the member's teams first (the
 * default), then what they follow (once For you: people, teams and
 * communities they follow, and their teams), then everyone's posts (once
 * Community).
 */
export type Tab = "teams" | "following" | "everyone";
const tabs: Array<[Tab, string]> = [
  ["teams", "Your teams"],
  ["following", "Following"],
  ["everyone", "Everyone"],
];
/** The default tab, which the address leaves out. */
const defaultTab: Tab = "teams";
/** Old `?tab=` names, from links made before the tabs were renamed. */
const oldTabs: Record<string, Tab> = { foryou: "following", community: "everyone" };

/** The tab a `?tab=` value names (old names too); the default for none or an unknown one. */
export function parseTab(value: string | null | undefined): Tab {
  if (value === "teams" || value === "following" || value === "everyone") return value;
  return (value && oldTabs[value]) || defaultTab;
}

/** The tab in the URL (?tab=), so it's linkable and survives a reload. */
function tabFromUrl(): Tab {
  if (typeof window === "undefined") return defaultTab;
  return parseTab(new URLSearchParams(window.location.search).get("tab"));
}
/** What Home saves per member (lib/swrCache): the read behind the page and the personal calendar events. */
type SavedHome = { home: MeHome; personal: CalendarEvent[] };
const homeCache = "home";
type Feed = { posts: PublicPost[]; next: number | null; busy: boolean; error: boolean };
const emptyFeed: Feed = { posts: [], next: null, busy: false, error: false };

/** "Good morning, Sam", by the member's clock once in the browser. */
function useGreeting(first: string) {
  const [hello, setHello] = useState("");
  useEffect(() => {
    const h = new Date().getHours();
    setHello(h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");
  }, []);
  if (!hello) return first ? `Welcome back, ${first}` : "Welcome back";
  return first ? `${hello}, ${first}` : hello;
}

/** The teams the member may post on from Home: those they manage (the app's postableTeams), by name. */
function useAudiences(uid: string): Audience[] {
  const teams = useMyTeams(uid);
  return (teams.data ?? [])
    .filter((t) => canOn(t, uid, "manageTeam"))
    .map((t) => ({ id: t.id, name: t.name ?? "Team", privateGroup: (t.kind ?? "team") !== "team" && t.requiresApproval === true }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * A signed-in member's home, like a social feed: a greeting, their teams
 * in a strip (where the sidebar doesn't list them), then the feed (their
 * teams' posts, what they follow, or everyone's) under the composer (to
 * Everyone or a team they run), loading as it scrolls. Beside it: invitations, join requests waiting on them, what's
 * coming up and one promo; on phones the invitations and next event come
 * above the feed.
 */
export function Dashboard({ user }: { user: User }) {
  const [home, setHome] = useState<MeHome | null>(null);
  // The person's own and shared calendars' events, for Coming up (empty when that read fails: the team events still show).
  const [personal, setPersonal] = useState<CalendarEvent[]>([]);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>(defaultTab);
  const [older, setOlder] = useState<Feed>(emptyFeed);
  const [community, setCommunity] = useState<Feed | null>(null);
  const audiences = useAudiences(user.uid);
  const tournamentDays = useTournamentDays(user.uid);

  // Only the newest read, for the member still signed in and on this page, may change anything: a late answer is dropped.
  const loadSeq = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const current = () => mounted.current && seq === loadSeq.current && isCurrentMember(user.uid);
    setError("");
    try {
      // Both are waited for, so Coming up is complete when Home first shows and nothing jumps in later.
      const [h, mine] = await Promise.all([callApi<MeHome>(user, "/v1/me/home"), readPersonalEvents(user)]);
      if (!current()) return;
      setPersonal(mine);
      setHome(h);
      setOlder({ ...emptyFeed, next: h.feed.next });
      writeCache(user.uid, homeCache, { home: h, personal: mine } satisfies SavedHome);
    } catch (e) {
      if (!current()) return;
      // The session was refused (revoked or disabled): the saved Home is dropped, not shown on.
      if (sessionRefused(e)) {
        removeCache(user.uid, homeCache);
        setHome(null);
        setPersonal([]);
        setOlder(emptyFeed);
      }
      setError(problem(e, "Couldn't load your home. Try again."));
    }
  }, [user]);

  const loadCommunity = useCallback(
    async (before?: number) => {
      setCommunity((c) => ({ ...(c ?? emptyFeed), busy: true, error: false }));
      try {
        const page = await callApi<PostPage>(user, before ? `/v1/feed?before=${before}` : "/v1/feed");
        setCommunity((c) => ({
          posts: before ? [...(c?.posts ?? []), ...page.posts.filter((p) => !c?.posts.some((x) => x.id === p.id))] : page.posts,
          next: page.next,
          busy: false,
          error: false,
        }));
      } catch {
        setCommunity((c) => ({ ...(c ?? emptyFeed), busy: false, error: true }));
      }
    },
    [user],
  );

  // This member's last Home, saved in this browser, shows at once (read after mounting, so nothing mismatches); the read above then replaces it.
  useEffect(() => {
    const saved = readCache<SavedHome>(user.uid, homeCache);
    if (!saved?.home?.feed || !Array.isArray(saved.personal)) return;
    setHome((h) => h ?? saved.home);
    setPersonal((p) => (p.length ? p : saved.personal));
    setOlder((o) => (o.next === null && o.posts.length === 0 ? { ...emptyFeed, next: saved.home.feed.next } : o));
  }, [user.uid]);

  useEffect(() => {
    void load();
  }, [load]);

  const communityLoaded = community !== null;
  // Home clicked again: back to the top, with the newest posts.
  useEffect(
    () =>
      onHomeRefresh(() => {
        window.scrollTo({ top: 0, behavior: scrollBehavior() });
        void load();
        if (communityLoaded) void loadCommunity();
      }),
    [load, loadCommunity, communityLoaded],
  );

  // "Create a post" from another page lands here with #compose.
  useEffect(() => {
    if (!home || window.location.hash !== "#compose") return;
    const box = document.querySelector<HTMLTextAreaElement>(newPostBox);
    box?.scrollIntoView({ block: "center" });
    box?.focus({ preventScroll: true });
    history.replaceState(null, "", window.location.pathname + window.location.search); // Drops #compose, keeps ?tab=.
  }, [home]);

  function pickTab(t: Tab, push = true) {
    setTab(t);
    if (t === "everyone" && !community) void loadCommunity();
    if (push) {
      const url = new URL(window.location.href);
      if (t === defaultTab) url.searchParams.delete("tab");
      else url.searchParams.set("tab", t);
      history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  }

  // Open the tab the URL names (an old name is rewritten to the new one).
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("tab");
    const t = tabFromUrl();
    if (t !== defaultTab) pickTab(t, raw !== t);
    else if (raw) pickTab(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on load.
  }, []);

  async function loadOlder() {
    if (older.next === null || older.busy) return;
    setOlder((o) => ({ ...o, busy: true, error: false }));
    try {
      const h = await callApi<MeHome>(user, `/v1/me/home?before=${older.next}`);
      setOlder((o) => ({ ...o, posts: [...o.posts, ...h.feed.posts], next: h.feed.next, busy: false }));
    } catch {
      setOlder((o) => ({ ...o, busy: false, error: true }));
    }
  }

  // A failed refresh keeps the saved Home on screen; the error page is for when there is nothing to show.
  if (error && !home) {
    return (
      <div className="page">
        <div className="card">
          <ErrorNote>{error}</ErrorNote>
          <button className="btn btn-small" type="button" onClick={() => void load()}>
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!home) return <div className="page dash-loading" aria-busy="true">Loading your home…</div>;

  const { profile, teams } = home;
  // The soonest events across the whole schedule; the cards are cut to the limit, a tournament-day card counting as one.
  const events = comingUp(home.events, personal, Date.now(), loadHidden());
  const shownEvents = events.slice(0, Math.max(0, comingUpLimit - tournamentDays.length));
  const following = [...home.feed.posts, ...older.posts];
  const shown: Feed = community ?? { ...emptyFeed, busy: true };
  const first = (user.displayName || profile.name || "").trim().split(/\s+/)[0] ?? "";

  return (
    <div className="page huddle">
      <div className="huddle-main">
        <Greeting first={first} />

        <SummaryTiles
          label="Your week"
          items={[
            { id: "teams", label: teams.length === 1 ? "Team" : "Teams", value: teams.length, href: "/teams" },
            { id: "upcoming", label: "Upcoming", value: events.length, href: "/schedule" },
            { id: "answer", label: "To answer", value: events.filter((e) => e.kind === "team" && needsRsvp(e.event.rsvp, e.startsAt, e.endsAt)).length, href: "/schedule" },
          ]}
        />

        {profile.needsUsername && (
          <div id="username">
            <UsernameStep user={user} onDone={() => void load()} />
          </div>
        )}

        {/* Phones and tablets, where the sidebar's team list is hidden. */}
        <TeamStrip uid={user.uid} />

        {/* Phones: what needs an answer or is next, before the feed. */}
        <div className="huddle-phone">
          <TeamInvites />
          {/* On a tournament day the card takes the next event's place. */}
          {tournamentDays.map((d) => (
            <TournamentDayCard key={`${d.teamId}/${d.tournamentId}`} day={d} />
          ))}
          {shownEvents.length > 0 && (
            <section className="home-upcoming" aria-labelledby="home-upcoming-title">
              <div className="home-upcoming-head">
                <h2 id="home-upcoming-title">Coming up</h2>
                <Link className="see-all" href="/schedule">
                  View all
                </Link>
              </div>
              <div className="home-upcoming-list">
                {shownEvents.map((e) => (
                  <UpcomingEvent key={e.key} entry={e} />
                ))}
              </div>
            </section>
          )}
        </div>

        {/* What's the member's to do: join requests on groups they approve for. */}
        <NeedsYou uid={user.uid} />

        <SegmentedTabs
          variant="underline"
          className="feed-tabs"
          label="Feed"
          items={tabs.map(([id, label]) => ({ id, label }))}
          value={tab}
          onChange={(t) => pickTab(t as Tab)}
          tabId={(t) => `feed-tab-${t}`}
          panelId={(t) => `feed-panel-${t}`}
        />

        {/* As in the app: post from Your teams and Following, not Everyone. */}
        {tab !== "everyone" && (
          <div className="card composer-card">
            <Composer
              audiences={audiences}
              onSaved={() => {
                void load();
                if (community) void loadCommunity();
              }}
            />
          </div>
        )}

        <div role="tabpanel" id={`feed-panel-${tab}`} aria-labelledby={`feed-tab-${tab}`} className="feed-panel">
          {tab === "following" && (
            <ForYouFeed
              uid={user.uid}
              users={{ posts: following, next: older.next, loadMore: loadOlder, busy: older.busy, error: older.error }}
              needsUsername={profile.needsUsername}
              onCommunity={() => pickTab("everyone")}
            />
          )}
          {tab === "teams" && <TeamsFeed uid={user.uid} needsUsername={profile.needsUsername} />}
          {tab === "everyone" &&
            (shown.posts.length === 0 ? (
              shown.busy ? (
                <p className="empty" aria-busy="true">
                  Loading posts…
                </p>
              ) : shown.error ? (
                <p className="post-error">Couldn&apos;t load posts. Try again.</p>
              ) : (
                <div className="card">
                  <p className="muted small">No posts yet.</p>
                </div>
              )
            ) : (
              <>
                <div className="stack">
                  {shown.posts.map((p) => (
                    <PostCard key={p.id} post={p} />
                  ))}
                </div>
                <FeedPager
                  hasMore={shown.next !== null}
                  busy={shown.busy}
                  error={shown.error}
                  count={shown.posts.length}
                  loadMore={() => loadCommunity(shown.next ?? undefined)}
                />
              </>
            ))}
        </div>
      </div>

      <aside className="huddle-side" aria-label="For you">
        <div className="huddle-side-invites">
          <TeamInvites />
        </div>
        {/* Phones show these above the feed (.huddle-phone). */}
        {tournamentDays.length > 0 && (
          <div className="huddle-side-days">
            {tournamentDays.map((d) => (
              <TournamentDayCard key={`${d.teamId}/${d.tournamentId}`} day={d} />
            ))}
          </div>
        )}

        <section className="home-upcoming" aria-labelledby="home-upcoming-side">
          <div className="home-upcoming-head">
            <h2 id="home-upcoming-side">Upcoming events</h2>
            <Link className="see-all" href="/schedule">
              View all
            </Link>
          </div>
          {events.length === 0 ? (
            <p className="muted small">Nothing scheduled.</p>
          ) : (
            shownEvents.length > 0 && (
              <div className="home-upcoming-list">
                {shownEvents.map((e) => (
                  <UpcomingEvent key={e.key} entry={e} />
                ))}
              </div>
            )
          )}
        </section>

        {/* One promo, last: pickup for someone without a team yet, else Learn. */}
        {teams.length === 0 ? <PickupCard /> : <LearnPromo />}
      </aside>
    </div>
  );
}

/** The page's heading: one line, "Good evening, Sam", and today's date beside it. */
function Greeting({ first }: { first: string }) {
  const text = useGreeting(first);
  const [today, setToday] = useState("");
  useEffect(() => setToday(new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })), []);
  return (
    <div className="huddle-head">
      <h1 className="huddle-greeting">{text}</h1>
      {/* Always there (a space until the date is set after mounting), so the line does not push the page down. */}
      <span className="huddle-date">{today || " "}</span>
    </div>
  );
}

/** The person's own and shared calendars' events from now on (the Schedule page's read); none when it fails. */
async function readPersonalEvents(user: User): Promise<CalendarEvent[]> {
  try {
    const from = startOfToday().getTime() - 86_400_000;
    const qs = new URLSearchParams({ from: new Date(from).toISOString(), to: new Date(from + calendarWindowDays * 86_400_000).toISOString() });
    return (await callApi<CalendarEventsResponse>(user, `/v1/me/calendar-events?${qs}`)).events;
  } catch {
    return [];
  }
}

/** One of the member's upcoming events as the shared event card: date, title, when, where and which team (or Personal), and their RSVP. */
function UpcomingEvent({ entry }: { entry: ComingUpEntry }) {
  if (entry.kind === "calendar") {
    const e = entry.event;
    return (
      <EventCard
        startsAt={e.startsAt}
        title={e.title || "Event"}
        href="/schedule"
        meta={
          <>
            <LocalTime iso={e.startsAt} style="dateTime" />
            {e.location ? ` · ${e.location}` : ""} · Personal
          </>
        }
      />
    );
  }
  const e = entry.event;
  return (
    <EventCard
      startsAt={e.startsAt}
      title={e.title || "Event"}
      href={`/teams/${encodeURIComponent(e.teamId)}/schedule?event=${encodeURIComponent(e.id)}`}
      meta={
        <>
          <LocalTime iso={e.startsAt} style="dateTime" />
          {e.location ? ` · ${e.location}` : ""} · {e.teamName}
        </>
      }
      answer={e.rsvp}
      needsRsvp={needsRsvp(e.rsvp, e.startsAt, e.endsAt)}
    />
  );
}
