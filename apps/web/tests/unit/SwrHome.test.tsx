import { act, render, screen, waitFor } from "@testing-library/react";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readCache, writeCache } from "@/lib/swrCache";

// Home shows this member's last saved Home at once, then replaces it; a failed refresh keeps it.

type Deferred = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
let waiting: Deferred[] = [];
const authCallbacks: Array<(u: User | null) => void> = [];

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: (_u: unknown, path: string) => {
      if (path.startsWith("/v1/me/calendar-events")) return Promise.resolve({ events: [] });
      if (path.startsWith("/v1/me/home"))
        return new Promise((resolve, reject) => {
          waiting.push({ resolve, reject });
        });
      return Promise.resolve({ posts: [], next: null });
    },
  };
});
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
vi.mock("@/components/home/ForYou", () => ({ ForYouFeed: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
const authState = vi.hoisted(() => ({ currentUser: { uid: "me" } as { uid: string } | null }));
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => authState }));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_a: unknown, cb: (u: User | null) => void) => {
    authCallbacks.push(cb);
    return () => {};
  },
}));

import { Dashboard } from "@/components/Dashboard";
import { AuthProvider } from "@/components/AuthProvider";

const user = { uid: "me", displayName: "Sam Rivers" } as User;
const home = (name: string) => ({
  profile: { uid: "me", name, needsUsername: false },
  teams: [{ id: "t1", name: "Ring" }],
  events: [],
  feed: { posts: [], next: null },
});

beforeEach(() => {
  localStorage.clear();
  waiting = [];
  authCallbacks.length = 0;
  authState.currentUser = { uid: "me" };
});

describe("Home saved copy", () => {
  it("renders the saved Home before the network answers, then the fresh one, and saves it", async () => {
    writeCache("me", "home", { home: home("Savedname"), personal: [] });
    render(<Dashboard user={{ ...user, displayName: "" } as User} />);
    await waitFor(() => expect(screen.getByText(/Savedname/)).toBeInTheDocument());
    await waitFor(() => expect(waiting.length).toBe(1));
    await act(async () => waiting[0].resolve(home("Freshname")));
    await waitFor(() => expect(screen.getByText(/Freshname/)).toBeInTheDocument());
    expect(readCache<{ home: ReturnType<typeof home> }>("me", "home")!.home.profile.name).toBe("Freshname");
  });

  it("keeps the saved Home when the refresh fails (no error page)", async () => {
    writeCache("me", "home", { home: home("Savedname"), personal: [] });
    render(<Dashboard user={{ ...user, displayName: "" } as User} />);
    await screen.findByText(/Savedname/);
    await waitFor(() => expect(waiting.length).toBe(1));
    await act(async () => waiting[0].reject(new Error("down")));
    expect(screen.getByText(/Savedname/)).toBeInTheDocument();
    expect(screen.queryByText("Try again")).toBeNull();
  });

  it("shows the error page when the refresh fails and nothing is saved", async () => {
    render(<Dashboard user={user} />);
    await waitFor(() => expect(waiting.length).toBe(1));
    await act(async () => waiting[0].reject(new Error("down")));
    expect(await screen.findByText("Try again")).toBeInTheDocument();
  });

  it("another member's saved Home is never shown", async () => {
    writeCache("someone-else", "home", { home: home("Othername"), personal: [] });
    render(<Dashboard user={user} />);
    await waitFor(() => expect(waiting.length).toBe(1));
    expect(screen.queryByText(/Othername/)).toBeNull();
  });

  it("ignores a saved Home of the wrong shape", async () => {
    writeCache("me", "home", { home: { nope: true }, personal: 3 });
    render(<Dashboard user={user} />);
    await waitFor(() => expect(waiting.length).toBe(1));
    expect(screen.getByText(/Loading your home/)).toBeInTheDocument();
  });
});

describe("AuthProvider clears saved answers", () => {
  it("on sign-out, and when another member signs in; public answers stay", async () => {
    writeCache("me", "home", "a");
    writeCache("other", "home", "b");
    writeCache("public", "events", "c");
    render(
      <AuthProvider>
        <i />
      </AuthProvider>,
    );
    await waitFor(() => expect(authCallbacks.length).toBe(1));
    await act(async () => authCallbacks[0](user));
    expect(readCache("me", "home")).toBe("a");
    expect(readCache("other", "home")).toBeNull();
    await act(async () => authCallbacks[0](null));
    expect(readCache("me", "home")).toBeNull();
    expect(readCache("public", "events")).toBe("c");
  });
});
