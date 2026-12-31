import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Tournament dashboard A: the one action under the event info, on every tab, for viewers and organizers
// (HeaderAction on shared primaryAction). The app mirrors it in its hosted header. The duplicate entry points
// lower on the page (Your teams' Enter a team and not-eligible button, the reserve card, the signup card's
// button) are gone; entered-team status and the like stay.

const callApi = vi.fn();
const auth = { user: { uid: "u1" } as { uid: string } | null };
let signup: { data: { status: string } | null | undefined; error: string | null } = { data: null, error: null };
let state: Record<string, unknown> = {};

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/tournaments/ev1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: undefined, error: null }) }));
vi.mock("@/components/drafts/data", async () => {
  const actual = await vi.importActual<typeof import("@/components/drafts/data")>("@/components/drafts/data");
  return {
    ...actual,
    useMySignup: () => signup,
    useMyPayment: () => ({ data: null }),
    usePayments: () => ({ data: [] }),
    useSignups: () => ({ data: [] }),
    useLiveDraft: () => ({ data: null }),
    useHasGames: () => ({ data: false }),
    useTournamentBase: () => ({
      tournament: { data: state.t, error: null },
      divisions: { data: state.divisions, error: null },
      manager: !!state.manager,
      managerKnown: true,
    }),
  };
});
vi.mock("@/components/payments/Payments", () => ({ PayOnline: () => null, PayoutsCard: () => null, HostPaymentControls: () => null, isPaidOnline: () => false }));
vi.mock("@/components/FollowButton", () => ({ FollowButton: () => null }));
vi.mock("@/components/ShareButton", () => ({ ShareButton: () => null, tournamentUrl: (id: string) => `https://site.test/tournaments/${id}` }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => vi.fn().mockResolvedValue(false) }));
vi.mock("@/components/tournaments/TournamentChats", () => ({ inChats: () => false, inCaptainsChannel: () => false, useOpenChat: () => ({ busy: false, error: "", open: vi.fn() }), OrganizerChats: () => null, TeamChatButton: () => null }));
vi.mock("@/components/tournaments/TournamentNews", () => ({ TournamentNews: () => <p>news</p> }));
vi.mock("@/components/tournaments/TournamentGames", () => ({
  TeamMark: () => null,
  DivisionPicker: () => null,
  NoDivisions: () => null,
  planFor: () => ({ plan: null, problem: "x" }),
  ResultsTab: () => <p>results</p>,
  ScheduleTab: () => <p>schedule</p>,
}));

import { TournamentView } from "@/components/tournaments/TournamentPage";

const clubMixed = { id: "d1", division: "mixed", level: "club", maxTeams: 8, minRoster: null, seeds: [], captains: {}, placements: [] };
const team = (id: string, name: string, division: string, level: string) => ({ id, name, division, level, kind: "team", memberNames: { u1: "Me" } });
const entry = (id: string, status: string, over: Record<string, unknown> = {}) => ({ id, teamName: id, divisionId: "d1", status, captainIds: ["u1"], ...over });

const first = "2027-01-09T15:00:00.000Z";

/** The page's state (useTournament's shape) for [over]: a registration-open team event with one division. */
function makeState(over: { t?: object; teams?: ReturnType<typeof team>[]; entries?: ReturnType<typeof entry>[]; [k: string]: unknown } = {}) {
  const { t, teams = [], entries = [], ...rest } = over;
  const mine = teams;
  return {
    id: "ev1",
    uid: "u1",
    user: auth.user,
    loaded: true,
    entriesLoaded: true,
    visitor: false,
    visitorNext: null,
    manager: false,
    t: { id: "ev1", name: "Spring Open", kind: "tournament", entryType: "teams", status: "registration", visibility: "public", startsOn: "2027-03-01T10:00:00Z", endsOn: null, location: "Park", hostName: "Host", hostId: "h1", divisions: [{ id: "d1" }], ...t },
    divisions: [clubMixed],
    division: clubMixed,
    divisionId: "d1",
    selectDivision: vi.fn(),
    entries,
    entryOf: (id: string) => entries.find((e) => e.id === id) ?? null,
    entriesIn: (div: string, status?: string) => entries.filter((e) => e.divisionId === div && (!status || e.status === status)),
    entriesWith: (status: string) => entries.filter((e) => e.status === status),
    myTeams: mine,
    myAdminTeams: mine,
    myEntries: entries.filter((e) => mine.some((m) => m.id === e.id)),
    teamsToEnter: mine.filter((m) => !entries.some((e) => e.id === m.id && e.status !== "withdrawn")),
    myActiveEntry: entries.find((e) => mine.some((m) => m.id === e.id) && ["applied", "accepted", "waitlisted"].includes(e.status)) ?? null,
    myTeamIds: new Set<string>(),
    teamName: (id: string | null) => id ?? "TBD",
    liveGames: [],
    games: [],
    ...rest,
  };
}

