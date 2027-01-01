import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { coverPresetUrl, defaultCoverPreset } from "@stall10/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

// COV-4 and COV-6: Discover search results, the Teams finder and My teams draw cover cards for top-level
// people, teams and communities; a community's linked teams fold inside its card. Synthetic data, no network.

let auth: { user: { uid: string } | null | undefined } = { user: { uid: "me" } };
let mine: { data: Array<Record<string, unknown>> | undefined; error?: unknown } = { data: [] };
let searchPage: { players: unknown[]; teams: unknown[] } = { players: [], teams: [] };
const callApi = vi.fn();
const getPublicApi = vi.fn();

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: null }), useChangeSignal: () => 0 }));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => mine }));
vi.mock("@/components/usePublicEvents", () => ({ usePublicEvents: () => undefined }));
vi.mock("@/components/tournaments/useTournamentSpots", () => ({ useTournamentSpots: () => new Map() }));
vi.mock("@/components/CreateTeam", () => ({ JoinWithCode: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/explore", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a), getPublicApi: (...a: unknown[]) => getPublicApi(...a) };
});

import { Discover } from "@/components/explore/Explore";
import { MyTeams } from "@/components/MyTeams";
import { TeamFinder } from "@/components/TeamFinder";

const bucket = "demo-stall10.appspot.com";
const thumb = (id: string) => coverPresetUrl(bucket, id, "thumb");
const cardOf = (name: string) => screen.getByRole("link", { name }).closest<HTMLElement>(".cover-card")!;
const stripOf = (c: HTMLElement) => c.querySelector<HTMLElement>(".cover-strip");

beforeEach(() => {
  auth = { user: { uid: "me" } };
  mine = { data: [] };
  searchPage = { players: [], teams: [] };
  callApi.mockReset();
  getPublicApi.mockReset();
  // Only search is answered; Discover's other sections wait forever.
  const answer = (path: string) => (path.startsWith("/v1/public/search") ? Promise.resolve(searchPage) : new Promise(() => {}));
  callApi.mockImplementation((_u: unknown, path: string) => answer(path));
  getPublicApi.mockImplementation((_u: unknown, path: string) => (path.startsWith("/v1/public/teams") || path.startsWith("/v1/public/search") ? Promise.resolve(searchPage) : new Promise(() => {})));
});

describe("Discover search results", () => {
  const discover = (q = "haze") => render(<Discover initialQuery={q} initialFilter={null} tournaments={[]} events={null} />);

  it("teams and communities get a cover card with their design, name link and subtitle", async () => {
    searchPage = {
      players: [],
      teams: [
        { id: "t1", name: "Haze", kind: "team", level: "club", division: "open", city: "Austin", coverPreset: "grad-dusk" },
        { id: "g1", name: "Austin Pickup", kind: "community", coverPreset: "beach" },
        { id: "g2", name: "No Design Club", kind: "organization", requiresApproval: true },
      ],
    };
    discover();
    expect(await screen.findByRole("link", { name: "Haze" })).toHaveAttribute("href", "/teams/t1");
    expect(stripOf(cardOf("Haze"))).toHaveAttribute("data-cover", "design:grad-dusk");
    expect(stripOf(cardOf("Haze"))!.querySelector("img")).toHaveAttribute("src", thumb("grad-dusk"));
    expect(stripOf(cardOf("Austin Pickup"))).toHaveAttribute("data-cover", "design:beach");
    // None chosen: the default design for the doc id, as the team's own page draws it.
    expect(stripOf(cardOf("No Design Club"))).toHaveAttribute("data-cover", `design:${defaultCoverPreset("g2")}`);
    expect(within(cardOf("No Design Club")).getByText(/Approval required/)).toBeInTheDocument();
    for (const strip of document.querySelectorAll(".cover-strip")) {
      expect(strip).toHaveAttribute("aria-hidden", "true");
      expect(strip.querySelector("img")).toHaveAttribute("alt", "");
    }
  });

  it("a team the member is on keeps its Joined pill", async () => {
    mine = { data: [{ id: "t1" }] };
    searchPage = { players: [], teams: [{ id: "t1", name: "Haze", kind: "team", coverPreset: "beach" }] };
    discover();
    await screen.findByRole("link", { name: "Haze" });
    expect(within(cardOf("Haze")).getByText("Joined")).toBeInTheDocument();
  });

  it("athletes get a strip only when the result carries headerUrl or coverPreset", async () => {
    searchPage = {
      players: [
        { id: "p1", name: "Photo Pat", username: "pat", headerUrl: "https://example.test/h.jpg" },
        { id: "p2", name: "Design Dee", username: "dee", coverPreset: "grad-dusk" },
        { id: "p3", name: "Bare Bo", username: "bo" },
      ],
      teams: [],
    };
    discover("pat");
    await screen.findByRole("link", { name: "Photo Pat" });
    expect(stripOf(cardOf("Photo Pat"))).toHaveAttribute("data-cover", "photo");
    expect(stripOf(cardOf("Design Dee"))).toHaveAttribute("data-cover", "design:grad-dusk");
    // No cover fields: a card with no strip, never a guessed default.
    expect(stripOf(cardOf("Bare Bo"))).toBeNull();
    expect(screen.getByRole("link", { name: "Bare Bo" })).toHaveAttribute("href", "/players/p3");
    expect(screen.getByText("@bo")).toBeInTheDocument();
  });

  it("empty and loading states are unchanged", async () => {
    discover("zzzz");
    expect(await screen.findByText("Nothing found")).toBeInTheDocument();
    expect(document.querySelector(".cover-card")).toBeNull();
  });
});

describe("Teams finder", () => {
  const finder = async () => {
    render(<TeamFinder />);
    fireEvent.change(screen.getByRole("searchbox", { name: /Search teams and communities/ }), { target: { value: "haze" } });
    await screen.findByRole("link", { name: "Haze" }, { timeout: 3000 });
  };

  it("results are cover cards; Join stays its own button outside the link and still works", async () => {
    searchPage = {
      players: [],
      teams: [
        { id: "t1", name: "Haze", kind: "team", allowJoinRequests: true, coverPreset: "grad-dusk" },
        { id: "g1", name: "Open Group", kind: "community" },
      ],
    };
    mine = { data: [] };
    callApi.mockImplementation((_u: unknown, path: string) => (path.startsWith("/v1/public/search") ? Promise.resolve(searchPage) : Promise.resolve(undefined)));
    await finder();
    const card = cardOf("Haze");
    expect(stripOf(card)).toHaveAttribute("data-cover", "design:grad-dusk");
    const ask = within(card).getByRole("button", { name: "Ask to join: Haze" });
    expect(screen.getByRole("link", { name: "Haze" })).not.toContainElement(ask);
    fireEvent.click(within(cardOf("Open Group")).getByRole("button", { name: "Join: Open Group" }));
    await waitFor(() => expect(within(cardOf("Open Group")).getByRole("status")).toHaveTextContent("Joined"));
    expect(callApi).toHaveBeenCalledWith(auth.user, "/v1/teams/g1/members", { method: "POST" });
    fireEvent.click(ask);
    await waitFor(() => expect(within(card).getByRole("status")).toHaveTextContent("Requested"));
  });

  it("a team already joined shows Member and no Join", async () => {
    searchPage = { players: [], teams: [{ id: "t1", name: "Haze", kind: "community" }] };
    mine = { data: [{ id: "t1" }] };
    await finder();
    expect(within(cardOf("Haze")).getByText("Member")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Join/ })).toBeNull();
  });

  it("a visitor sees cards without a Join control", async () => {
    auth = { user: null };
    searchPage = { players: [], teams: [{ id: "g1", name: "Open Group", kind: "community", coverPreset: "beach" }] };
    render(<TeamFinder />);
    fireEvent.change(screen.getByRole("searchbox", { name: /Search teams and communities/ }), { target: { value: "open" } });
    await screen.findByRole("link", { name: "Open Group" }, { timeout: 3000 });
    expect(stripOf(cardOf("Open Group"))).toHaveAttribute("data-cover", "design:beach");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("no results keeps its empty message", async () => {
    searchPage = { players: [], teams: [] };
    render(<TeamFinder />);
    fireEvent.change(screen.getByRole("searchbox", { name: /Search teams and communities/ }), { target: { value: "zzzz" } });
    expect(await screen.findByText(/No teams or groups match/, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(document.querySelector(".cover-card")).toBeNull();
  });
});

describe("My teams", () => {
  const team = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, name, kind: "team", members: { me: "player" }, ...over });

  it("teams and communities are cards with their cover, role and whole details", () => {
    mine = {
      data: [
        team("t1", "Haze", { coverPreset: "grad-dusk", division: "mixed", level: "club", city: "Austin", members: { me: "captain", you: "player" } }),
        team("t2", "Plain Team"),
        team("c1", "Austin Ultimate", { kind: "community", coverPreset: "beach" }),
      ],
    };
    render(<MyTeams />);
    expect(screen.getByRole("link", { name: "Haze" })).toHaveAttribute("href", "/teams/t1");
    expect(stripOf(cardOf("Haze"))).toHaveAttribute("data-cover", "design:grad-dusk");
    expect(stripOf(cardOf("Plain Team"))).toHaveAttribute("data-cover", `design:${defaultCoverPreset("t2")}`);
    expect(stripOf(cardOf("Austin Ultimate"))).toHaveAttribute("data-cover", "design:beach");
    for (const words of ["Captain", "Mixed · Club", "Austin", "2 members"]) expect(within(cardOf("Haze")).getByText(words)).toBeInTheDocument();
    expect(within(cardOf("Haze")).getByText("Captain")).toHaveClass("ui-pill-accent");
    expect(within(cardOf("Plain Team")).getByText("Player")).toHaveClass("ui-pill-neutral");
    expect(within(cardOf("Plain Team")).getByText("1 member")).toBeInTheDocument();
    // A community's player is a Member; with no linked teams there is nothing to open.
    expect(within(cardOf("Austin Ultimate")).getByText("Member")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^\d+ teams? in/ })).toBeNull();
  });

  it("a community's teams start folded inside its card; the button opens and folds them", () => {
    mine = {
      data: [
        team("c1", "Austin Ultimate", { kind: "community", linkedTeams: { l2: { name: "Linked Two" }, l1: { name: "Linked One", division: "open" } } }),
        team("l1", "Linked One", { orgId: "c1", orgLinked: true }),
        team("c2", "Solo Club", { kind: "organization", linkedTeams: { s1: { name: "Solo Team" } } }),
      ],
    };
    render(<MyTeams />);
    const card = cardOf("Austin Ultimate");
    const toggle = within(card).getByRole("button", { name: "2 teams in Austin Ultimate" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: /Linked/ })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const links = within(card).getAllByRole("link", { name: /Linked/ });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/teams/l1", "/teams/l2"]);
    expect(links[0]).toHaveTextContent("Open");
    expect(links[0]).toHaveTextContent("You're on it");
    expect(links[1]).not.toHaveTextContent("You're on it");
    // Only that community opened.
    expect(within(cardOf("Solo Club")).getByRole("button", { name: "1 team in Solo Club" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(screen.queryByRole("link", { name: /Linked/ })).toBeNull();
  });

  it("a broken linked team is left out, not a crash", () => {
    mine = { data: [team("c1", "Austin Ultimate", { kind: "community", linkedTeams: { bad: null, l1: { name: "Linked One" } } })] };
    render(<MyTeams />);
    fireEvent.click(screen.getByRole("button", { name: "1 team in Austin Ultimate" }));
    expect(screen.getByRole("link", { name: /Linked One/ })).toBeInTheDocument();
  });

  it("a team inside one of my communities is only under the community, as before", () => {
    mine = {
      data: [team("c1", "Austin Ultimate", { kind: "community", linkedTeams: { t1: { name: "Haze" } } }), team("t1", "Haze", { orgId: "c1", orgLinked: true })],
    };
    render(<MyTeams />);
    expect(document.querySelectorAll(".cover-card")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "1 team in Austin Ultimate" }));
    expect(screen.getAllByRole("link", { name: /Haze/ })).toHaveLength(1);
  });

  it("loading, error and empty states are unchanged", () => {
    mine = { data: undefined };
    const a = render(<MyTeams />);
    expect(screen.getByText("Loading your teams…")).toBeInTheDocument();
    a.unmount();
    mine = { data: undefined, error: new Error("x") };
    const b = render(<MyTeams />);
    expect(screen.getByText(/Couldn't load your teams/)).toBeInTheDocument();
    b.unmount();
    mine = { data: [] };
    render(<MyTeams />);
    expect(screen.getByText(/No teams yet/)).toBeInTheDocument();
    expect(document.querySelector(".cover-card")).toBeNull();
  });
});

it("My teams: a team whose community holds an empty link to it stays under Your teams", () => {
  mine = {
    data: [
      { id: "g1", name: "Denver Club", kind: "organization", members: { me: "player" }, linkedTeams: { t1: null } },
      { id: "t1", name: "Haze", kind: "team", members: { me: "player" }, orgId: "g1", orgName: "Denver Club", orgLinked: true },
    ],
  };
  render(<MyTeams />);
  expect(screen.getByRole("link", { name: "Haze" })).toBeInTheDocument();
});
