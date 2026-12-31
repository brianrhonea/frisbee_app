import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Home's feed states: loading is a status, a failure is the shared ErrorState with Try again.

let homeAnswer: () => Promise<unknown>;
const homeCalls: string[] = [];
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: (_u: unknown, path: string) => {
      if (path.startsWith("/v1/me/calendar-events")) return Promise.resolve({ events: [] });
      if (path.startsWith("/v1/me/suggested")) return Promise.resolve({ items: [] });
      if (path.startsWith("/v1/me/home")) return (homeCalls.push(path), homeAnswer());
      return Promise.resolve({});
    },
  };
});
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("@/components/tournaments/useTournamentDays", () => ({ useTournamentDays: () => [] }));
vi.mock("@/components/tournaments/TournamentDayCard", () => ({ TournamentDayCard: () => null }));
vi.mock("@/components/TeamInvites", () => ({ TeamInvites: () => null }));
vi.mock("@/components/UsernameStep", () => ({ UsernameStep: () => null }));
vi.mock("@/components/Composer", () => ({ Composer: () => null }));
vi.mock("@/components/home/NeedsYou", () => ({ NeedsYou: () => null }));
vi.mock("@/components/home/TeamStrip", () => ({ TeamStrip: () => null }));
vi.mock("@/components/HomeCards", () => ({ LearnPromo: () => null, PickupCard: () => null }));
vi.mock("@/components/home/ForYou", () => ({ ForYouFeed: () => null }));
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => ({ currentUser: { uid: "me" } }) }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: () => () => {} }));

import { Dashboard } from "@/components/Dashboard";

const user = { uid: "me", displayName: "Sam Rivers" } as User;
const good = { profile: { uid: "me", name: "Sam", needsUsername: false }, teams: [], events: [], feed: { posts: [], next: null } };

beforeEach(() => {
  localStorage.clear();
  homeCalls.length = 0;
  window.history.replaceState(null, "", "/");
});

describe("Home states", () => {
  it("loading is announced as a status", () => {
    homeAnswer = () => new Promise(() => {});
    render(<Dashboard user={user} />);
    const s = screen.getByRole("status");
    expect(s).toHaveTextContent("Loading your home…");
    expect(s).toHaveAttribute("aria-busy", "true");
  });

  it("a failed read is the shared ErrorState with a Try again that reads again", async () => {
    let n = 0;
    homeAnswer = () => (++n === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(good));
    render(<Dashboard user={user} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("ui-error");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(homeCalls).toHaveLength(2);
  });
});
