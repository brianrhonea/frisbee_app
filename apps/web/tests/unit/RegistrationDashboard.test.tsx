import { fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Tournament dashboard D1: the viewer registration dashboard (the Overview of an event before its first game,
// for everyone but the host's managers). A team admin with an entered team gets the Your team strip and a
// checklist; a viewer without one, and a visitor, get the event's cards only. Each card hides without data.
// No fee shows. The app mirrors the labels, order and conditions (lib/registrationDashboard.ts).

const callApi = vi.fn();
const openChat = vi.fn();
const confirm = vi.fn();
const auth = { user: { uid: "u1" } as { uid: string } | null };
let posts: unknown[] = [];
let postsError: string | null = null;
let inCaptains = false;
let inChat = true;

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/tournaments/ev1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/live", () => ({
  useLiveQuery: (path: string | null) => ({ data: path?.endsWith("/posts") ? posts : [], error: path?.endsWith("/posts") ? postsError : null }),
  useLiveDoc: () => ({ data: undefined, error: null }),
}));
vi.mock("@/components/drafts/data", async () => {
  const actual = await vi.importActual<typeof import("@/components/drafts/data")>("@/components/drafts/data");
  return { ...actual, useMySignup: () => ({ data: null, error: null }), usePayments: () => ({ data: [] }) };
});
vi.mock("@/components/payments/Payments", () => ({ PayOnline: () => <span>Pay online</span>, PayoutsCard: () => null, HostPaymentControls: () => null, isPaidOnline: () => false }));
vi.mock("@/components/FollowButton", () => ({ FollowButton: () => null }));
vi.mock("@/components/ShareButton", () => ({ ShareButton: () => null, tournamentUrl: (id: string) => `https://site.test/tournaments/${id}` }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => confirm }));
vi.mock("@/components/tournaments/TournamentChats", () => ({
  inChats: () => inChat,
  inCaptainsChannel: () => inCaptains,
  useOpenChat: () => ({ busy: false, error: "", open: openChat }),
  OrganizerChats: () => null,
  TeamChatButton: () => null,
}));
vi.mock("@/components/tournaments/TournamentNews", () => ({ TournamentNews: () => <p>news tab</p> }));
vi.mock("@/components/tournaments/TournamentGames", () => ({
  TeamMark: () => null,
  DivisionPicker: () => null,
  NoDivisions: () => null,
  planFor: () => ({ plan: null, problem: "x" }),
  ResultsTab: () => <p>results</p>,
  ScheduleTab: () => <p>schedule</p>,
}));

import { TournamentView } from "@/components/tournaments/TournamentPage";
import { usePublicTournamentState } from "@/components/tournaments/PublicTournament";
import { directionsUrl, formatTile, keyDateRows, nextKeyDate, rosterTile, showsRegistrationDashboard, teamStatusText } from "@/lib/registrationDashboard";

const settings = { format: "poolsSingleElim", playersOnField: 7, poolCount: 2, gameMinutes: 75, breakMinutes: 15, scoreCap: 13, timeoutsPerHalf: 2, fields: 4, startsAt: "", idealEndsAt: null, laterDays: [], scoring: "points" };
const div = (id: string, division: string, maxTeams = 4, minRoster: number | null = null) => ({ id, division, level: "club", maxTeams, minRoster, settings, seeds: [], captains: {}, placements: [] });
const team = (id: string, name: string) => ({ id, name, division: "mixed", level: "club", kind: "team", memberNames: { u1: "Ana R.", u2: "Bree K." } });
const entry = (id: string, status: string, over: Record<string, unknown> = {}) => ({ id, teamName: id, divisionId: "d1", status, captainIds: ["u1"], ...over });

const first = "2027-01-16T16:00:00.000Z";
const closes = "2027-01-09T12:00:00.000Z";
const now = new Date("2027-01-02T12:00:00.000Z");

