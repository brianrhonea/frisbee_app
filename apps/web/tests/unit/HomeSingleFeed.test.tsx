import { render, screen, waitFor } from "@testing-library/react";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Home has one feed (owner, 2026-12-09): no tabs, the composer always, an old ?tab= dropped, and a link on to the community at the end.

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: (_u: unknown, path: string) => {
      if (path.startsWith("/v1/me/calendar-events")) return Promise.resolve({ events: [] });
      if (path.startsWith("/v1/me/home")) return Promise.resolve({ profile: { uid: "me", name: "Sam", needsUsername: false }, teams: [], events: [], feed: { posts: [], next: null } });
      return Promise.resolve({});
    },
  };
});
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("@/components/tournaments/useTournamentDays", () => ({ useTournamentDays: () => [] }));
vi.mock("@/components/tournaments/TournamentDayCard", () => ({ TournamentDayCard: () => null }));
vi.mock("@/components/TeamInvites", () => ({ TeamInvites: () => null }));
vi.mock("@/components/UsernameStep", () => ({ UsernameStep: () => null }));
vi.mock("@/components/Composer", () => ({ Composer: () => <div data-testid="composer" /> }));
vi.mock("@/components/home/NeedsYou", () => ({ NeedsYou: () => null }));
vi.mock("@/components/home/TeamStrip", () => ({ TeamStrip: () => null }));
vi.mock("@/components/HomeCards", () => ({ LearnPromo: () => null, PickupCard: () => null }));
vi.mock("@/components/home/ForYou", () => ({ ForYouFeed: () => <div data-testid="feed" /> }));
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => ({ currentUser: { uid: "me" } }) }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: () => () => {} }));

import { Dashboard } from "@/components/Dashboard";

const user = { uid: "me", displayName: "Sam Rivers" } as User;

beforeEach(() => {
  localStorage.clear();
  replace.mockClear();
  window.history.replaceState(null, "", "/");
});

describe("Home without tabs", () => {
  it("shows one feed and the composer, and no tab bar", async () => {
    render(<Dashboard user={user} />);
    await screen.findByTestId("feed");
    expect(screen.getByTestId("composer")).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    for (const name of ["Your teams", "Following", "Everyone"]) expect(screen.queryByText(name)).toBeNull();
    expect(screen.getAllByTestId("feed")).toHaveLength(1);
  });

  it.each(["teams", "following", "everyone", "foryou", "community", "nonsense"])("drops ?tab=%s with router.replace", async (tab) => {
    window.history.replaceState(null, "", `/?tab=${tab}`);
    render(<Dashboard user={user} />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("keeps the other parts of the address", async () => {
    window.history.replaceState(null, "", "/?a=1&tab=everyone#compose");
    render(<Dashboard user={user} />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/?a=1#compose"));
  });

  it("leaves an address without ?tab= alone", async () => {
    render(<Dashboard user={user} />);
    await screen.findByTestId("feed");
    expect(replace).not.toHaveBeenCalled();
  });
});
