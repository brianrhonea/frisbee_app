import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Members no longer have a "Learn to play" sidebar entry; Discover's "Jump in" card links to /learn instead. Synthetic data, no network.

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: null }), useChangeSignal: () => 0 }));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("@/components/usePublicEvents", () => ({ usePublicEvents: () => undefined }));
vi.mock("@/components/tournaments/useTournamentSpots", () => ({ useTournamentSpots: () => new Map() }));
vi.mock("@/components/CreateTeam", () => ({ JoinWithCode: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/explore", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: () => new Promise(() => {}), getPublicApi: () => new Promise(() => {}) };
});

import { Discover } from "@/components/explore/Explore";

beforeEach(() => vi.clearAllMocks());

describe("Discover", () => {
  it("has a Learn to play card in Jump in that links to /learn", () => {
    render(<Discover initialQuery="" initialFilter={null} tournaments={[]} events={null} />);
    const link = screen.getByRole("link", { name: /Learn to play/ });
    expect(link).toHaveAttribute("href", "/learn");
  });
});