function makeState(over: { t?: object; teams?: ReturnType<typeof team>[]; entries?: ReturnType<typeof entry>[]; [k: string]: unknown } = {}) {
  const { t, teams = [], entries = [], ...rest } = over;
  const admin = teams;
  return {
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
      status: "registration",
      visibility: "public",
      startsOn: "2027-01-16T05:00:00.000Z",
      endsOn: null,
      firstGameAt: first,
      entryDeadline: closes,
      location: "Riverside Fields, Springfield",
      description: "Two days of club ultimate.",
      hostName: "Mesa Ultimate Club",
      hostId: "h1",
      director: { uid: "dir", name: "Dana Director", email: "", phone: "" },
      bidFee: null,
      teamFee: null,
      divisions: [{ id: "d1" }, { id: "d2" }],
      ...t,
    },
    divisions: [div("d1", "women"), div("d2", "mixed", 2)],
    division: null,
    divisionId: "d1",
    selectDivision: vi.fn(),
    entries,
    entryOf: (id: string) => entries.find((e) => e.id === id) ?? null,
    entriesIn: (d: string, status?: string) => entries.filter((e) => e.divisionId === d && (!status || e.status === status)),
    entriesWith: (status: string) => entries.filter((e) => e.status === status),
    myTeams: admin,
    myAdminTeams: admin,
    myEntries: entries.filter((e) => admin.some((m) => m.id === e.id)),
    teamsToEnter: admin.filter((m) => !entries.some((e) => e.id === m.id && e.status !== "withdrawn")),
    myActiveEntry: entries.find((e) => admin.some((m) => m.id === e.id) && ["applied", "accepted", "waitlisted"].includes(e.status)) ?? null,
    myTeamIds: new Set<string>(),
    teamName: (id: string | null) => id ?? "TBD",
    liveGames: [],
    games: [],
    ...rest,
  };
}

const view = (o: Parameters<typeof makeState>[0] = {}) => render(<TournamentView s={makeState(o) as never} />);
// A card by its title (the W1 cards are sections without a landmark name; the key-detail tiles and team strips are named).
const region = (name: string) => screen.queryByRole("region", { name }) ?? (screen.queryByRole("heading", { name }) as HTMLElement | null)?.closest("section") ?? null;
const heading = (name: string | RegExp) => screen.queryByRole("heading", { name });
const post = (id: string, over: Record<string, unknown> = {}) => ({ id, title: "", body: `Post ${id}`, authorName: "Mesa Ultimate Club", public: true, createdAt: `2027-01-0${id}T10:00:00Z`, ...over });

beforeEach(() => {
  callApi.mockReset();
  callApi.mockResolvedValue({});
  openChat.mockReset();
  confirm.mockReset();
  confirm.mockResolvedValue(true);
  auth.user = { uid: "u1" };
  posts = [];
  postsError = null;
  inCaptains = false;
  inChat = true;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});
afterEach(() => vi.useRealTimers());

