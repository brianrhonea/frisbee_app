import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Tournament dashboard D2: the viewer live dashboard (the first view of a live event, once its first game's time has
// come, for everyone but the host's managers). Live now, Scores & posts, Up next, a Standings snapshot, Fields & info,
// and a team strip for a team admin's team. Each card has its empty state. Before the first game the registration
// dashboard shows, never this. No fee shows. The app mirrors the labels, order and conditions (lib/liveDashboard.ts).

const callApi = vi.fn();
const openChat = vi.fn();
const auth = { user: { uid: "u1" } as { uid: string } | null };
let posts: unknown[] = [];
let inCaptains = true;

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/tournaments/ev1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/live", () => ({
  useLiveQuery: (path: string | null) => ({ data: path?.endsWith("/posts") ? posts : [], error: null }),
  useLiveDoc: () => ({ data: undefined, error: null }),
}));
vi.mock("@/components/drafts/data", async () => {
  const actual = await vi.importActual<typeof import("@/components/drafts/data")>("@/components/drafts/data");
  return { ...actual, useMySignup: () => ({ data: null, error: null }), usePayments: () => ({ data: [] }) };
});
vi.mock("@/components/payments/Payments", () => ({ PayOnline: () => <span>Pay online</span>, PayoutsCard: () => null, HostPaymentControls: () => null, isPaidOnline: () => false }));
vi.mock("@/components/FollowButton", () => ({ FollowButton: () => null }));
vi.mock("@/components/ShareButton", () => ({ ShareButton: () => null, tournamentUrl: (id: string) => `https://site.test/tournaments/${id}` }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => vi.fn().mockResolvedValue(true) }));
vi.mock("@/components/tournaments/TournamentChats", () => ({
  inChats: () => true,
  inCaptainsChannel: () => inCaptains,
  useOpenChat: () => ({ busy: false, error: "", open: openChat }),
  OrganizerChats: () => null,
  TeamChatButton: () => null,
}));
vi.mock("@/components/tournaments/TournamentNews", () => ({ TournamentNews: () => <p>news tab</p> }));

import { TournamentView } from "@/components/tournaments/TournamentPage";
import { liveNowTitle, nextGameText, showsLiveDashboard, upNext } from "@/lib/liveDashboard";

const settings = { format: "poolsSingleElim", playersOnField: 7, poolCount: 1, gameMinutes: 75, breakMinutes: 15, scoreCap: 13, timeoutsPerHalf: 2, fields: 4, startsAt: "", idealEndsAt: null, laterDays: [], scoring: "points" };
const first = "2027-01-16T16:00:00.000Z";
const at = (hhmm: string) => new Date(`2027-01-16T${hhmm}:00.000Z`);
const now = new Date("2027-01-16T17:00:00.000Z");
const names: Record<string, string> = { n: "Northside", d: "Driftwood", s: "Sirens", k: "Kestrel" };

const game = (id: string, order: number, a: string, b: string, startsAt: Date | null, over: Record<string, unknown> = {}) =>
  ({ id, order, stage: "pool", round: 1, label: "Pool A", pool: "A", field: order + 1, startsAt, teamA: a, teamB: b, sourceA: null, sourceB: null, status: "scheduled", scoreA: null, scoreB: null, report: null, ifNeeded: false, ...over }) as never;
const games = () => [
  game("g1", 0, "s", "k", at("16:00"), { status: "done", scoreA: 13, scoreB: 11 }),
  game("g2", 1, "n", "d", at("16:30")),
  game("g3", 2, "n", "s", at("18:00")),
  game("g4", 3, "d", "k", at("18:00")),
];
const runningScores: Record<string, { scoreA: number; scoreB: number }> = { g2: { scoreA: 9, scoreB: 7 } };
const post = (id: string, over: Record<string, unknown> = {}) => ({ id, title: "", body: `Post ${id}`, authorName: "Mesa Ultimate Club", public: true, createdAt: `2027-01-16T1${id}:00:00Z`, ...over });
const scorePost = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  kind: "score",
  body: "Sirens 13, Kestrel 11 (final)",
  tournamentKey: "h1_ev1",
  public: true,
  createdAt: "2027-01-16T16:45:00Z",
  score: { tournamentId: "ev1", divisionId: "d1", gameId: "g1", teamAName: "Sirens", teamBName: "Kestrel", scoreA: 13, scoreB: 11, divisionLabel: "Club Women", roundLabel: "Pool A" },
  ...over,
});

