import { render, screen, waitFor, within } from "@testing-library/react";
import type { User } from "firebase/auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent, MyEvent } from "@stall10/shared";

// Home's Coming up (owner-approved 2026-12-03): the 3 soonest events across the whole schedule (team events
// from /v1/me/home plus the person's calendars), by start time, as the app's.

let home: unknown;
let calendarEvents: CalendarEvent[] | "fail";
let days: unknown[] = [];
const requested: string[] = [];

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: async (_u: unknown, path: string) => {
      requested.push(path);
      if (path.startsWith("/v1/me/home")) return home;
      if (path.startsWith("/v1/me/calendar-events")) {
        if (calendarEvents === "fail") throw new Error("down");
        return { events: calendarEvents };
      }
      return { posts: [], next: null };
    },
  };
});
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("@/components/tournaments/useTournamentDays", () => ({ useTournamentDays: () => days }));
vi.mock("@/components/tournaments/TournamentDayCard", () => ({
  TournamentDayCard: ({ day }: { day: { tournamentId: string } }) => <div data-testid="day-card">{day.tournamentId}</div>,
}));
vi.mock("@/components/TeamInvites", () => ({ TeamInvites: () => null }));
vi.mock("@/components/UsernameStep", () => ({ UsernameStep: () => null }));
vi.mock("@/components/Composer", () => ({ Composer: () => null }));
vi.mock("@/components/PostCard", () => ({ PostCard: () => null }));
vi.mock("@/components/HomeCards", () => ({ LearnPromo: () => null, PickupCard: () => null }));
vi.mock("@/components/home/ForYou", () => ({ ForYouFeed: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/components/home/NeedsYou", () => ({ NeedsYou: () => null }));
vi.mock("@/components/home/TeamStrip", () => ({ TeamStrip: () => null }));
vi.mock("@/components/home/useInfiniteFeed", () => ({ FeedPager: () => null }));

import { Dashboard } from "@/components/Dashboard";
import { comingUp } from "@/lib/comingUp";

// Friday 2026-12-04, noon.
const now = new Date(2026, 11, 4, 12);
const at = (m: number, d: number, h = 18) => new Date(2026, m, d, h).toISOString();
const user = { uid: "me", displayName: "Sam Rivers" } as User;

const team = (id: string, title: string, startsAt: string, extra: Partial<MyEvent> = {}): MyEvent => ({
  id,
  teamId: "t1",
  teamName: "Ring",
  title,
  startsAt,
  ...extra,
});
const mine = (id: string, title: string, startsAt: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  calendarId: "c1",
  title,
  type: "workout",
  startsAt,
  endsAt: null,
  location: "",
  ...extra,
});
const makeHome = (events: MyEvent[]) => ({
  profile: { uid: "me", name: "Sam Rivers", needsUsername: false },
  teams: [{ id: "t1", name: "Ring" }],
  events,
  feed: { posts: [], next: null },
});

const phone = () => document.querySelector<HTMLElement>(".huddle-phone")!;
const side = () => document.querySelector<HTMLElement>(".huddle-side")!;
const titles = (root: HTMLElement) => [...root.querySelectorAll(".home-upcoming-list .ui-event")].map((c) => c.querySelector("b, .ui-event-title, h3")?.textContent ?? c.textContent);
const tile = (label: string) => screen.getByText(label).closest("a")!;

async function open() {
  render(<Dashboard user={user} />);
  await waitFor(() => expect(document.querySelector(".huddle")).toBeInTheDocument());
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  localStorage.clear();
  requested.length = 0;
  days = [];
  calendarEvents = [];
});
afterEach(() => vi.useRealTimers());

describe("comingUp (pure)", () => {
  it("is strictly by start time across teams and calendars, with the id as the tie-break", () => {
    const out = comingUp(
      [team("b", "Team B", at(11, 8)), team("a2", "Team A2", at(11, 9))],
      [mine("a", "Mine A", at(11, 8)), mine("c", "Mine C", at(11, 7))],
      now.getTime(),
    );
    expect(out.map((x) => x.id)).toEqual(["c", "a", "b", "a2"]);
  });

  it("drops what has ended, a hidden calendar's events, and shows an event with no end for two hours", () => {
    const out = comingUp(
      [team("over", "Over", at(11, 4, 8), { endsAt: at(11, 4, 10) }), team("now", "Under way", at(11, 4, 11))],
      [mine("gone", "Gone", at(11, 4, 9), { endsAt: at(11, 4, 11) }), mine("hid", "Hidden", at(11, 7), { calendarId: "hidden" }), mine("ok", "Ok", at(11, 7))],
      now.getTime(),
      ["hidden"],
    );
    expect(out.map((x) => x.id)).toEqual(["now", "ok"]);
  });

  it("shows an event once, whichever list has it", () => {
    const out = comingUp([team("x", "Shared", at(11, 8))], [mine("x", "Shared", at(11, 8)), mine("x", "Shared", at(11, 8))], now.getTime());
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("team");
  });
});

describe("Home Coming up", () => {
  it("the owner's case: a team game on Jan 17 and personal events on Dec 7, 8 and 9 shows Dec 7, 8 and 9", async () => {
    home = makeHome([team("game", "Team game", new Date(2027, 0, 17, 14).toISOString())]);
    calendarEvents = [mine("p9", "Personal 9", at(11, 9)), mine("p7", "Personal 7", at(11, 7)), mine("p8", "Personal 8", at(11, 8))];
    await open();
    for (const root of [phone(), side()]) {
      const cards = within(root).getAllByRole("link");
      const list = root.querySelector(".home-upcoming-list")!;
      expect([...list.querySelectorAll(".ui-event")].map((c) => /Personal (\d)/.exec(c.textContent ?? "")?.[1])).toEqual(["7", "8", "9"]);
      expect(list.textContent).not.toContain("Team game");
      expect(cards.length).toBeGreaterThan(0);
    }
    expect(requested.some((p) => p.startsWith("/v1/me/calendar-events?from="))).toBe(true);
  });

  it("a team event that is nearest comes first", async () => {
    home = makeHome([team("g", "Scrimmage", at(11, 6)), team("later", "Later game", at(11, 20))]);
    calendarEvents = [mine("p", "Gym", at(11, 7)), mine("q", "Run", at(11, 5))];
    await open();
    const list = phone().querySelector(".home-upcoming-list")!;
    expect([...list.querySelectorAll(".ui-event")].map((c) => /Run|Scrimmage|Gym|Later game/.exec(c.textContent ?? "")?.[0])).toEqual(["Run", "Scrimmage", "Gym"]);
  });

  it("shows at most 3 cards, on phones and in the side panel", async () => {
    home = makeHome([team("a", "T1", at(11, 5)), team("b", "T2", at(11, 6))]);
    calendarEvents = [mine("c", "P1", at(11, 7)), mine("d", "P2", at(11, 8)), mine("e", "P3", at(11, 9))];
    await open();
    expect(phone().querySelectorAll(".home-upcoming-list .ui-event")).toHaveLength(3);
    expect(side().querySelectorAll(".home-upcoming-list .ui-event")).toHaveLength(3);
  });

  it("a tournament-day card takes the first spot and the cards total 3", async () => {
    days = [{ teamId: "t1", tournamentId: "tour1" }];
    home = makeHome([team("a", "T1", at(11, 5))]);
    calendarEvents = [mine("c", "P1", at(11, 6)), mine("d", "P2", at(11, 7)), mine("e", "P3", at(11, 8))];
    await open();
    const root = phone();
    expect(within(root).getAllByTestId("day-card")).toHaveLength(1);
    expect(root.querySelectorAll(".home-upcoming-list .ui-event")).toHaveLength(2);
    // The tournament-day card comes before the list.
    expect(root.querySelector("[data-testid=day-card]")!.compareDocumentPosition(root.querySelector(".home-upcoming")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a failed personal read still shows the team events", async () => {
    home = makeHome([team("a", "Scrimmage", at(11, 6))]);
    calendarEvents = "fail";
    await open();
    expect(phone().querySelector(".home-upcoming-list")!.textContent).toContain("Scrimmage");
    expect(phone().querySelectorAll(".home-upcoming-list .ui-event")).toHaveLength(1);
  });

  it("with nothing scheduled the side panel says so and the phone shows no section", async () => {
    home = makeHome([]);
    await open();
    expect(side().textContent).toContain("Nothing scheduled.");
    expect(phone().querySelector(".home-upcoming")).toBeNull();
  });

  it("Upcoming counts every event still to come and To answer the team ones awaiting an answer", async () => {
    home = makeHome([team("a", "T1", at(11, 5)), team("b", "T2", at(11, 6), { rsvp: "going" })]);
    calendarEvents = [mine("c", "P1", at(11, 7)), mine("d", "P2", at(11, 8)), mine("e", "P3", at(11, 9))];
    await open();
    expect(tile("Upcoming")).toHaveTextContent("5");
    expect(tile("To answer")).toHaveTextContent("1");
  });
});
