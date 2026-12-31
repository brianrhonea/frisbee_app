import { act, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publicScope, readCache, writeCache } from "@/lib/swrCache";

let authUser: User | null | undefined = null;
let pending: { resolve: (v: unknown) => void; reject: (e: unknown) => void } | null = null;
let calls = 0;

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock("@/lib/client", () => ({
  getPublicApi: () => {
    calls++;
    return new Promise((resolve, reject) => {
      pending = { resolve, reject };
    });
  },
}));

const eventsPage = (name: string) => ({ events: [{ id: name }], tournaments: [] }) as never;

beforeEach(() => {
  localStorage.clear();
  pending = null;
  calls = 0;
  authUser = null;
  vi.resetModules();
});

async function eventsProbe(opts?: { useCache?: boolean }) {
  const { usePublicEvents } = await import("@/components/usePublicEvents");
  function Probe() {
    const p = usePublicEvents(opts);
    return <p data-testid="out">{p === undefined ? "loading" : p === null ? "failed" : p.events.map((e) => (e as { id: string }).id).join(",")}</p>;
  }
  return Probe;
}

describe("usePublicEvents (stale-while-revalidate)", () => {
  it("renders the saved list before the network answers, then replaces it and saves the new one", async () => {
    writeCache(publicScope, "events", eventsPage("old"));
    const Probe = await eventsProbe();
    render(<Probe />);
    expect(await screen.findByText("old")).toBeInTheDocument();
    expect(calls).toBe(1);
    await act(async () => pending!.resolve(eventsPage("new")));
    expect(screen.getByTestId("out").textContent).toBe("new");
    expect((readCache(publicScope, "events") as { events: { id: string }[] }).events[0].id).toBe("new");
  });

  it("keeps the saved list when the refresh fails; says failed when there is none", async () => {
    writeCache(publicScope, "events", eventsPage("old"));
    const Probe = await eventsProbe();
    const a = render(<Probe />);
    await screen.findByText("old");
    await act(async () => pending!.reject(new Error("down")));
    expect(screen.getByTestId("out").textContent).toBe("old");
    a.unmount();
    localStorage.clear();
    vi.resetModules();
    const Probe2 = await eventsProbe();
    render(<Probe2 />);
    await act(async () => pending!.reject(new Error("down")));
    expect(screen.getByTestId("out").textContent).toBe("failed");
  });

  it("does not use the saved list when told the server already has a fresher one", async () => {
    writeCache(publicScope, "events", eventsPage("old"));
    const Probe = await eventsProbe({ useCache: false });
    render(<Probe />);
    await Promise.resolve();
    expect(screen.getByTestId("out").textContent).toBe("loading");
    await act(async () => pending!.resolve(eventsPage("new")));
    expect(readCache<{ events: { id: string }[] }>(publicScope, "events")!.events[0].id).toBe("old");
  });

  it("server render ignores storage (no hydration mismatch)", async () => {
    writeCache(publicScope, "events", eventsPage("old"));
    const Probe = await eventsProbe();
    expect(renderToString(<Probe />)).toContain("loading");
  });
});

describe("useTournamentSpots (stale-while-revalidate)", () => {
  async function probe() {
    const { useTournamentSpots } = await import("@/components/tournaments/useTournamentSpots");
    return function Probe() {
      const m = useTournamentSpots();
      return <p data-testid="out">{[...m.keys()].join(",") || "none"}</p>;
    };
  }
  const spots = { left: 2 } as never;

  it("shows saved spots for a member first, then the fresh ones; a failure keeps them", async () => {
    authUser = { uid: "u1" } as User;
    writeCache(publicScope, "tournament-spots", [["old", spots]]);
    const Probe = await probe();
    render(<Probe />);
    expect(await screen.findByText("old")).toBeInTheDocument();
    await act(async () => pending!.resolve({ tournaments: [{ id: "new", spots }] }));
    await waitFor(() => expect(screen.getByTestId("out").textContent).toBe("new"));
    expect(readCache<unknown[]>(publicScope, "tournament-spots")).toHaveLength(1);
  });

  it("keeps saved spots when the read fails, and shows none to a visitor", async () => {
    writeCache(publicScope, "tournament-spots", [["old", spots]]);
    authUser = { uid: "u1" } as User;
    const Probe = await probe();
    const a = render(<Probe />);
    await screen.findByText("old");
    await act(async () => pending!.reject(new Error("x")));
    expect(screen.getByTestId("out").textContent).toBe("old");
    a.unmount();
    authUser = null;
    vi.resetModules();
    const P2 = await probe();
    render(<P2 />);
    expect(screen.getByTestId("out").textContent).toBe("none");
  });
});
