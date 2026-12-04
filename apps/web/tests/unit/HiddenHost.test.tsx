import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Hidden official host (API 0.62.0): when an event's hostHidden is true, every place the website shows the host
// shows hostName and the verified badge as plain text, with no link to a team page. A signed-in viewer still reads the host team doc (its members are the managers);
// a refusal reads as "not a manager", quietly.
// Ordinary and visible official hosts stay links.

const paths: Array<string | null> = [];
let authUser: { uid: string } | null = { uid: "u1" };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock("@/lib/live", () => ({
  useLiveDoc: (path: string | null) => {
    paths.push(path);
    return { data: null, error: null };
  },
  useLiveQuery: (path: string | null) => {
    paths.push(path);
    return { data: [{ id: "p1", body: "News" }], error: null };
  },
  useChangeSignal: () => 0,
}));
vi.mock("@/components/team/TeamPostCard", () => ({ TeamPostCard: () => <div data-testid="post" /> }));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("@/components/tournaments/useTournamentSpots", () => ({ useTournamentSpots: () => new Map() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
const getPublicOrNull = vi.fn();
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<object>("@/lib/api")), getPublicOrNull: (...a: unknown[]) => getPublicOrNull(...a) }));

import { renderHook } from "@testing-library/react";
import * as liveModule from "@/lib/live";
import { AlsoOnHostPage, HostName } from "@/components/tournaments/HostLink";
import { TournamentCard } from "@/components/tournaments/TournamentLists";
import { PublicNews } from "@/components/tournaments/VisitorParts";
import { TournamentNews } from "@/components/tournaments/TournamentNews";
import { useTournament } from "@/components/tournaments/useTournament";
import { loadTournamentNews } from "@/lib/tournamentPage";

const ordinary = { hostId: "team1", hostName: "River FC", hostOfficial: false };
const visibleOfficial = { hostId: "team2", hostName: "Hylite Ultimate", hostOfficial: true };
const hidden = { hostId: "org1", hostName: "Hylite Ultimate", hostOfficial: true, hostHidden: true };

beforeEach(() => {
  paths.length = 0;
  authUser = { uid: "u1" };
  getPublicOrNull.mockReset();
});