const view = (o: Parameters<typeof makeState>[0] = {}) => {
  state = makeState(o);
  return render(<TournamentView s={state as never} />);
};
const bar = () => screen.queryByRole("region", { name: "Registration" });
const tab = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  callApi.mockReset();
  callApi.mockResolvedValue({});
  auth.user = { uid: "u1" };
  signup = { data: null, error: null };
});
afterEach(() => vi.useRealTimers());

describe("header action: each state", () => {
  it("apply: Apply with a team opens the enter page", () => {
    view({ teams: [team("t2", "Hawks", "mixed", "club")] });
    expect(within(bar()!).getByRole("link", { name: "Apply with a team" })).toHaveAttribute("href", "/tournaments/ev1/enter");
  });

  it("notEligible: greyed, with each reason, no link", () => {
    view({ teams: [team("t1", "Owls", "women", "college")] });
    const b = bar()!;
    expect(within(b).getByText("Not able to register for this event")).toBeInTheDocument();
    expect(within(b).getByText("College Women · this event has Club Mixed")).toBeInTheDocument();
    const button = within(b).getByRole("button", { name: "Apply with a team" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(within(b).queryByRole("link")).toBeNull();
  });

  it("respond: Respond to invite opens that team's enter page, and Your teams has no second Respond", () => {
    view({ teams: [team("t2", "Hawks", "mixed", "club")], entries: [entry("t2", "invited", { replyBy: "2099-01-01T00:00:00Z" })] });
    const link = within(bar()!).getByRole("link", { name: "Respond to invite" });
    expect(link).toHaveAttribute("href", "/tournaments/ev1/enter?team=t2");
    expect(screen.getAllByRole("link", { name: /^Respond/ })).toHaveLength(1);
    // The invite's own status and reply-by time stay in Your teams.
    expect(screen.getByText(/Reply by/)).toBeInTheDocument();
  });

  it("logIn: a visitor gets Log in to apply with a way back to this page", () => {
    auth.user = null;
    view({ visitor: true, user: null, uid: undefined, visitorNext: "/tournaments/ev1?division=d1" });
    expect(within(bar()!).getByRole("link", { name: "Log in to apply" })).toHaveAttribute("href", "/sign-in?next=%2Ftournaments%2Fev1%3Fdivision%3Dd1");
  });

  it("logIn: a visitor to an event that isn't taking entries gets no action", () => {
    auth.user = null;
    view({ visitor: true, user: null, uid: undefined, t: { status: "seeding" } });
    expect(bar()).toBeNull();
  });

  it("signUp: Sign up to play opens the Players tab's signup form, from any tab", async () => {
    view({ t: { entryType: "players" } });
    tab("News");
    expect(screen.getByText("news")).toBeInTheDocument();
    fireEvent.click(within(bar()!).getByRole("button", { name: "Sign up to play" }));
    // Now on Players, with the form open and its submit ready.
    expect(await screen.findByRole("heading", { name: "Sign up" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Players" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Sign up" })).toHaveAttribute("type", "submit");
  });

  it("signUp: the Players tab's card has no Sign up button of its own", async () => {
    view({ t: { entryType: "players" } });
    tab("Players");
    expect(await screen.findByRole("heading", { name: "Play in Spring Open" })).toBeInTheDocument();
    // Only the header's Sign up to play: no "Sign up" button in the card.
    expect(screen.queryByRole("button", { name: "Sign up" })).toBeNull();
    expect(screen.getAllByRole("button", { name: /sign up/i })).toHaveLength(1);
  });

  it("signUp: a player already signed up gets no action", () => {
    signup = { data: { status: "accepted" }, error: null };
    view({ t: { entryType: "players" } });
    expect(bar()).toBeNull();
  });

  it("reserve: a mixed event's team spot, offered next to Sign up, opens the reserve form on any tab", async () => {
    view({ t: { entryType: "players", teamEntry: true } });
    tab("Schedule");
    const b = bar()!;
    expect(within(b).getByRole("button", { name: "Sign up to play" })).toBeInTheDocument();
    fireEvent.click(within(b).getByRole("button", { name: "Reserve a spot" }));
    // The form is in the header, still on the Schedule tab, and submits.
    expect(screen.getByText("schedule")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "Pickup Crew" } });
    fireEvent.click(screen.getByRole("button", { name: "Start a team and reserve a spot" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0][1]).toBe("/v1/teams");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "POST", body: { name: "Pickup Crew", division: "mixed", level: "club", leagueId: "ev1" } });
  });

  it("reserve: the form shows the spot fee when the event charges one, and none when it doesn't (QA m5)", () => {
    const { unmount } = view({ t: { entryType: "players", teamEntry: true, teamFee: { amountCents: 2500, currency: "USD", instructions: "" } } });
    fireEvent.click(within(bar()!).getByRole("button", { name: "Reserve a spot" }));
    expect(screen.getByText("Reserve a spot for your team · $25")).toBeInTheDocument();
    unmount();
    view({ t: { entryType: "players", teamEntry: true } });
    fireEvent.click(within(bar()!).getByRole("button", { name: "Reserve a spot" }));
    expect(screen.getByText("Reserve a spot for your team")).toBeInTheDocument();
  });

  it("reserve: with a signup already made the team spot is the main action", () => {
    signup = { data: { status: "applied" }, error: null };
    view({ t: { entryType: "players", teamEntry: true } });
    expect(within(bar()!).getByRole("button", { name: "Reserve a spot" })).toBeInTheDocument();
    expect(within(bar()!).queryByRole("button", { name: "Sign up to play" })).toBeNull();
  });

  it("none: a team already entered gets no action; its status stays in Your teams", () => {
    view({ teams: [team("t2", "Hawks", "mixed", "club")], entries: [entry("t2", "accepted", { teamName: "Hawks" })] });
    expect(bar()).toBeNull();
    expect(screen.getByText("Hawks")).toBeInTheDocument();
    expect(screen.getByText("Accepted")).toBeInTheDocument();
  });

  it("none: registration closed gets no action", () => {
    view({ t: { status: "seeding" }, teams: [team("t2", "Hawks", "mixed", "club")] });
    expect(bar()).toBeNull();
  });

  it("an apply with a second option shows both: Apply as the main one, the others as secondary", () => {
    view({ t: { entryType: "players", teamEntry: true }, teams: [team("t2", "Hawks", "mixed", "club")] });
    const b = bar()!;
    expect(within(b).getByRole("link", { name: "Apply with a team" })).toBeInTheDocument();
    expect(within(b).getByRole("button", { name: "Sign up to play" })).toBeInTheDocument();
    expect(within(b).getByRole("button", { name: "Reserve a spot" })).toBeInTheDocument();
  });

  it("shows no fee text", () => {
    view({ t: { entryType: "players", teamEntry: true, bidFee: { amountCents: 2500, currency: "usd", instructions: "" }, teamFee: { amountCents: 9000, currency: "usd", instructions: "" } }, teams: [team("t2", "Hawks", "mixed", "club")] });
    expect(bar()!.textContent).not.toMatch(/\$|fee/i);
  });

  it("waits for the entries before showing anything (no flash of Apply for a team already in)", () => {
    view({ entriesLoaded: false, teams: [team("t2", "Hawks", "mixed", "club")] });
    expect(bar()).toBeNull();
  });

  it("waits for the player signup read on an event that takes players", () => {
    signup = { data: undefined, error: null };
    view({ t: { entryType: "players" } });
    expect(bar()).toBeNull();
  });
});

