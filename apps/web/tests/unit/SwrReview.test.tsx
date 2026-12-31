import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { EventsPage } from "@stall10/shared";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client";
import { readCache, writeCache } from "@/lib/swrCache";

// Review fixes for the saved-copy speed work:
// W-1 a read finishing after sign-out saves nothing; W-2 a late answer for one member never shows for
// another; W-3 a refused session (401/403) drops the saved copy; D1 a saved events page drops what is over.

type Deferred = { uid: string; path: string; resolve: (v: unknown) => void; reject: (e: unknown) => void };
let waiting: Deferred[] = [];
const homeReads = () => waiting.filter((w) => w.path.startsWith("/v1/me/home"));
const eventReads = () => waiting.filter((w) => w.path.includes("calendar-events"));
const swrKeys = () => Object.keys(localStorage).filter((k) => k.startsWith("hylite.swr.v1:"));

// Home's own personal-events read answers at once; Schedule's calendar-events read is the one held back.
const mode = vi.hoisted(() => ({ home: false }));
const authState = vi.hoisted(() => ({
  currentUser: { uid: "a" } as { uid: string } | null,
  user: { uid: "a", displayName: "" } as { uid: string; displayName: string } | null,
}));

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: authState.user }) }));
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => authState }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    getPublicApi: () => new Promise(() => {}),
    callApi: (u: { uid: string }, path: string) => {
      if (path.includes("calendar-events") && mode.home) return Promise.resolve({ events: [] });
      if (path.startsWith("/v1/me/home") || path.includes("calendar-events"))
        return new Promise((resolve, reject) => {
          waiting.push({ uid: u.uid, path, resolve, reject });
        });
      if (path.includes("calendar-invites")) return Promise.resolve({ invites: [] });
      if (path.includes("/v1/me/calendars")) return Promise.resolve({ calendars: [cal] });
      return Promise.resolve({ posts: [], next: null });
    },
  };
});
vi.mock("@/lib/live", () => ({
  useChangeSignal: () => 0,
  useLiveDoc: () => ({ data: null, error: null }),
  useLiveQueries: () => ({ data: [] }),
}));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("@/components/tournaments/useTournamentDays", () => ({ useTournamentDays: () => [] }));
vi.mock("@/components/tournaments/TournamentDayCard", () => ({ TournamentDayCard: () => null }));
vi.mock("@/components/TeamInvites", () => ({ TeamInvites: () => null }));
vi.mock("@/components/UsernameStep", () => ({ UsernameStep: () => null }));
vi.mock("@/components/Composer", () => ({ Composer: () => null }));
vi.mock("@/components/PostCard", () => ({ PostCard: () => null }));
vi.mock("@/components/home/NeedsYou", () => ({ NeedsYou: () => null }));
vi.mock("@/components/home/TeamStrip", () => ({ TeamStrip: () => null }));
vi.mock("@/components/home/useInfiniteFeed", () => ({ FeedPager: () => null }));
vi.mock("@/components/HomeCards", () => ({ LearnPromo: () => null, PickupCard: () => null }));
vi.mock("@/components/home/ForYou", () => ({ ForYouFeed: () => null, TeamsFeed: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { HomeGate } from "@/components/HomeGate";
import { Schedule } from "@/components/Schedule";
import { stillUpcoming, usePublicEvents } from "@/components/usePublicEvents";

const asUser = (uid: string) => {
  authState.currentUser = { uid };
  authState.user = { uid, displayName: "" };
};
const home = (name: string, uid = "a") => ({
  profile: { uid, name, needsUsername: false },
  teams: [{ id: "t1", name: "Ring" }],
  events: [],
  feed: { posts: [], next: null },
});
const cal = { id: "c1", name: "Mine", color: "indigo", owner: { uid: "a", name: "Me" }, role: "owner", isDefault: true };
const ev = (title: string) => ({
  id: `e-${title}`,
  calendarId: "c1",
  title,
  type: "other",
  startsAt: new Date(2026, 11, 3, 18).toISOString(),
  endsAt: null,
  location: "",
});
const loaded = (title: string) => ({ calendars: [cal], invites: [], events: [ev(title)] });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 2, 12) });
  mode.home = false;
  localStorage.clear();
  waiting = [];
  asUser("a");
});

describe("W-1 nothing is saved after sign-out", () => {
  it("Home: a read finishing after sign-out leaves no member key", async () => {
    mode.home = true;
    render(<HomeGate>{null}</HomeGate>);
    await waitFor(() => expect(homeReads().length).toBe(1));
    authState.currentUser = null; // signed out while the read is in flight
    await act(async () => homeReads()[0].resolve(home("Aname")));
    expect(swrKeys()).toEqual([]);
    expect(screen.queryByText(/Aname/)).toBeNull();
  });

  it("Schedule: a read finishing after sign-out leaves no member key", async () => {
    render(<Schedule />);
    await waitFor(() => expect(eventReads().length).toBeGreaterThan(0));
    authState.currentUser = null;
    await act(async () => {
      for (const w of eventReads()) w.resolve({ events: [ev("Agame")] });
    });
    expect(swrKeys()).toEqual([]);
    expect(screen.queryByText("Agame")).toBeNull();
  });

  it("writeCache refuses a member who is not the signed-in one, but keeps public answers", () => {
    writeCache("someone-else", "home", { x: 1 });
    expect(swrKeys()).toEqual([]);
    authState.currentUser = null;
    writeCache("a", "home", { x: 1 });
    writeCache("public", "events", { x: 2 });
    expect(swrKeys()).toEqual(["hylite.swr.v1:public:events"]);
  });
});