describe("who gets the registration dashboard", () => {
  it("a viewer of a registration-open event does", () => {
    view();
    expect(region("Key details")).not.toBeNull();
  });

  it("the host's managers keep the Overview with Run your event (the host wave)", () => {
    view({ manager: true });
    expect(region("Key details")).toBeNull();
  });

  it("a live event (first game reached) keeps its page; before its first game a 'live' event is the dashboard", () => {
    vi.setSystemTime(new Date("2027-01-16T16:00:00.000Z"));
    const { unmount } = view({ t: { status: "live" } });
    expect(region("Key details")).toBeNull();
    unmount();
    vi.setSystemTime(now);
    view({ t: { status: "live" } });
    expect(region("Key details")).not.toBeNull();
    expect(screen.queryByText("Live")).toBeNull();
  });

  it("a finished event keeps its page", () => {
    view({ t: { status: "finished" } });
    expect(region("Key details")).toBeNull();
  });

  it("the tabs and the header action are unchanged", () => {
    view({ teams: [team("t2", "Hawks")] });
    for (const name of ["Overview", "Teams", "Schedule", "Results", "News"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apply with a team" })).toBeInTheDocument();
  });
});

describe("key details", () => {
  it("shows the first game, format, registration close and roster size, and no fee", () => {
    view({ t: { bidFee: { amountCents: 40000, currency: "USD", instructions: "", dueAt: null } } });
    const tiles = region("Key details")!;
    expect(within(tiles).getByText("First game")).toBeInTheDocument();
    expect(within(tiles).getByText("Pool play + single elimination")).toBeInTheDocument();
    expect(within(tiles).getByText("Games to 13")).toBeInTheDocument();
    expect(within(tiles).getByText("Registration closes")).toBeInTheDocument();
    expect(within(tiles).getByText("Roster")).toBeInTheDocument();
    expect(within(tiles).getByText("At least 7 players")).toBeInTheDocument();
    expect(screen.queryByText(/fee/i)).toBeNull();
    expect(screen.queryByText(/\$/)).toBeNull();
  });

  it("an older event without firstGameAt shows its start day and says the time is to come", () => {
    view({ t: { firstGameAt: undefined } });
    expect(screen.getByText("Start time to come")).toBeInTheDocument();
  });

  it("hides the tiles it has no data for", () => {
    view({ t: { firstGameAt: undefined, startsOn: null, entryDeadline: null }, divisions: [] });
    expect(screen.queryByText("First game")).toBeNull();
    expect(screen.queryByText("Registration closes")).toBeNull();
    expect(screen.queryByText("Format")).toBeNull();
    expect(screen.queryByText("Roster")).toBeNull();
  });

  it("a player event has no roster tile", () => {
    view({ t: { entryType: "players" } });
    expect(screen.queryByText("Roster")).toBeNull();
  });
});

describe("divisions", () => {
  it("shows each division's spots and the waitlist, and Full when it is", () => {
    view({ entries: [entry("a", "accepted"), entry("b", "accepted"), entry("c", "accepted", { divisionId: "d2" }), entry("d", "accepted", { divisionId: "d2" }), entry("e", "waitlisted", { divisionId: "d2" })] });
    const card = region("Divisions")!;
    expect(within(card).getByText("2 of 4 spots")).toBeInTheDocument();
    expect(within(card).getByText("Full · waitlist")).toBeInTheDocument();
    expect(within(card).getByText("1 on the waitlist")).toBeInTheDocument();
    expect(within(card).getByRole("progressbar", { name: "Club Women spots" })).toHaveAttribute("aria-valuenow", "2");
  });

  it("See all teams opens the Teams tab", () => {
    view();
    fireEvent.click(within(region("Divisions")!).getByRole("button", { name: "See all teams" }));
    expect(screen.getByRole("button", { name: "Teams" })).toHaveAttribute("aria-pressed", "true");
  });

  it("waits for the entries before counting", () => {
    view({ entriesLoaded: false });
    expect(within(region("Divisions")!).getByText("Loading divisions…")).toBeInTheDocument();
  });

  it("hides with no divisions", () => {
    view({ divisions: [] });
    expect(region("Divisions")).toBeNull();
  });
});

describe("Your team", () => {
  it("a team admin with an entered team sees its status, Captains chat, Roster and Withdraw, and no fee", () => {
    inCaptains = true;
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "applied", { teamName: "Hawks" })] });
    const strip = region("Your team: Hawks")!;
    expect(within(strip).getByText("Applied · waiting for the host")).toBeInTheDocument();
    expect(within(strip).getByText("Club Women · no roster yet")).toBeInTheDocument();
    expect(within(strip).getByRole("button", { name: "Captains chat" })).toBeInTheDocument();
    expect(within(strip).getByRole("link", { name: "Roster" })).toHaveAttribute("href", "/tournaments/ev1/enter?team=t2");
    expect(within(strip).getByRole("button", { name: "Withdraw" })).toBeInTheDocument();
    expect(screen.queryByText(/fee/i)).toBeNull();
  });

  it("Captains chat opens the event's captains channel", () => {
    inCaptains = true;
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks" })] });
    fireEvent.click(screen.getByRole("button", { name: "Captains chat" }));
    expect(openChat).toHaveBeenCalledWith(expect.stringContaining("ev1"));
  });

  it("a captain not picked for the channel has no Captains chat", () => {
    inCaptains = false;
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks" })] });
    expect(screen.queryByRole("button", { name: "Captains chat" })).toBeNull();
  });

  it("Withdraw asks first, then withdraws; declining the confirm sends nothing", async () => {
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks" })] });
    confirm.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(callApi).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/entries/t2/status");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "PUT", body: { status: "withdrawn" } });
  });

  it("a withdrawn or declined team has no strip; an expired invite says so", () => {
    view({ teams: [team("t2", "Hawks"), team("t3", "Owls"), team("t4", "Kites")], entries: [entry("t2", "withdrawn"), entry("t3", "declined"), entry("t4", "invited", { replyBy: "2020-01-01T00:00:00Z", teamName: "Kites" })] });
    expect(region("Your team: t2")).toBeNull();
    expect(region("Your team: t3")).toBeNull();
    const strip = region("Your team: Kites")!;
    expect(within(strip).getByText("Invite expired")).toBeInTheDocument();
    // An expired invite can't be answered: no Respond link (parity doc, 2026-12-03; matches the app).
    expect(within(strip).queryByRole("link", { name: "Respond" })).toBeNull();
  });

  it("an invite shows its reply-by time and the header answers it", () => {
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "invited", { replyBy: "2099-01-01T00:00:00Z", teamName: "Hawks" })] });
    const strip = region("Your team: Hawks")!;
    expect(within(strip).getByText("Invited")).toBeInTheDocument();
    expect(within(strip).getByText(/Reply by/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Respond/ })).toHaveLength(1);
  });

  it("a viewer with no entered team, and a visitor, have no strip", () => {
    const { unmount } = view({ teams: [team("t2", "Hawks")] });
    expect(screen.queryByText("Your team", { exact: false })).toBeNull();
    unmount();
    auth.user = null;
    view({ visitor: true, user: null, uid: undefined, visitorNext: "/tournaments/ev1" });
    expect(screen.queryByText("Your team", { exact: false })).toBeNull();
    expect(screen.queryByRole("button", { name: "Captains chat" })).toBeNull();
  });

  it("an event that charges keeps its Pay online control under the strip (no fee shows in the dashboard itself)", () => {
    view({ t: { bidFee: { amountCents: 100, currency: "USD", instructions: "", dueAt: null } }, teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks" })] });
    expect(screen.getByText("Pay online")).toBeInTheDocument();
  });
});