function makeState(over: Record<string, unknown> = {}) {
  const g = (over.games as ReturnType<typeof games>) ?? games();
  const admin = (over.admin as Array<{ id: string; name: string }>) ?? [];
  const entries = admin.map((m) => ({ id: m.id, teamName: m.name, divisionId: "d1", status: "accepted", captainIds: ["u1"] }));
  const liveOf = (x: { id: string; status: string }) => (x.status === "scheduled" ? (runningScores[x.id] ?? null) : null);
  const base = {
    id: "ev1",
    uid: "u1",
    user: auth.user,
    loaded: true,
    entriesLoaded: true,
    visitor: false,
    visitorNext: null,
    publicNews: null,
    manager: false,
    t: {
      id: "ev1",
      name: "Spring Fling",
      kind: "tournament",
      entryType: "teams",
      status: "live",
      visibility: "public",
      startsOn: "2027-01-16T05:00:00.000Z",
      endsOn: null,
      firstGameAt: first,
      entryDeadline: null,
      location: "Riverside Fields, Springfield",
      description: "",
      hostName: "Mesa Ultimate Club",
      hostId: "h1",
      director: { uid: "dir", name: "Dana Director", email: "", phone: "" },
      bidFee: null,
      teamFee: null,
      divisions: [{ id: "d1" }],
      ...(over.t as object),
    },
    divisions: [{ id: "d1", division: "women", level: "club", maxTeams: 4, minRoster: null, settings, seeds: ["n", "d", "s", "k"], captains: {}, placements: [] }],
    division: { id: "d1", division: "women", level: "club", maxTeams: 4, minRoster: null, settings, seeds: ["n", "d", "s", "k"], captains: {}, placements: [], teams: [] },
    divisionId: "d1",
    selectDivision: vi.fn(),
    entries,
    entryOf: (id: string) => entries.find((e) => e.id === id) ?? null,
    entriesIn: () => entries,
    entriesWith: () => entries,
    myTeams: admin,
    myAdminTeams: admin.map((m) => ({ ...m, kind: "team", division: "women", level: "club" })),
    myEntries: entries,
    teamsToEnter: [],
    myActiveEntry: entries[0] ?? null,
    myTeamIds: new Set(admin.map((m) => m.id)),
    teamName: (id: string | null | undefined) => (id ? (names[id] ?? id) : "TBD"),
    captainOf: new Set<string>(admin.map((m) => m.id)),
    games: g,
    gamesLoaded: true,
    liveOf,
    liveById: new Map(),
    liveGames: g.filter((x: { id: string; status: string }) => liveOf(x) !== null),
    canKeepLive: () => false,
    live: { error: null, stopping: false, setError: vi.fn(), setLive: vi.fn(), stopLive: vi.fn() },
    myUpcoming: [],
    published: true,
  };
  const { admin: _a, games: _g, t: _t, ...rest } = over;
  void _a;
  void _g;
  void _t;
  return { ...base, ...rest };
}

const view = (o: Record<string, unknown> = {}) => render(<TournamentView s={makeState(o) as never} />);
const region = (name: string) => screen.queryByRole("region", { name });
const northside = { id: "n", name: "Northside" };

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

beforeEach(() => {
  callApi.mockReset();
  callApi.mockResolvedValue({});
  openChat.mockReset();
  auth.user = { uid: "u1" };
  posts = [];
  inCaptains = true;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});
afterEach(() => vi.useRealTimers());

describe("showsLiveDashboard", () => {
  const t = { status: "live", firstGameAt: first };
  it("a viewer of a live event whose first game has come", () => {
    expect(showsLiveDashboard(t, { manager: false, now })).toBe(true);
  });
  it("not before the first game, even when the status is live", () => {
    expect(showsLiveDashboard(t, { manager: false, now: new Date("2027-01-16T15:59:59.000Z") })).toBe(false);
    expect(showsLiveDashboard(t, { manager: false, now: new Date(first) })).toBe(true);
  });
  it("not for the host's managers, nor another status", () => {
    expect(showsLiveDashboard(t, { manager: true, now })).toBe(false);
    expect(showsLiveDashboard({ ...t, status: "registration" }, { manager: false, now })).toBe(false);
    expect(showsLiveDashboard({ ...t, status: "finished" }, { manager: false, now })).toBe(false);
  });
});