describe("header action: on every tab, and the only apply or enter control", () => {
  const entryControls = () => [...screen.queryAllByRole("link"), ...screen.queryAllByRole("button")].filter((e) => /enter a team|apply|reserve a spot|sign up|respond/i.test(e.textContent ?? ""));

  it.each([["Overview"], ["Teams"], ["Schedule"], ["Results"], ["News"]])("%s tab: one Apply with a team, nothing else to enter with", (name) => {
    view({ teams: [team("t2", "Hawks", "mixed", "club")] });
    tab(name);
    expect(within(bar()!).getByRole("link", { name: "Apply with a team" })).toBeInTheDocument();
    expect(entryControls()).toHaveLength(1);
  });

  it("Players tab: one Sign up to play, and no second Sign up", async () => {
    view({ t: { entryType: "players" } });
    tab("Players");
    await screen.findByRole("heading", { name: "Play in Spring Open" });
    expect(entryControls().map((e) => e.textContent)).toEqual(["Sign up to play"]);
  });

  it("not eligible: the greyed button is the only apply control on every tab", () => {
    view({ teams: [team("t1", "Owls", "women", "college")] });
    for (const name of ["Overview", "Teams", "Schedule", "Results", "News"]) {
      tab(name);
      expect(within(bar()!).getByText("Not able to register for this event")).toBeInTheDocument();
      expect(entryControls().map((e) => e.textContent)).toEqual(["Apply with a team"]);
    }
  });

  it("an organizer gets the same action as a viewer", () => {
    view({ manager: true, teams: [team("t2", "Hawks", "mixed", "club")] });
    expect(within(bar()!).getByRole("link", { name: "Apply with a team" })).toBeInTheDocument();
    tab("Teams");
    expect(within(bar()!).getByRole("link", { name: "Apply with a team" })).toBeInTheDocument();
  });

  it("the action sits in the header, under the event info", () => {
    view({ teams: [team("t2", "Hawks", "mixed", "club")] });
    // The page's own header (the dashboard's cards have headers too).
    const header = document.querySelector("header.hosted-head");
    expect(header).toContainElement(bar());
  });

  it("a visitor's join prompt stays: Sign up free and Log in are not entering controls", () => {
    auth.user = null;
    view({ visitor: true, user: null, uid: undefined, visitorNext: "/tournaments/ev1" });
    expect(screen.getByText("Want to play?")).toBeInTheDocument();
    expect(within(bar()!).getByRole("link", { name: "Log in to apply" })).toBeInTheDocument();
  });
});