describe("the team checklist", () => {
  it("shows for a team admin with an entered team: roster and captains", () => {
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks", roster: ["p1", "p2"], captainIds: ["u1", "u2"] })] });
    const card = screen.getByRole("heading", { name: "Hawks's checklist" }).closest("section")!;
    expect(within(card).getByText("Roster named", { exact: false })).toBeInTheDocument();
    expect(within(card).getByText("2 of 7 players")).toBeInTheDocument();
    expect(within(card).getByText("Ana R., Bree K.")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Name your roster" })).toHaveAttribute("href", "/tournaments/ev1/enter?team=t2");
  });

  it("is done once the roster reaches the minimum", () => {
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks", roster: ["1", "2", "3", "4", "5", "6", "7"] })] });
    expect(screen.getByText("7 players")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit roster" })).toBeInTheDocument();
  });

  it("has no checklist for a viewer with no entered team, an invite, or a visitor", () => {
    const { unmount } = view({ teams: [team("t2", "Hawks")] });
    expect(heading(/checklist/)).toBeNull();
    unmount();
    const second = view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "invited", { replyBy: "2099-01-01T00:00:00Z" })] });
    expect(heading(/checklist/)).toBeNull();
    second.unmount();
    auth.user = null;
    view({ visitor: true, user: null, uid: undefined });
    expect(heading(/checklist/)).toBeNull();
  });
});

describe("key dates", () => {
  it("lists registration closes, schedule posted and the first game, marking the next", () => {
    view();
    const card = region("Key dates")!;
    expect(within(card).getByText("Registration closes", { exact: false })).toBeInTheDocument();
    expect(within(card).getByText("Rosters due")).toBeInTheDocument();
    expect(within(card).getByText("Schedule posted")).toBeInTheDocument();
    expect(within(card).getByText("Not posted yet")).toBeInTheDocument();
    expect(within(card).getByText("First game · goes live")).toBeInTheDocument();
    expect(card.querySelector('[aria-current="step"]')).toHaveTextContent("Registration closes");
  });

  it("hides with neither a registration close nor a first game", () => {
    view({ t: { entryDeadline: null, firstGameAt: undefined, startsOn: null } });
    expect(region("Key dates")).toBeNull();
  });
});