describe("the live dashboard's words", () => {
  it("titles Live now with the count", () => {
    expect(liveNowTitle(0)).toBe("Live now");
    expect(liveNowTitle(1)).toBe("Live now · 1 game");
    expect(liveNowTitle(3)).toBe("Live now · 3 games");
  });
  it("words the next game, leaving out what is unknown", () => {
    const time = () => "11:30 AM";
    expect(nextGameText({ opponent: "Sirens", startsAt: at("16:00"), field: 4, time })).toBe("vs Sirens · 11:30 AM · Field 4");
    expect(nextGameText({ opponent: "TBD", startsAt: null, field: 4, time })).toBe("vs TBD · Field 4");
  });
  it("lists the next games to play: not final, not live, both teams known, by time", () => {
    const list = upNext(games() as never, new Set(["g2"]));
    expect(list.map((g) => g.id)).toEqual(["g3", "g4"]);
    expect(upNext(games() as never, new Set(["g2"]), 1)).toHaveLength(1);
  });
});

describe("who gets the live dashboard", () => {
  it("a viewer of a live event gets it, and the first tab says Live", () => {
    view();
    expect(region("Live now")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Live" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Overview" })).toBeNull();
    expect(region("Key details")).toBeNull();
  });

  it("before the first game a 'live' event shows the registration dashboard, not the live one", () => {
    vi.setSystemTime(new Date("2027-01-16T15:00:00.000Z"));
    view();
    expect(region("Key details")).not.toBeNull();
    expect(region("Live now")).toBeNull();
    expect(screen.queryByRole("button", { name: "Live" })).toBeNull();
  });

  it("a finished event keeps its page", () => {
    view({ t: { status: "finished" } });
    expect(region("Live now")).toBeNull();
  });

  it("the tabs and routes are unchanged", () => {
    view();
    const tabs = within(screen.getByRole("navigation", { name: "Sections" }));
    for (const name of ["Schedule", "Results", "News"]) expect(tabs.getByRole("button", { name })).toBeInTheDocument();
  });

  it("opens on it (no longer on the schedule) and ?tab=schedule still wins", () => {
    const { unmount } = render(<TournamentView s={makeState() as never} />);
    expect(region("Live now")).not.toBeNull();
    unmount();
    render(<TournamentView s={makeState() as never} open={{ tab: "schedule" }} />);
    expect(region("Live now")).toBeNull();
  });
});

describe("Live now", () => {
  it("shows a card per game in its running-score window, with the score", () => {
    view();
    // The card is one tap target that opens the game.
    const card = screen.getByRole("button", { name: /^Live: Northside 9, Driftwood 7/ });
    expect(card).toBeInTheDocument();
    expect(within(card).getByText("Field 2 · Club Women · Pool A")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Live now · 1 game" })).toBeInTheDocument();
  });

  it("says so when no game is live", () => {
    view({ liveGames: [], liveOf: () => null });
    expect(screen.getByText("No games live right now")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Live now" })).toBeInTheDocument();
  });

  it("All games opens the schedule", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "All games" }));
    expect(region("Live now")).toBeNull();
  });
});

describe("Scores & posts", () => {
  it("shows score posts and host posts together, newest first, with All news", () => {
    posts = [post("1"), scorePost("2"), post("3", { createdAt: "2027-01-16T16:50:00Z", title: "Round 3 pushed" })];
    view();
    const card = region("Scores & posts")!;
    const items = within(card).getAllByRole("article");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Round 3 pushed");
    expect(items[1]).toHaveTextContent("Sirens 13–11 Kestrel");
    expect(items[2]).toHaveTextContent("Post 1");
    expect(within(card).getByRole("link", { name: /Final score: Sirens 13, Kestrel 11/ })).toHaveAttribute("href", expect.stringContaining("game=g1"));
    fireEvent.click(within(card).getByRole("button", { name: "All news" }));
    expect(screen.getByText("news tab")).toBeInTheDocument();
  });

  it("a score post with a malformed score shows its text", () => {
    posts = [scorePost("2", { score: { teamAName: "Sirens" } })];
    view();
    expect(within(region("Scores & posts")!).getByText("Sirens 13, Kestrel 11 (final)")).toBeInTheDocument();
  });

  it("has an empty state", () => {
    view();
    expect(screen.getByText(/No scores or posts yet/)).toBeInTheDocument();
  });

  it("a visitor reads the page's public news", () => {
    view({ visitor: true, user: null, publicNews: [post("1")] });
    expect(within(region("Scores & posts")!).getByText("Post 1")).toBeInTheDocument();
  });
});