describe("live display gating: the event header", () => {
  const live = { status: "live", firstGameAt: first, startsOn: "2027-01-09T05:00:00.000Z", endsOn: "2027-01-09T05:00:00.000Z" };

  it("before first game a live event's header shows its status as Scheduled, not a LIVE pill", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-09T14:00:00.000Z"));
    const { container } = view({ t: live });
    expect(container.querySelector(".hosted-live-pill")).toBeNull();
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
    // The tab opens on Overview, not the live schedule.
    expect(screen.getByRole("button", { name: "Overview" })).toHaveAttribute("aria-pressed", "true");
  });

  it("at first game the header shows the LIVE pill and a viewer opens on the live dashboard (its tab says Live; it used to open on the schedule)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(first));
    const { container } = view({ t: live });
    expect(container.querySelector(".hosted-live-pill")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Live" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Overview" })).toBeNull();
  });

  it("a legacy event without firstGameAt is live from startsOn", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-09T04:00:00.000Z"));
    const legacy = { status: "live", startsOn: "2027-01-09T05:00:00.000Z", endsOn: "2027-01-09T05:00:00.000Z" };
    const first = view({ t: legacy });
    expect(first.container.querySelector(".hosted-live-pill")).toBeNull();
    first.unmount();
    act(() => vi.setSystemTime(new Date("2027-01-09T05:00:00.000Z")));
    const second = view({ t: legacy });
    expect(second.container.querySelector(".hosted-live-pill")).not.toBeNull();
  });
});