describe("where and director", () => {
  it("Where is the location text and a Directions link, no map", () => {
    view();
    const card = region("Where")!;
    expect(within(card).getByText("Riverside Fields, Springfield")).toBeInTheDocument();
    const link = within(card).getByRole("link", { name: /Directions/ });
    expect(link).toHaveAttribute("href", "https://www.google.com/maps/dir/?api=1&destination=Riverside%20Fields%2C%20Springfield");
    expect(link).toHaveAttribute("target", "_blank");
    expect(card.querySelector("img, iframe, canvas")).toBeNull();
  });

  it("the director is the existing card; a visitor sees the name only", () => {
    const { unmount } = view();
    expect(screen.getByRole("heading", { name: "Tournament director" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dana Director" })).toBeInTheDocument();
    unmount();
    auth.user = null;
    view({ visitor: true, user: null, uid: undefined });
    expect(screen.getByText("Dana Director")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Dana Director" })).toBeNull();
  });

  it("both hide without data", () => {
    view({ t: { location: "", director: null } });
    expect(region("Where")).toBeNull();
    expect(heading("Tournament director")).toBeNull();
  });
});

describe("latest from the host", () => {
  it("shows the newest three posts, without score posts, and All news opens the News tab", () => {
    const score = { id: "9", kind: "score", score: { tournamentId: "ev1", divisionId: "d1", gameId: "g", teamAName: "A", teamBName: "B", scoreA: 1, scoreB: 0 }, body: "A 1–0 B", createdAt: "2027-01-09T10:00:00Z", public: true };
    posts = [post("1"), post("2"), post("3"), post("4"), score];
    view();
    const card = region("Latest from the host")!;
    expect(within(card).getAllByRole("article")).toHaveLength(3);
    expect(within(card).getByText("Post 4")).toBeInTheDocument();
    expect(within(card).queryByText("Post 1")).toBeNull();
    expect(within(card).queryByText("A 1–0 B")).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "All news" }));
    expect(screen.getByText("news tab")).toBeInTheDocument();
  });

  it("hides with no posts, and shows an error note when the posts fail", () => {
    const { unmount } = view();
    expect(region("Latest from the host")).toBeNull();
    unmount();
    postsError = "Couldn't load.";
    view();
    expect(within(region("Latest from the host")!).getByText("Couldn't load.")).toBeInTheDocument();
  });

  it("a visitor's posts come with the public page", () => {
    auth.user = null;
    view({ visitor: true, user: null, uid: undefined, publicNews: [post("1")] });
    expect(within(region("Latest from the host")!).getByText("Post 1")).toBeInTheDocument();
  });
});

describe("a visitor on the public page (firstGameAt, not startsOn)", () => {
  const page = (over: Record<string, unknown> = {}) =>
    ({
      tournament: { id: "ev1", name: "Spring Fling", kind: "tournament", entryType: "teams", status: "live", visibility: "public", startsOn: "2027-01-01T05:00:00.000Z", endsOn: null, firstGameAt: first, location: "Park", hostName: "Mesa", hostId: "h1", bidFee: null, teamFee: null, divisions: [], ...over },
      divisions: [],
      entries: [],
      games: [],
      names: {},
      divisionId: null,
    }) as never;

  it("a 'live' event whose first game is ahead shows Scheduled and the registration dashboard, though startsOn has passed", () => {
    const { result } = renderHook(() => usePublicTournamentState(page(), [], "/tournaments/ev1", vi.fn()));
    expect(result.current.t?.firstGameAt).toBe(first);
    auth.user = null;
    render(<TournamentView s={result.current} />);
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
    expect(screen.queryByText("Live")).toBeNull();
    expect(region("Key details")).not.toBeNull();
  });

  it("from the first game the same event is live and keeps its page", () => {
    vi.setSystemTime(new Date(first));
    const { result } = renderHook(() => usePublicTournamentState(page(), [], "/tournaments/ev1", vi.fn()));
    auth.user = null;
    render(<TournamentView s={result.current} />);
    expect(region("Key details")).toBeNull();
    expect(screen.getAllByText("Live").length).toBeGreaterThan(0);
  });
});

describe("registrationDashboard helpers", () => {
  it("showsRegistrationDashboard: registration, seeding and scheduled stages, never for managers", () => {
    const t = (status: string) => ({ status, firstGameAt: first });
    for (const status of ["registration", "seeding", "scheduled"]) expect(showsRegistrationDashboard(t(status), { manager: false, now })).toBe(true);
    for (const status of ["draft", "finished"]) expect(showsRegistrationDashboard(t(status), { manager: false, now })).toBe(false);
    expect(showsRegistrationDashboard(t("live"), { manager: false, now })).toBe(true);
    expect(showsRegistrationDashboard(t("live"), { manager: false, now: new Date(first) })).toBe(false);
    expect(showsRegistrationDashboard(t("registration"), { manager: true, now })).toBe(false);
  });

  it("directionsUrl encodes the location", () => {
    expect(directionsUrl(" A & B Park ")).toBe("https://www.google.com/maps/dir/?api=1&destination=A%20%26%20B%20Park");
  });

  it("formatTile: one format, or Varies; game length", () => {
    const t = { kind: "tournament", season: undefined } as never;
    expect(formatTile(t, [])).toBeNull();
    expect(formatTile(t, [{ settings: settings as never }])).toEqual({ label: "Format", value: "Pool play + single elimination", sub: "Games to 13" });
    expect(formatTile(t, [{ settings: settings as never }, { settings: { ...settings, format: "roundRobin", scoreCap: 11 } as never }])).toEqual({ label: "Format", value: "Varies by division", sub: undefined });
    // A format this build does not know is left out, not a crash.
    expect(formatTile(t, [{ settings: { ...settings, format: "pool_play" } as never }])).toBeNull();
    expect(formatTile(t, [{ settings: { ...settings, scoring: "time", gameMinutes: 25 } as never }])?.sub).toBe("Games 25 min, timed");
  });

  it("rosterTile: the smallest minimum, with the close date when there is one", () => {
    expect(rosterTile([], null, String)).toBeNull();
    expect(rosterTile([{ minRoster: 10 }, { minRoster: 8 }], null, String)).toEqual({ label: "Roster", value: "At least 8 players", sub: undefined });
    expect(rosterTile([{ minRoster: null }], new Date(0), () => "Jan 1")).toEqual({ label: "Roster", value: "At least 7 players", sub: "Named by Jan 1" });
  });

  it("keyDateRows and nextKeyDate", () => {
    const k = { registrationCloses: new Date(closes), schedulePosted: false, firstGame: new Date(first) };
    const rows = keyDateRows(k);
    expect(rows.map((r) => r.kind)).toEqual(["closes", "schedule", "firstGame"]);
    expect(nextKeyDate(rows, now)).toBe("closes");
    expect(nextKeyDate(rows, new Date("2027-01-10T00:00:00Z"))).toBe("firstGame");
    expect(nextKeyDate(rows, new Date("2027-02-01T00:00:00Z"))).toBeNull();
    expect(keyDateRows({ registrationCloses: null, schedulePosted: true, firstGame: null })).toEqual([]);
    expect(keyDateRows({ ...k, registrationCloses: null }).map((r) => r.kind)).toEqual(["schedule", "firstGame"]);
  });

  it("teamStatusText", () => {
    expect(teamStatusText("applied")).toBe("Applied · waiting for the host");
    expect(teamStatusText("accepted")).toBe("Accepted");
    expect(teamStatusText("waitlisted")).toBe("Waitlist");
    expect(teamStatusText("invited")).toBe("Invited");
  });
});

// Parity decisions (2026-12-03) and QA defect M2.
describe("parity: Message organizers (QA M2)", () => {
  it("a team's strip offers Message organizers, which opens the team's private thread", () => {
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks" })] });
    const strip = region("Your team: Hawks")!;
    fireEvent.click(within(strip).getByRole("button", { name: "Message organizers" }));
    expect(openChat).toHaveBeenCalledWith("/v1/tournaments/ev1/chats/teams/t2");
  });

  it("shows both links for a captain in the channel, and only Message organizers for one outside it", () => {
    inCaptains = true;
    const { unmount } = view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks" })] });
    const strip = region("Your team: Hawks")!;
    expect(within(strip).getByRole("button", { name: "Captains chat" })).toBeInTheDocument();
    expect(within(strip).getByRole("button", { name: "Message organizers" })).toBeInTheDocument();
    unmount();
    inCaptains = false;
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks" })] });
    expect(screen.queryByRole("button", { name: "Captains chat" })).toBeNull();
    expect(screen.getByRole("button", { name: "Message organizers" })).toBeInTheDocument();
  });

  it("a visitor, and a viewer with no team, get neither; neither does a draft or an invite", () => {
    const { unmount } = view({ visitor: true, user: null, teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted")] });
    expect(screen.queryByRole("button", { name: "Message organizers" })).toBeNull();
    unmount();
    const none = view();
    expect(screen.queryByRole("button", { name: "Message organizers" })).toBeNull();
    none.unmount();
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "invited", { teamName: "Hawks", replyBy: "2099-01-01T00:00:00Z" })] });
    expect(screen.queryByRole("button", { name: "Message organizers" })).toBeNull();
  });
});