describe("Up next, standings and info", () => {
  it("lists the next games without the live one, with times and fields", () => {
    view();
    const card = region("Up next")!;
    const rows = within(card).getAllByRole("listitem").map((li) => li.textContent);
    expect(rows[0]).toContain("Northside vs Sirens");
    expect(rows[1]).toContain("Driftwood vs Kestrel");
    expect(card.textContent).not.toContain("Northside vs Driftwood");
    expect(within(card).getByRole("button", { name: "Schedule" })).toBeInTheDocument();
  });

  it("says when nothing is left to play", () => {
    view({ games: games().map((g: never) => ({ ...(g as object), status: "done", scoreA: 1, scoreB: 0 })) as never, liveGames: [], liveOf: () => null });
    expect(screen.getByText("No more games to play.")).toBeInTheDocument();
  });

  it("shows the pool's standings with Full standings to the results", () => {
    view({ admin: [{ id: "k", name: "Kestrel" }] });
    const card = region("Standings")!;
    const rows = within(card).getAllByRole("row");
    // header, then Sirens (1-0, +2) first, Kestrel (0-1, -2) last.
    expect(rows[1]).toHaveTextContent("Sirens");
    expect(rows[1]).toHaveTextContent("1–0");
    expect(rows[1]).toHaveTextContent("+2");
    expect(rows.at(-1)).toHaveTextContent("Kestrel");
    expect(rows.at(-1)).toHaveTextContent("−2".replace("−", "-"));
    fireEvent.click(within(card).getByRole("button", { name: "Full standings" }));
    expect(region("Standings")).toBeNull();
  });

  it("hides the standings card without pool games", () => {
    view({ games: [] });
    expect(region("Standings")).toBeNull();
  });

  it("shows where and the director under Fields & info", () => {
    view();
    const info = screen.getByRole("heading", { name: "Fields & info" }).closest("section")!;
    expect(within(info).getByText("Riverside Fields, Springfield")).toBeInTheDocument();
    expect(within(info).getByRole("link", { name: /Directions/ })).toHaveAttribute("href", expect.stringContaining("google.com/maps/dir"));
    expect(screen.getByText("Dana Director")).toBeInTheDocument();
  });

  it("hides Fields & info without a location", () => {
    view({ t: { location: "", director: null } });
    expect(screen.queryByRole("heading", { name: "Fields & info" })).toBeNull();
    expect(screen.queryByText("Dana Director")).toBeNull();
  });

  it("no fee shows anywhere", () => {
    view({ t: { bidFee: { amountCents: 5000, currency: "usd", instructions: "" }, teamFee: { amountCents: 5000, currency: "usd", instructions: "" } } });
    expect(screen.queryByText(/fee|\$50/i)).toBeNull();
  });
});

