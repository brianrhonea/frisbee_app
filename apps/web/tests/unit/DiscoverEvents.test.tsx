import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Discover's upcoming events are the app's two plain cards, with no calendar. Synthetic data, no network.
let auth: { user: { uid: string } | null } = { user: null };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: null }), useChangeSignal: () => 0 }));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("@/components/usePublicEvents", () => ({ usePublicEvents: ({ useCache }: { useCache: boolean }) => (useCache ? null : undefined) }));
vi.mock("@/components/tournaments/useTournamentSpots", () => ({ useTournamentSpots: () => new Map() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/explore", useSearchParams: () => new URLSearchParams() }));

import { Discover } from "@/components/explore/Explore";

const events = {
  events: [
    { id: "e2", teamId: "t2", teamName: "Lakeside", title: "Open practice", type: "practice", startsAt: "2099-03-03T18:00:00.000Z" },
    { id: "e1", teamId: "t1", teamName: "Dallas Pickup", title: "Sunday pickup", type: "pickup", startsAt: "2099-03-01T18:00:00.000Z" },
  ],
  tournaments: [{ groupId: "t1", tournamentId: "g1", name: "Club night cup", startsAt: "2099-03-02T18:00:00.000Z" }],
} as never;
const show = (only: string | null, e: unknown = events) => render(<Discover initialQuery="" initialFilter={only as never} tournaments={[]} events={e as never} />);
const region = (name: string) => screen.queryByRole("region", { name });

describe("Discover's upcoming events", () => {
  for (const user of [null, { uid: "me" }]) {
    it(`${user ? "a member" : "a visitor"} sees two plain cards, soonest first, and no calendar`, () => {
      auth = { user };
      show(null);
      expect(within(region("Coming up")!).getByRole("link", { name: "See all" })).toHaveAttribute("href", "/tournaments");
      const text = region("Team events")!.textContent!;
      expect(text.indexOf("Sunday pickup")).toBeGreaterThanOrEqual(0);
      expect(text.indexOf("Club night cup")).toBeGreaterThan(text.indexOf("Sunday pickup"));
      expect(text.indexOf("Open practice")).toBeGreaterThan(text.indexOf("Club night cup"));
      expect(region("Calendar")).toBeNull();
      expect(screen.queryByRole("link", { name: "Your schedule" })).toBeNull();
    });
  }

  it("Pickup shows pickup games only; Tournaments shows no team events; Teams shows neither", () => {
    auth = { user: null };
    const { unmount } = show("pickup");
    expect(region("Coming up")).toBeNull();
    expect(within(region("Pickup games")!).getByText("Sunday pickup")).toBeInTheDocument();
    expect(screen.queryByText("Open practice")).toBeNull();
    expect(screen.queryByText("Club night cup")).toBeNull();
    unmount();
    const t = show("tournaments");
    expect(region("Coming up")).not.toBeNull();
    expect(region("Team events")).toBeNull();
    t.unmount();
    show("teams");
    expect(region("Coming up")).toBeNull();
    expect(region("Team events")).toBeNull();
  });

  it("says when there is nothing, and when it couldn't load", () => {
    auth = { user: null };
    const { unmount } = show(null, { events: [], tournaments: [] });
    expect(within(region("Team events")!).getByText("Nothing coming up.")).toBeInTheDocument();
    unmount();
    show(null, null);
    expect(within(region("Team events")!).getByText(/Couldn't load events/)).toBeInTheDocument();
  });
});