describe("HostName", () => {
  it("links an ordinary host to its team page", () => {
    render(<HostName host={ordinary} />);
    expect(screen.getByRole("link", { name: "River FC" })).toHaveAttribute("href", "/teams/team1");
  });
  it("links a visible official host and adds no badge of its own", () => {
    render(<HostName host={visibleOfficial} />);
    expect(screen.getByRole("link", { name: "Hylite Ultimate" })).toHaveAttribute("href", "/teams/team2");
    expect(screen.queryByText(/verified/i)).toBeNull();
  });
  it("shows a hidden official host as plain text with the verified badge", () => {
    render(<HostName host={hidden} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(/Hylite Ultimate/)).toBeInTheDocument();
    expect(screen.getByText(/Hylite verified/)).toBeInTheDocument();
  });
  it("shows a hidden host without the badge when it is not official", () => {
    render(<HostName host={{ ...hidden, hostOfficial: false }} />);
    expect(screen.queryByText(/verified/i)).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("AlsoOnHostPage", () => {
  it("points an ordinary host's news at its page", () => {
    render(<AlsoOnHostPage host={ordinary} />);
    expect(screen.getByRole("link", { name: /River FC's page/ })).toHaveAttribute("href", "/teams/team1");
  });
  it("renders nothing for a hidden host", () => {
    const { container } = render(<AlsoOnHostPage host={hidden} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the event list card", () => {
  const card = (over: Record<string, unknown>) =>
    ({
      id: "t1", name: "Winter Open", hostName: "Host", hostOfficial: false, kind: "tournament", entryType: "teams", teamEntry: false,
      divisions: [], visibility: "public", startsOn: "2027-01-09T05:00:00.000Z", endsOn: null, location: "Park", status: "registration", bidFee: null,
      ...over,
    }) as never;
  it("shows a hidden host's name and badge as text; the only link is the event", () => {
    render(<TournamentCard t={card({ hostName: "Hylite Ultimate", hostOfficial: true, hostHidden: true })} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/tournaments/t1");
    expect(screen.getByText(/Hylite verified/)).toBeInTheDocument();
    expect(screen.getByText(/Hylite Ultimate/)).toBeInTheDocument();
  });
  it("an ordinary host's card still links only to the event", () => {
    render(<TournamentCard t={card({})} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText(/verified/i)).toBeNull();
  });
});

describe("news tabs", () => {
  const state = (host: object) => ({ t: { ...host, status: "registration" }, id: "ev1", publicNews: [{ id: "p1" }], host: null, uid: "u1" }) as never;
  it("a visitor's News tab links an ordinary host and not a hidden one", () => {
    const { unmount } = render(<PublicNews s={state(ordinary)} />);
    expect(screen.getByRole("link", { name: /River FC's page/ })).toBeInTheDocument();
    unmount();
    render(<PublicNews s={state(hidden)} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("a member's News tab links an ordinary host and not a hidden one", () => {
    const { unmount } = render(<TournamentNews s={state(ordinary)} />);
    expect(screen.getByRole("link", { name: /River FC's page/ })).toBeInTheDocument();
    unmount();
    render(<TournamentNews s={state(hidden)} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("reading the host team", () => {
  it("useTournament reads the host team doc for an ordinary host", async () => {
    const live = await import("@/lib/live");
    const spy = vi.spyOn(live, "useLiveDoc").mockImplementation(((path: string | null) => {
      paths.push(path);
      return { data: path === "tournaments/ev1" ? { hostId: "team1", hostName: "River FC" } : null, error: null };
    }) as never);
    renderHook(() => useTournament("ev1"));
    expect(paths).toContain("teams/team1");
    spy.mockRestore();
  });
  const hostDoc = (result: { data: unknown; error: string | null; denied?: boolean }) =>
    vi.spyOn(liveModule, "useLiveDoc").mockImplementation(((path: string | null) => {
      paths.push(path);
      return path === "tournaments/ev1" ? { data: hidden, error: null } : path === "teams/org1" ? result : { data: undefined, error: null };
    }) as never);
  it("a member (staff) of a hidden host reads the team doc and is the manager", () => {
    const spy = hostDoc({ data: { id: "org1", members: { u1: "owner" } }, error: null });
    const { result } = renderHook(() => useTournament("ev1"));
    expect(paths).toContain("teams/org1");
    expect(result.current.manager).toBe(true);
    spy.mockRestore();
  });
  it("a non-member of a hidden host is refused quietly: no manager, no error", () => {
    const spy = hostDoc({ data: undefined, error: "You can't see this.", denied: true });
    const { result } = renderHook(() => useTournament("ev1"));
    expect(result.current.manager).toBe(false);
    expect(result.current.error).toBeNull();
    spy.mockRestore();
  });
  it("a hidden host's team doc that isn't there reads as not a manager", () => {
    const spy = hostDoc({ data: null, error: null });
    const { result } = renderHook(() => useTournament("ev1"));
    expect(result.current.manager).toBe(false);
    expect(result.current.error).toBeNull();
    spy.mockRestore();
  });
  it("signed out, nothing of a hidden host is read", () => {
    authUser = null;
    const spy = hostDoc({ data: { id: "org1", members: { u1: "owner" } }, error: null });
    const { result } = renderHook(() => useTournament("ev1"));
    expect(paths.filter((p) => p?.startsWith("teams/org1"))).toEqual([]);
    expect(result.current.manager).toBe(false);
    spy.mockRestore();
  });
  it("the server-side news load fetches the host page for an ordinary host and skips a hidden one", async () => {
    getPublicOrNull.mockResolvedValue({ posts: [] });
    await loadTournamentNews("team9", "evA");
    expect(getPublicOrNull).toHaveBeenCalledTimes(1);
    getPublicOrNull.mockClear();
    expect(await loadTournamentNews("org1", "evB", true)).toEqual([]);
    expect(getPublicOrNull).not.toHaveBeenCalled();
  });
});
