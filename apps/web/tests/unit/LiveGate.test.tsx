import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Tournament dashboard G1 (the app mirrors these in explore, home and tournament_days): nothing shows LIVE
// before the event's first game. A "live" event before it shows its date (Scheduled) and sits in Coming up;
// from the first game it shows Live and sits in Live now. An older event without firstGameAt uses the start
// of its first day (startsOn). The rule is @stall10/shared's isTournamentLive; these pin the website's use of it.

let auth: { user: { uid: string } | null | undefined } = { user: null };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: null }), useChangeSignal: () => 0 }));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("@/components/usePublicEvents", () => ({ usePublicEvents: () => undefined }));
vi.mock("@/components/tournaments/useTournamentSpots", () => ({ useTournamentSpots: () => new Map() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/explore", useSearchParams: () => new URLSearchParams() }));

import { TournamentCard } from "@/components/tournaments/TournamentLists";
import { Discover } from "@/components/explore/Explore";
import { canKeepLiveScore } from "@/components/tournaments/useLiveScores";

const first = "2027-01-09T15:00:00.000Z";
const card = (over: Record<string, unknown> = {}) =>
  ({
    id: "t1",
    name: "Winter Open",
    hostName: "Host",
    hostOfficial: false,
    kind: "tournament",
    entryType: "teams",
    teamEntry: false,
    divisions: [],
    visibility: "public",
    startsOn: "2027-01-09T05:00:00.000Z",
    endsOn: null,
    location: "Park",
    status: "live",
    firstGameAt: first,
    bidFee: null,
    ...over,
  }) as never;

beforeEach(() => {
  auth = { user: null };
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("live display gating: tournament cards", () => {
  it("before first game a live event shows Scheduled, not Live", () => {
    vi.setSystemTime(new Date("2027-01-09T14:59:00.000Z"));
    render(<TournamentCard t={card()} />);
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
    expect(screen.queryByText("Live")).toBeNull();
    // The date is on the card.
    expect(screen.getByText(/Jan (8|9), 2027/)).toBeInTheDocument();
  });

  it("at first game a live event shows Live", () => {
    vi.setSystemTime(new Date(first));
    render(<TournamentCard t={card()} />);
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.queryByText("Scheduled")).toBeNull();
  });

  it("legacy event without firstGameAt falls back to startsOn", () => {
    vi.setSystemTime(new Date("2027-01-09T04:59:00.000Z"));
    const { unmount } = render(<TournamentCard t={card({ firstGameAt: undefined })} />);
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
    unmount();
    vi.setSystemTime(new Date("2027-01-09T05:00:00.000Z"));
    render(<TournamentCard t={card({ firstGameAt: undefined })} />);
    expect(screen.getByText("Live")).toBeInTheDocument();
  });

  it("other statuses show as they are before the first game", () => {
    vi.setSystemTime(new Date("2027-01-09T14:00:00.000Z"));
    render(<TournamentCard t={card({ status: "registration" })} />);
    expect(screen.getByText("Registration open")).toBeInTheDocument();
  });
});

describe("live display gating: Discover Live now", () => {
  const liveNow = () => screen.queryByRole("heading", { name: "Live now" });

  it("before first game the event is under Coming up, not Live now", () => {
    vi.setSystemTime(new Date("2027-01-09T14:59:00.000Z"));
    render(<Discover initialQuery="" initialFilter={null} tournaments={[card()]} events={null} />);
    expect(liveNow()).toBeNull();
    const coming = screen.getByRole("region", { name: "Coming up" });
    expect(within(coming).getByText("Winter Open")).toBeInTheDocument();
    expect(within(coming).getByText("Scheduled")).toBeInTheDocument();
  });

  it("at first game the event is under Live now", () => {
    vi.setSystemTime(new Date(first));
    render(<Discover initialQuery="" initialFilter={null} tournaments={[card()]} events={null} />);
    const live = liveNow();
    expect(live).not.toBeNull();
    expect(within(live!.closest("section")!).getByText("Winter Open")).toBeInTheDocument();
  });

  it("legacy event without firstGameAt is live from startsOn", () => {
    vi.setSystemTime(new Date("2027-01-09T04:00:00.000Z"));
    const { unmount } = render(<Discover initialQuery="" initialFilter={null} tournaments={[card({ firstGameAt: undefined })]} events={null} />);
    expect(liveNow()).toBeNull();
    unmount();
    vi.setSystemTime(new Date("2027-01-09T06:00:00.000Z"));
    render(<Discover initialQuery="" initialFilter={null} tournaments={[card({ firstGameAt: undefined })]} events={null} />);
    expect(liveNow()).not.toBeNull();
  });
});

describe("live display gating: keeping a score", () => {
  const g = { id: "g1", order: 0, stage: "pool", round: 1, label: "", pool: "A", field: 1, startsAt: null, teamA: "a", teamB: "b", sourceA: null, sourceB: null, status: "scheduled", scoreA: null, scoreB: null, report: null, ifNeeded: false } as never;
  const base = { signedIn: true, status: "live", manager: true, captainOf: new Set<string>(), g };

  it("a game without a time takes a score from the event's first game, not before", () => {
    const fallbackStart = new Date(first);
    expect(canKeepLiveScore({ ...base, now: fallbackStart.getTime() - 1000, fallbackStart })).toBe(false);
    expect(canKeepLiveScore({ ...base, now: fallbackStart.getTime(), fallbackStart })).toBe(true);
  });

  it("without a fallback a game with no time takes none", () => {
    expect(canKeepLiveScore({ ...base, now: Date.parse(first) })).toBe(false);
  });
});