describe("the team strip", () => {
  it("shows a team admin's next game with Report score, Captains chat and Our games", () => {
    view({ admin: [northside] });
    const strip = region("Your team: Northside")!;
    // Northside's next game is the one being played (g2: Driftwood, 16:30 UTC).
    expect(within(strip).getByText(/Next: vs Driftwood/)).toBeInTheDocument();
    expect(within(strip).getByText(/Field 2/)).toBeInTheDocument();
    expect(within(strip).getByRole("button", { name: "Report score" })).not.toHaveAttribute("aria-disabled");
    expect(within(strip).getByRole("button", { name: "Captains chat" })).toBeInTheDocument();
    fireEvent.click(within(strip).getByRole("button", { name: "Captains chat" }));
    expect(openChat).toHaveBeenCalledWith("/v1/tournaments/ev1/chats/captains");
    fireEvent.click(within(strip).getByRole("button", { name: "Our games" }));
    expect(region("Live now")).toBeNull();
  });

  it("Report score is disabled with the reason before its game starts", () => {
    // Sirens' next game is g3 at 18:00 UTC, an hour away.
    view({ admin: [{ id: "s", name: "Sirens" }] });
    const strip = region("Your team: Sirens")!;
    const btn = within(strip).getByRole("button", { name: "Report score" });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(within(strip).getByText("This game hasn't started yet.")).toBeInTheDocument();
    expect(btn).toHaveAccessibleDescription("This game hasn't started yet.");
    fireEvent.click(btn);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Report score opens the existing report form and sends the report", async () => {
    view({ admin: [northside] });
    fireEvent.click(within(region("Your team: Northside")!).getByRole("button", { name: "Report score" }));
    const form = await screen.findByLabelText("Score for Northside");
    fireEvent.change(form, { target: { value: "13" } });
    fireEvent.change(screen.getByLabelText("Score for Driftwood"), { target: { value: "9" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Report score" }).pop()!);
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/divisions/d1/games/g2/report");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "POST", body: { scoreA: 13, scoreB: 9 } });
  });

  it("an admin who is not a captain has no Report score; no captains chat outside the channel", () => {
    inCaptains = false;
    view({ admin: [northside], captainOf: new Set<string>() });
    const strip = region("Your team: Northside")!;
    expect(within(strip).queryByRole("button", { name: "Report score" })).toBeNull();
    expect(within(strip).queryByRole("button", { name: "Captains chat" })).toBeNull();
    expect(within(strip).getByRole("button", { name: "Our games" })).toBeInTheDocument();
  });

  it("says so when the team has no game coming up", () => {
    view({ admin: [northside], games: games().map((g: never) => ({ ...(g as object), status: "done", scoreA: 1, scoreB: 0 })) as never, liveGames: [], liveOf: () => null });
    expect(within(region("Your team: Northside")!).getByText("No game coming up")).toBeInTheDocument();
  });

  it("a viewer who manages no team, and a visitor, have no strip, no Report score and no captains chat", () => {
    const { unmount } = view();
    expect(screen.queryByRole("region", { name: /Your team/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Report score" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Captains chat" })).toBeNull();
    unmount();
    view({ visitor: true, user: null, admin: [northside] });
    expect(screen.queryByRole("region", { name: /Your team/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Captains chat" })).toBeNull();
    expect(region("Live now")).not.toBeNull();
  });

  it("a team that is waiting (not accepted) has no strip", () => {
    const s = makeState({ admin: [northside] }) as { myEntries: Array<{ status: string }> };
    s.myEntries[0].status = "applied";
    render(<TournamentView s={s as never} />);
    expect(screen.queryByRole("region", { name: /Your team/ })).toBeNull();
  });
});

// Parity decisions (2026-12-03): Message organizers on the strip, Confirm score for the other captain, Live now opens the game,
// the standings' top 4 plus the viewer's team, Up next with "Time to come" and the viewer's team in bold.
describe("parity: the strip", () => {
  const reported = (byTeam: string) => games().map((g: never) => ((g as { id: string }).id === "g2" ? ({ ...(g as object), status: "reported", report: { byTeam, scoreA: 13, scoreB: 9 } } as never) : g));

  it("Message organizers opens the team's private thread; Captains chat stays for the channel's captains; both show together", () => {
    view({ admin: [northside] });
    const strip = region("Your team: Northside")!;
    expect(within(strip).getByRole("button", { name: "Captains chat" })).toBeInTheDocument();
    fireEvent.click(within(strip).getByRole("button", { name: "Message organizers" }));
    expect(openChat).toHaveBeenCalledWith("/v1/tournaments/ev1/chats/teams/n");
  });

  it("outside the captains channel, Message organizers is still there and Captains chat is not", () => {
    inCaptains = false;
    view({ admin: [northside] });
    const strip = region("Your team: Northside")!;
    expect(within(strip).queryByRole("button", { name: "Captains chat" })).toBeNull();
    expect(within(strip).getByRole("button", { name: "Message organizers" })).toBeInTheDocument();
  });

  it("a visitor gets neither", () => {
    view({ visitor: true, user: null, admin: [northside] });
    expect(screen.queryByRole("button", { name: "Message organizers" })).toBeNull();
  });

  it("offers Confirm score to the other captain, and Confirm sends the existing confirm", async () => {
    view({ admin: [northside], games: reported("d") as never });
    const strip = region("Your team: Northside")!;
    expect(within(strip).queryByRole("button", { name: "Report score" })).toBeNull();
    fireEvent.click(within(strip).getByRole("button", { name: "Confirm score" }));
    expect(await screen.findByText(/reported Northside 13, Driftwood 9/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm 13–9" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/divisions/d1/games/g2/confirm");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "POST", body: { scoreA: 13, scoreB: 9 } });
  });

  it("That's not right opens a report of their own", async () => {
    view({ admin: [northside], games: reported("d") as never });
    fireEvent.click(within(region("Your team: Northside")!).getByRole("button", { name: "Confirm score" }));
    fireEvent.click(await screen.findByRole("button", { name: "That's not right" }));
    expect(await screen.findByLabelText("Score for Northside")).toBeInTheDocument();
  });

  it("after their own report the button is disabled with the waiting reason", () => {
    view({ admin: [northside], games: reported("n") as never });
    const strip = region("Your team: Northside")!;
    const btn = within(strip).getByRole("button", { name: "Report score" });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(btn).toHaveAccessibleDescription("Waiting for the other captain to confirm.");
    fireEvent.click(btn);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a non-captain sees no score button, not even for a reported game", () => {
    view({ admin: [northside], captainOf: new Set<string>(), games: reported("d") as never });
    const strip = region("Your team: Northside")!;
    expect(within(strip).queryByRole("button", { name: /Report score|Confirm score/ })).toBeNull();
  });
});

describe("parity: Live now, standings and Up next", () => {
  it("tapping a live game opens it on the Schedule tab", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: /^Live: Northside 9, Driftwood 7/ }));
    expect(region("Live now")).toBeNull();
    expect(screen.getByRole("button", { name: "Schedule", pressed: true })).toBeInTheDocument();
  });

  it("a score row's link (?game= on this same page) opens the Schedule tab", () => {
    const { rerender } = render(<TournamentView s={makeState() as never} open={{}} />);
    expect(region("Live now")).not.toBeNull();
    rerender(<TournamentView s={makeState() as never} open={{ game: "g1", division: "d1" }} />);
    expect(region("Live now")).toBeNull();
    expect(screen.getByRole("button", { name: "Schedule", pressed: true })).toBeInTheDocument();
  });

  it("standings show the top 4, plus the viewer's team below them with its real rank, titled by the pool", () => {
    const ids = ["t1", "t2", "t3", "t4", "t5", "t6"];
    const all: unknown[] = [];
    let n = 0;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) all.push(game(`p${n}`, n++, ids[i], ids[j], at("16:00"), { status: "done", scoreA: 13, scoreB: 5 }));
    view({ admin: [{ id: "t6", name: "t6" }], games: all as never, liveGames: [], liveOf: () => null });
    const card = region("Standings")!;
    expect(within(card).getByRole("heading", { name: "Pool A" })).toBeInTheDocument();
    const rows = within(card).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining("t1"), expect.stringContaining("t2"), expect.stringContaining("t3"), expect.stringContaining("t4"), expect.stringContaining("t6")]);
    expect(rows[4].querySelector(".hosted-rank")?.textContent).toBe("6");
    expect(rows[4]).toHaveClass("hosted-mine");
    expect(within(card).queryByText("t5")).toBeNull();
  });

  it("Up next says Time to come for an untimed game and bolds the viewer's team", () => {
    view({ admin: [northside], games: [...games(), game("g5", 4, "d", "k", null)] as never });
    const card = region("Up next")!;
    expect(within(card).getByText("Time to come")).toBeInTheDocument();
    const mine = card.querySelectorAll(".dash-bold");
    expect([...mine].map((e) => e.textContent)).toEqual(["Northside"]);
  });
});

describe("the host's managers", () => {
  it("do not get the viewer live dashboard", () => {
    view({ manager: true });
    expect(region("Live now")).toBeNull();
  });
});
