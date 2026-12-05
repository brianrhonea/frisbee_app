import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readCache, writeCache } from "@/lib/swrCache";

// Schedule List shows this member's last saved List at once, then replaces it; a failed refresh keeps it;
// another member's saved List is never shown; a month read is not saved.

type Deferred = { path: string; resolve: (v: unknown) => void; reject: (e: unknown) => void };
let waiting: Deferred[] = [];
const eventsReads = () => waiting.filter((w) => w.path.includes("calendar-events"));

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: (_u: unknown, path: string) =>
      new Promise((resolve, reject) => {
        waiting.push({ path, resolve, reject });
      }),
  };
});
vi.mock("@/lib/live", () => ({
  useChangeSignal: () => 0,
  useLiveDoc: () => ({ data: null, error: null }),
  useLiveQueries: () => ({ data: [] }),
}));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/schedule",
  useSearchParams: () => new URLSearchParams(),
}));

import { Schedule } from "@/components/Schedule";

const cal = { id: "c1", name: "Mine", color: "indigo", owner: { uid: "me", name: "Me" }, role: "owner", isDefault: true };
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

async function answer(title: string) {
  await act(async () => {
    for (const w of waiting) {
      if (w.path.includes("calendar-events")) w.resolve({ events: [ev(title)] });
      else if (w.path.includes("calendar-invites")) w.resolve({ invites: [] });
      else w.resolve({ calendars: [cal] });
    }
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 2, 12) });
  localStorage.clear();
  waiting = [];
});
afterEach(() => vi.useRealTimers());

describe("Schedule List saved copy", () => {
  it("shows the saved List before the network answers, then the fresh one, and saves it", async () => {
    writeCache("me", "schedule-list", loaded("Savedgame"));
    render(<Schedule />);
    expect(await screen.findByText("Savedgame")).toBeInTheDocument();
    await waitFor(() => expect(eventsReads().length).toBeGreaterThan(0));
    await answer("Freshgame");
    expect(await screen.findByText("Freshgame")).toBeInTheDocument();
    expect(screen.queryByText("Savedgame")).toBeNull();
    expect(readCache<ReturnType<typeof loaded>>("me", "schedule-list")!.events[0].title).toBe("Freshgame");
  });

  it("keeps the saved List when the refresh fails, and does not overwrite the saved copy", async () => {
    writeCache("me", "schedule-list", loaded("Savedgame"));
    render(<Schedule />);
    await screen.findByText("Savedgame");
    await waitFor(() => expect(eventsReads().length).toBeGreaterThan(0));
    await act(async () => {
      for (const w of waiting) w.reject(new Error("down"));
    });
    expect(screen.getByText("Savedgame")).toBeInTheDocument();
    expect(readCache<ReturnType<typeof loaded>>("me", "schedule-list")!.events[0].title).toBe("Savedgame");
  });

  it("never shows another member's saved List", async () => {
    writeCache("someone-else", "schedule-list", loaded("Othergame"));
    render(<Schedule />);
    await waitFor(() => expect(eventsReads().length).toBeGreaterThan(0));
    expect(screen.queryByText("Othergame")).toBeNull();
  });

  it("ignores a saved List of the wrong shape and one older than 7 days", async () => {
    writeCache("me", "schedule-list", { calendars: 1, invites: [], events: [] });
    writeCache("me", "schedule-list", loaded("Oldgame"), Date.now() - 8 * 24 * 60 * 60 * 1000);
    render(<Schedule />);
    await waitFor(() => expect(eventsReads().length).toBeGreaterThan(0));
    expect(screen.queryByText("Oldgame")).toBeNull();
    expect(readCache("me", "schedule-list")).toBeNull();
  });

  it("does not save a month's read as the List", async () => {
    localStorage.setItem("stall10.schedule.view", "month");
    render(<Schedule />);
    await waitFor(() => expect(eventsReads().length).toBeGreaterThan(0));
    await answer("Monthgame");
    await screen.findByText("Monthgame");
    expect(readCache("me", "schedule-list")).toBeNull();
  });
});