describe("W-2 a late answer for one member never reaches another", () => {
  it("Home: A then B, A answers last", async () => {
    mode.home = true;
    const { rerender } = render(<HomeGate>{null}</HomeGate>);
    await waitFor(() => expect(homeReads().length).toBe(1));
    asUser("b");
    rerender(<HomeGate>{null}</HomeGate>);
    await waitFor(() => expect(homeReads().length).toBe(2));
    const [ra, rb] = homeReads();
    expect([ra.uid, rb.uid]).toEqual(["a", "b"]);
    await act(async () => rb.resolve(home("Bname", "b")));
    await screen.findByText(/Bname/);
    await act(async () => ra.resolve(home("Aname", "a")));
    expect(screen.queryByText(/Aname/)).toBeNull();
    expect(screen.getByText(/Bname/)).toBeInTheDocument();
    expect(readCache("a", "home")).toBeNull();
    expect(readCache("b", "home")).not.toBeNull();
  });

  it("Schedule: A then B, A answers last", async () => {
    const { rerender } = render(<Schedule />);
    await waitFor(() => expect(eventReads().length).toBeGreaterThan(0));
    const aReads = [...eventReads()];
    asUser("b");
    rerender(<Schedule />);
    await waitFor(() => expect(eventReads().some((w) => w.uid === "b")).toBe(true));
    await act(async () => {
      for (const w of eventReads().filter((r) => r.uid === "b")) w.resolve({ events: [ev("Bgame")] });
    });
    await screen.findByText("Bgame");
    await act(async () => {
      for (const w of aReads) w.resolve({ events: [ev("Agame")] });
    });
    expect(screen.queryByText("Agame")).toBeNull();
    expect(screen.getByText("Bgame")).toBeInTheDocument();
    expect(readCache("a", "schedule-list")).toBeNull();
  });
});

describe("W-3 a refused session drops the saved copy", () => {
  it.each([401, 403])("Home: %i removes the saved Home and shows the error state", async (status) => {
    writeCache("a", "home", { home: home("Savedname"), personal: [] });
    mode.home = true;
    render(<HomeGate>{null}</HomeGate>);
    await screen.findByText(/Savedname/);
    await waitFor(() => expect(homeReads().length).toBe(1));
    await act(async () => homeReads()[0].reject(new ApiError("Not allowed", status)));
    expect(await screen.findByText("Try again")).toBeInTheDocument();
    expect(screen.queryByText(/Savedname/)).toBeNull();
    expect(readCache("a", "home")).toBeNull();
  });

  it("Home: a 403 account_incomplete (finish your account) is not a refused session", async () => {
    writeCache("a", "home", { home: home("Savedname"), personal: [] });
    mode.home = true;
    render(<HomeGate>{null}</HomeGate>);
    await screen.findByText(/Savedname/);
    await waitFor(() => expect(homeReads().length).toBe(1));
    await act(async () => homeReads()[0].reject(new ApiError("Finish", 403, "account_incomplete")));
    expect(screen.getByText(/Savedname/)).toBeInTheDocument();
    expect(readCache("a", "home")).not.toBeNull();
  });

  it("Schedule: 401 removes the saved List and does not show it", async () => {
    writeCache("a", "schedule-list", loaded("Savedgame"));
    render(<Schedule />);
    await screen.findByText("Savedgame");
    await waitFor(() => expect(eventReads().length).toBeGreaterThan(0));
    await act(async () => {
      for (const w of eventReads()) w.reject(new ApiError("Sign in again", 401));
    });
    await waitFor(() => expect(screen.queryByText("Savedgame")).toBeNull());
    expect(readCache("a", "schedule-list")).toBeNull();
  });
});

describe("D1 a saved events page drops what is over", () => {
  const now = new Date(2026, 11, 4, 12).getTime();
  const iso = (d: number, h = 12) => new Date(2026, 11, d, h).toISOString();
  const page = {
    events: [
      { id: "over-start", teamId: "t", teamName: "T", title: "Overstart", startsAt: iso(1) },
      { id: "over-end", teamId: "t", teamName: "T", title: "Overend", startsAt: iso(1), endsAt: iso(3) },
      { id: "running", teamId: "t", teamName: "T", title: "Running", startsAt: iso(3), endsAt: iso(5) },
      { id: "later", teamId: "t", teamName: "T", title: "Later", startsAt: iso(9) },
      { id: "untimed", teamId: "t", teamName: "T", title: "Untimed" },
    ],
    tournaments: [
      { id: "t-over", name: "Tover", startsAt: iso(1), endsOn: "2026-12-03" },
      { id: "t-today", name: "Ttoday", startsAt: iso(2), endsOn: "2026-12-04" },
      { id: "t-later", name: "Tlater", startsAt: iso(12) },
      { id: "t-over-nostart-end", name: "Tstart", startsAt: iso(2) },
    ],
  } as unknown as EventsPage;

  it("stillUpcoming keeps current and future items and items without a usable time", () => {
    const out = stillUpcoming(page, now);
    expect(out.events.map((e) => e.id)).toEqual(["running", "later", "untimed"]);
    expect(out.tournaments.map((t) => t.id)).toEqual(["t-today", "t-later"]);
  });

  it("usePublicEvents shows the saved page without events already over", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now });
    writeCache("public", "events", page);
    const { result } = renderHook(() => usePublicEvents());
    await waitFor(() => expect(result.current).toBeTruthy());
    expect(result.current!.events.map((e) => e.id)).toEqual(["running", "later", "untimed"]);
    expect(result.current!.tournaments.map((t) => t.id)).toEqual(["t-today", "t-later"]);
  });
});