describe("parity: strips, tiles and checklist", () => {
  it("About comes before the key-detail tiles", () => {
    view();
    const about = screen.getByRole("heading", { name: "About" });
    const tiles = region("Key details")!;
    expect(about.compareDocumentPosition(tiles) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the strip's subtitle is the division and the roster count, or no roster yet", () => {
    const { unmount } = view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks", roster: [{ id: "p1" }, { id: "p2" }, { id: "p3" }] })] });
    expect(within(region("Your team: Hawks")!).getByText("Club Women · roster 3")).toBeInTheDocument();
    unmount();
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks" })] });
    expect(within(region("Your team: Hawks")!).getByText("Club Women · no roster yet")).toBeInTheDocument();
  });

  it("an invite's subtitle is the division and Reply by, with no roster text", () => {
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "invited", { teamName: "Hawks", replyBy: "2099-01-01T00:00:00Z" })] });
    const sub = within(region("Your team: Hawks")!).getByText(/^Club Women · Reply by /);
    expect(sub.textContent).not.toMatch(/roster/);
  });

  it("a second live invite keeps its own Respond link; an expired invite has none", () => {
    view({
      teams: [team("t2", "Hawks"), team("t3", "Owls"), team("t5", "Larks")],
      entries: [
        entry("t2", "invited", { teamName: "Hawks", replyBy: "2099-01-01T00:00:00Z" }),
        entry("t3", "invited", { teamName: "Owls", replyBy: "2020-01-01T00:00:00Z" }),
        entry("t5", "invited", { teamName: "Larks", replyBy: "2099-01-01T00:00:00Z" }),
      ],
    });
    // The header answers one live invite; the other live invite's strip has its own Respond.
    const live = [region("Your team: Hawks")!, region("Your team: Larks")!];
    const withRespond = live.filter((s) => within(s).queryByRole("link", { name: "Respond" }));
    expect(withRespond.length).toBe(1);
    expect(within(region("Your team: Owls")!).getByText("Invite expired")).toBeInTheDocument();
    expect(within(region("Your team: Owls")!).queryByRole("link", { name: "Respond" })).toBeNull();
  });

  it("Registration closes says Closed once the date has passed, and the Roster tile says At least N players", () => {
    vi.setSystemTime(new Date("2027-01-10T00:00:00.000Z"));
    view();
    const tiles = within(region("Key details")!);
    expect(tiles.getByText("Closed")).toBeInTheDocument();
    expect(tiles.getByText("At least 7 players")).toBeInTheDocument();
  });

  it("an event for players has no Roster tile, and its divisions say Up to N teams, rosters of M+", () => {
    view({ t: { entryType: "players" } });
    expect(within(region("Key details")!).queryByText("Roster")).toBeNull();
    expect(screen.getByText("Up to 4 teams, rosters of 7+")).toBeInTheDocument();
  });

  it("the checklist's Captains item names them, or says Name your captains", () => {
    const named = view({ teams: [{ ...team("t2", "Hawks") }], entries: [entry("t2", "accepted", { teamName: "Hawks", captainIds: ["u1"] })] });
    const card = screen.getByRole("heading", { name: "Hawks's checklist" }).closest("section")!;
    expect(within(card).getByText("Ana R.")).toBeInTheDocument();
    named.unmount();
    view({ teams: [team("t2", "Hawks")], entries: [entry("t2", "accepted", { teamName: "Hawks", captainIds: [] })] });
    expect(within(screen.getByRole("heading", { name: "Hawks's checklist" }).closest("section")!).getByText("Name your captains")).toBeInTheDocument();
  });
});
