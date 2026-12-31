import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Tournament dashboard H1: the host's Manage tab, registration view (the first tab for the host's managers before the
// first game). Badge and stage bar, the actions on the existing routes (Close registration asks first), the counts,
// Needs you (Accept, Waitlist, Decline on the existing entry status route; a full division has no Accept and says why;
// a double click decides once), the divisions, recent activity, the existing Run your event and chats, and the
// registration link. Team admins, viewers and visitors never see it. No fee shows.
// The app mirrors the labels, order and conditions (lib/hostManage.ts).

const callApi = vi.fn();
const confirm = vi.fn();
const auth = { user: { uid: "u1" } as { uid: string } | null };

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/tournaments/ev1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/live", () => ({
  useLiveQuery: () => ({ data: [], error: null }),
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
  inChats: () => true,
  inCaptainsChannel: () => true,
  useOpenChat: () => ({ busy: false, error: "", open: vi.fn() }),
  OrganizerChats: () => <section aria-label="Organizer chats">organizer chats</section>,
  TeamChatButton: () => null,
}));
vi.mock("@/components/tournaments/TournamentNews", () => ({ TournamentNews: () => <p>news tab</p>, NewsComposer: ({ compact }: { compact?: boolean }) => <button type="button">{compact ? "Post an update" : "composer"}</button> }));

import { TournamentView } from "@/components/tournaments/TournamentPage";
import { activityText, agoText, applicationDetail, divisionRow, hostStages, manageMode } from "@/lib/hostManage";

const settings = { format: "poolsSingleElim", playersOnField: 7, poolCount: 2, gameMinutes: 75, breakMinutes: 15, scoreCap: 13, timeoutsPerHalf: 2, fields: 4, startsAt: "", idealEndsAt: null, laterDays: [], scoring: "points" };
const div = (id: string, division: string, maxTeams = 4, minRoster: number | null = 3) => ({ id, division, level: "club", maxTeams, minRoster, settings, seeds: [], captains: {}, placements: [] });
const roster = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const entry = (id: string, status: string, over: Record<string, unknown> = {}) => ({ id, teamName: id, divisionId: "d1", status, captainIds: ["c1"], roster: roster(3), updatedAt: "2027-01-02T10:00:00.000Z", ...over });

const first = "2027-01-16T16:00:00.000Z";
const closes = "2027-01-09T12:00:00.000Z";
const now = new Date("2027-01-02T12:00:00.000Z");

function makeState(over: { t?: object; entries?: ReturnType<typeof entry>[]; divisions?: ReturnType<typeof div>[]; [k: string]: unknown } = {}) {
  const { t, entries = [], divisions = [div("d1", "women", 4), div("d2", "mixed", 2)], ...rest } = over;
  return {
    id: "ev1",
    uid: "u1",
    user: auth.user,
    loaded: true,
    entriesLoaded: true,
    visitor: false,
    visitorNext: null,
    publicNews: null,
    manager: true,
    host: { id: "h1", members: { u1: "owner" }, memberIds: ["u1"] },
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
      description: "",
      hostName: "Mesa Ultimate Club",
      hostId: "h1",
      director: null,
      bidFee: null,
      teamFee: null,
      divisions: divisions.map((d) => ({ id: d.id })),
      ...t,
    },
    divisions,
    division: divisions[0] ?? null,
    divisionId: divisions[0]?.id ?? null,
    selectDivision: vi.fn(),
    entries,
    entryOf: (id: string) => entries.find((e) => e.id === id) ?? null,
    entriesIn: (d: string, status?: string) => entries.filter((e) => e.divisionId === d && (!status || e.status === status)),
    entriesWith: (status: string) => entries.filter((e) => e.status === status),
    myTeams: [],
    myAdminTeams: [],
    myEntries: [],
    teamsToEnter: [],
    myActiveEntry: null,
    myTeamIds: new Set<string>(),
    teamName: (id: string | null) => id ?? "TBD",
    captainOf: new Set<string>(),
    liveGames: [],
    liveById: new Map(),
    liveOf: () => null,
    canKeepLive: () => false,
    live: { error: null, stopping: false, setError: vi.fn(), setLive: vi.fn(), stopLive: vi.fn() },
    games: [],
    gamesLoaded: true,
    published: false,
    ...rest,
  };
}

const view = (o: Parameters<typeof makeState>[0] = {}) => render(<TournamentView s={makeState(o) as never} />);
const region = (name: string) => screen.queryByRole("region", { name });
const needsCard = () => screen.getByRole("region", { name: "Needs you" });
const applied = () => [entry("Kestrel", "applied", { updatedAt: "2027-01-02T10:00:00.000Z", roster: roster(16) }), entry("Harbor", "applied", { divisionId: "d2", updatedAt: "2027-01-01T10:00:00.000Z", roster: roster(12) })];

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
  confirm.mockReset();
  confirm.mockResolvedValue(true);
  auth.user = { uid: "u1" };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});
afterEach(() => vi.useRealTimers());

describe("manageMode", () => {
  const t = { status: "registration", firstGameAt: first };
  it("a manager gets the registration view before the first game and the live view from it", () => {
    expect(manageMode(t, { manager: true, now })).toBe("registration");
    expect(manageMode({ ...t, status: "live" }, { manager: true, now })).toBe("registration");
    expect(manageMode({ ...t, status: "live" }, { manager: true, now: new Date(first) })).toBe("live");
  });
  it("nobody else, and not once it has finished", () => {
    expect(manageMode(t, { manager: false, now })).toBeNull();
    expect(manageMode({ ...t, status: "finished" }, { manager: true, now })).toBeNull();
  });
  it("draft, seeding and scheduled are the registration view", () => {
    for (const status of ["draft", "seeding", "scheduled"]) expect(manageMode({ ...t, status }, { manager: true, now })).toBe("registration");
  });
});

describe("the Manage tab's words", () => {
  it("has the five stages in the app's order", () => {
    expect(hostStages).toEqual(["Draft", "Registration", "Seeding", "Schedule published", "Live at first game"]);
  });
  it("says how long ago", () => {
    expect(agoText("2027-01-02T11:59:50.000Z", now)).toBe("just now");
    expect(agoText("2027-01-02T11:25:00.000Z", now)).toBe("35 min ago");
    expect(agoText("2027-01-02T10:00:00.000Z", now)).toBe("2 h ago");
    expect(agoText("2027-01-01T10:00:00.000Z", now)).toBe("yesterday");
    expect(agoText("2026-12-30T12:00:00.000Z", now)).toBe("3 days ago");
    expect(agoText(null, now)).toBe("");
  });
  it("words an application, leaving out what is unknown", () => {
    expect(applicationDetail({ divisionLabel: "Club Women", entry: { roster: roster(16) as never, updatedAt: "2027-01-02T10:00:00.000Z" }, now })).toBe("Club Women · roster 16 · applied 2 h ago");
    expect(applicationDetail({ divisionLabel: "Club Women", entry: undefined, now })).toBe("Club Women");
  });
  it("words each kind of activity", () => {
    const o = { divisionLabel: "Club Women", players: 15 };
    expect(activityText("applied", o)).toBe("applied to Club Women");
    expect(activityText("accepted", o)).toBe("was accepted");
    expect(activityText("waitlisted", o)).toBe("was waitlisted");
    expect(activityText("rosterNamed", o)).toBe("named their roster (15 players)");
    expect(activityText("inviteAccepted", o)).toBe("accepted your invite");
  });
  it("counts the accepted teams still short of a roster per division", () => {
    const d = div("d1", "women", 4, 5);
    const es = [entry("a", "accepted", { roster: roster(5) }), entry("b", "accepted", { roster: roster(2) }), entry("c", "applied", { roster: [] })];
    expect(divisionRow(d, es as never, { accepted: 2, capacity: 4, applied: 1, waitlist: 0 })).toMatchObject({ name: "Club Women", accepted: 2, capacity: 4, applied: 1, rostersShort: 1 });
  });
});

describe("who gets Manage", () => {
  it("the host's managers get it as the first tab and open on it", () => {
    view();
    const tabs = within(screen.getByRole("navigation", { name: "Sections" })).getAllByRole("button");
    expect(tabs[0]).toHaveTextContent("Manage");
    expect(tabs[0]).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("You're hosting")).toBeInTheDocument();
    expect(region("Event status")).not.toBeNull();
  });

  it.each([
    ["a team admin", { manager: false, myAdminTeams: [{ id: "t9", name: "Hawks", kind: "team" }], myTeams: [{ id: "t9" }] }],
    ["a viewer", { manager: false }],
    ["a visitor", { manager: false, visitor: true, user: null }],
  ])("%s never sees it", (_who, over) => {
    view(over);
    expect(screen.queryByRole("button", { name: "Manage" })).toBeNull();
    expect(screen.queryByText("You're hosting")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close registration" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Accept Kestrel" })).toBeNull();
    expect(screen.queryByText("Copy link")).toBeNull();
  });

  it("a finished event has no Manage tab and the Overview keeps Run your event", () => {
    view({ t: { status: "finished" } });
    expect(screen.queryByRole("button", { name: "Manage" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Run your event" })).toBeInTheDocument();
  });

  it("Run your event and the chats moved to Manage: the Overview no longer repeats them", () => {
    view();
    expect(screen.getByRole("heading", { name: "Run your event" })).toBeInTheDocument();
    expect(screen.getByText("organizer chats")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Sections" })).getByRole("button", { name: "Overview" }));
    expect(screen.queryByRole("heading", { name: "Run your event" })).toBeNull();
    expect(screen.queryByText("organizer chats")).toBeNull();
    expect(screen.getByRole("heading", { name: "Details" })).toBeInTheDocument();
  });
});

describe("badge, stage bar and actions", () => {
  it("shows the stage, when registration closes and the stage bar with Registration current", () => {
    view();
    expect(screen.getByText(/Registration open · closes Sat, Jan 9/)).toBeInTheDocument();
    const bar = screen.getByRole("list", { name: "Event stages" });
    expect(within(bar).getAllByRole("listitem")).toHaveLength(5);
    expect(within(bar).getByText("Registration").closest("li")).toHaveAttribute("aria-current", "step");
    expect(within(bar).getByText("Draft").closest("li")).not.toHaveAttribute("aria-current");
  });

  it("the actions are in order: Close registration, Invite teams, Post an update, Format & divisions", () => {
    view();
    const row = screen.getByRole("group", { name: "Actions" });
    const labels = [...row.querySelectorAll("button, a")].map((x) => x.textContent);
    expect(labels).toEqual(["Close registration", "Invite teams", "Post an update", "Format & divisions"]);
    expect(within(row).getByRole("link", { name: "Format & divisions" })).toHaveAttribute("href", "/tournaments/ev1/edit");
  });

  it("Close registration asks first, then uses the existing status route", async () => {
    view();
    fireEvent.click(within(screen.getByRole("group", { name: "Actions" })).getByRole("button", { name: "Close registration" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: "Close registration" }));
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/status");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "PUT", body: { status: "seeding" } });
  });

  it("declining the confirm changes nothing", async () => {
    confirm.mockResolvedValue(false);
    view();
    const btn = within(screen.getByRole("group", { name: "Actions" })).getByRole("button", { name: "Close registration" });
    fireEvent.click(btn);
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(callApi).not.toHaveBeenCalled();
  });

  it("each stage has its own status button (or none)", () => {
    const { unmount } = view({ t: { status: "draft" } });
    expect(within(screen.getByRole("group", { name: "Actions" })).getByRole("button", { name: "Publish and open registration" })).toBeEnabled();
    expect(screen.queryByText(/closes/)).toBeNull();
    unmount();
    const seeding = view({ t: { status: "seeding" } });
    expect(within(screen.getByRole("group", { name: "Actions" })).getByRole("button", { name: "Reopen registration" })).toBeInTheDocument();
    seeding.unmount();
    view({ t: { status: "scheduled" } });
    const row = screen.getByRole("group", { name: "Actions" });
    expect(within(row).queryByRole("button", { name: /registration/i })).toBeNull();
    expect(within(row).queryByRole("button", { name: "Invite teams" })).toBeNull();
  });

  it("a draft with no divisions can't be published yet", () => {
    view({ t: { status: "draft" }, divisions: [] });
    expect(within(screen.getByRole("group", { name: "Actions" })).getByRole("button", { name: "Publish and open registration" })).toBeDisabled();
  });

  it("Invite teams opens the existing team search", () => {
    view();
    expect(screen.queryByRole("heading", { name: "Invite a team" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Invite teams" }));
    expect(screen.getByRole("heading", { name: "Invite a team" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Invite teams" })).toHaveAttribute("aria-expanded", "true");
  });

  it("Post an update is only for who may post on the host's page, and not for a draft", () => {
    view({ host: { id: "h1", members: {}, memberIds: [] } });
    expect(screen.queryByRole("button", { name: "Post an update" })).toBeNull();
  });
  it("a draft has no Post an update", () => {
    view({ t: { status: "draft" } });
    expect(screen.queryByRole("button", { name: "Post an update" })).toBeNull();
  });
});

describe("the counts", () => {
  it("shows accepted of capacity, to review (attention), waitlist and rosters ready", () => {
    view({
      entries: [entry("a", "accepted", { roster: roster(3) }), entry("b", "accepted", { roster: roster(1) }), ...applied(), entry("w", "waitlisted")],
    });
    const tiles = screen.getByRole("region", { name: "Registration counts" });
    const tile = (label: string) => within(tiles).getByText(label).closest(".dash-stat") as HTMLElement;
    expect(tile("Accepted")).toHaveTextContent(/^Accepted2of 6$/);
    expect(tile("To review")).toHaveTextContent("2");
    expect(tile("To review")).toHaveClass("dash-stat-attention");
    expect(tile("To review")).toHaveTextContent("Waiting on you");
    expect(tile("Waitlist")).toHaveTextContent("1");
    expect(tile("Rosters ready")).toHaveTextContent(/^Rosters ready1of 2$/);
  });

  it("to review is not flagged when nothing is waiting", () => {
    view({ entries: [entry("a", "accepted")] });
    const tile = within(screen.getByRole("region", { name: "Registration counts" })).getByText("To review").closest(".dash-stat") as HTMLElement;
    expect(tile).not.toHaveClass("dash-stat-attention");
  });
});

describe("Needs you", () => {
  it("lists each application with its division, roster and when, and Accept, Waitlist, Decline", () => {
    view({ entries: applied() });
    const card = needsCard();
    expect(within(card).getByRole("heading", { name: "Needs you · 2 applications" })).toBeInTheDocument();
    const rows = within(card).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Kestrel");
    expect(rows[0]).toHaveTextContent("Club Women · roster 16 · applied 2 h ago");
    expect(rows[1]).toHaveTextContent("Harbor");
    expect(rows[1]).toHaveTextContent("Club Mixed · roster 12 · applied yesterday");
    for (const name of ["Accept", "Waitlist", "Decline"]) expect(within(rows[0]).getByRole("button", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
  });

  it("Accept, Waitlist and Decline use the existing entry status route", async () => {
    view({ entries: applied() });
    fireEvent.click(within(needsCard()).getByRole("button", { name: "Accept Kestrel" }));
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(1));
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/entries/Kestrel/status");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "PUT", body: { status: "accepted" } });
    await waitFor(() => expect(within(needsCard()).getByRole("button", { name: "Waitlist Harbor" })).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(within(needsCard()).getByRole("button", { name: "Waitlist Harbor" }));
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(2));
    expect(callApi.mock.calls[1][2]).toMatchObject({ body: { status: "waitlisted" } });
    await waitFor(() => expect(within(needsCard()).getByRole("button", { name: "Decline Harbor" })).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(within(needsCard()).getByRole("button", { name: "Decline Harbor" }));
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(3));
    expect(callApi.mock.calls[2][2]).toMatchObject({ body: { status: "declined" } });
  });

  it("a double click on Accept decides once, and the row's buttons are disabled while it is out", async () => {
    let resolve: (v: unknown) => void = () => {};
    callApi.mockImplementation(() => new Promise((r) => (resolve = r)));
    view({ entries: applied() });
    const accept = within(needsCard()).getByRole("button", { name: "Accept Kestrel" });
    fireEvent.click(accept);
    fireEvent.click(accept);
    expect(callApi).toHaveBeenCalledTimes(1);
    expect(accept).toHaveAttribute("aria-disabled", "true");
    expect(within(needsCard()).getByRole("button", { name: "Waitlist Kestrel" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(accept);
    expect(callApi).toHaveBeenCalledTimes(1);
    await act(async () => resolve({}));
    await waitFor(() => expect(within(needsCard()).getByRole("button", { name: "Accept Kestrel" })).not.toHaveAttribute("aria-disabled"));
  });

  it("a failed decision shows the API's error and frees the buttons", async () => {
    const { ApiError } = await import("@/lib/client");
    callApi.mockRejectedValue(new ApiError("That division is full.", 409, "conflict"));
    view({ entries: applied() });
    fireEvent.click(within(needsCard()).getByRole("button", { name: "Decline Kestrel" }));
    expect(await screen.findByText("That division is full.")).toBeInTheDocument();
    expect(within(needsCard()).getByRole("button", { name: "Decline Kestrel" })).not.toHaveAttribute("aria-disabled");
  });

  it("a full division has no Accept, and says why", () => {
    const full = [entry("a", "accepted"), entry("b", "accepted"), entry("Granite", "applied", { divisionId: "d2" })];
    view({ divisions: [div("d1", "women", 4), div("d2", "mixed", 2)], entries: [entry("m1", "accepted", { divisionId: "d2" }), entry("m2", "accepted", { divisionId: "d2" }), entry("Granite", "applied", { divisionId: "d2" }), ...full.slice(0, 0)] });
    const row = within(needsCard()).getAllByRole("listitem")[0];
    expect(row).toHaveTextContent("Granite");
    expect(within(row).queryByRole("button", { name: /^Accept/ })).toBeNull();
    expect(row).toHaveTextContent("Club Mixed is full (2 of 2).");
    expect(within(row).getByRole("button", { name: "Waitlist Granite" })).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Decline Granite" })).toBeInTheDocument();
  });

  it("is hidden when nothing is waiting on the host", () => {
    view({ entries: [entry("a", "accepted")] });
    expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull();
  });

  it("while the entries load, no counts or applications show", () => {
    view({ entriesLoaded: false });
    expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull();
    expect(screen.getByText("Loading entries…")).toBeInTheDocument();
  });
});

describe("divisions and activity", () => {
  it("shows each division's places, applications, waitlist and rosters short", () => {
    view({ entries: [entry("a", "accepted", { roster: roster(1) }), entry("b", "accepted"), ...applied(), entry("w", "waitlisted")] });
    const table = screen.getByRole("table", { name: "Divisions" });
    const rows = within(table).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Club Women");
    expect(rows[1]).toHaveTextContent("2 / 4");
    expect(within(rows[1]).getAllByRole("cell").map((c) => c.textContent)).toEqual(["2 / 4", "1", "1", "1"]);
    expect(rows[2]).toHaveTextContent("Club Mixed");
  });

  it("shows recent activity newest first, and an empty state", () => {
    const { unmount } = view({ entries: applied() });
    const card = screen.getByRole("region", { name: "Recent activity" });
    const items = within(card).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Kestrel");
    expect(items[0]).toHaveTextContent("applied to Club Women · 2 h ago");
    expect(items[1]).toHaveTextContent("Harbor");
    expect(items[1]).toHaveTextContent("applied to Club Mixed · yesterday");
    unmount();
    view({ entries: [] });
    expect(screen.getByText("New applications and roster changes show here as they come in.")).toBeInTheDocument();
  });
});

describe("the registration link", () => {
  const writeText = vi.fn();
  beforeEach(() => {
    writeText.mockReset();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  });

  it("copies the event's link and says so", async () => {
    writeText.mockResolvedValue(undefined);
    view();
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://site.test/tournaments/ev1"));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
  });

  it("falls back to selecting and copying when the clipboard is refused", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    const exec = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", { value: exec, configurable: true });
    view();
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(exec).toHaveBeenCalledWith("copy");
  });

  it("says so when nothing works", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    Object.defineProperty(document, "execCommand", { value: vi.fn().mockReturnValue(false), configurable: true });
    view();
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText(/Couldn't copy the link/)).toBeInTheDocument();
  });

  it("a draft has no public page to share yet", () => {
    view({ t: { status: "draft" } });
    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
  });
});

describe("no fees", () => {
  it("nothing on Manage mentions a fee or money, even for an event that has them", () => {
    view({ t: { bidFee: { amountCents: 5000, currency: "usd", instructions: "" }, teamFee: { amountCents: 5000, currency: "usd", instructions: "" } }, entries: [...applied(), entry("a", "accepted")] });
    const page = screen.getByRole("region", { name: "Registration counts" }).closest(".manage") as HTMLElement;
    const head = within(screen.getByRole("region", { name: "Event status" }));
    expect(head.queryByText(/fee|\$/i)).toBeNull();
    expect(within(page).queryByText(/\$\d/)).toBeNull();
    expect(within(needsCard()).queryByText(/fee|paid/i)).toBeNull();
  });
});

// Parity decisions (2026-12-03) and QA defects M1, m1.
describe("the opening tab (QA M1)", () => {
  const props = (over: Record<string, unknown>, open?: { tab?: string }) => <TournamentView s={makeState(over) as never} open={open} />;
  const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

  it("lands on Manage when the host's team doc arrives after the tournament's, not the viewer Overview", () => {
    const { rerender } = render(props({ manager: false }));
    expect(screen.queryByRole("button", { name: "Manage" })).toBeNull();
    expect(pressed("Overview")).toBe("true");
    rerender(props({ manager: true }));
    expect(pressed("Manage")).toBe("true");
    expect(pressed("Overview")).toBe("false");
    expect(screen.getByText("You're hosting")).toBeInTheDocument();
  });

  it("keeps a tab the user already chose when manager status arrives", () => {
    const { rerender } = render(props({ manager: false }));
    fireEvent.click(screen.getByRole("button", { name: "News" }));
    rerender(props({ manager: true }));
    expect(pressed("News")).toBe("true");
    expect(pressed("Manage")).toBe("false");
  });

  it("keeps the tab a link asked for (?tab=schedule)", () => {
    const division = { ...div("d1", "women"), teams: [] };
    const { rerender } = render(props({ manager: false, division, myUpcoming: [] }, { tab: "schedule" }));
    rerender(props({ manager: true, division, myUpcoming: [] }, { tab: "schedule" }));
    expect(pressed("Schedule")).toBe("true");
  });
});

describe("registration actions (parity)", () => {
  it("Reopen registration is a primary button", () => {
    view({ t: { status: "seeding" } });
    expect(within(screen.getByRole("group", { name: "Actions" })).getByRole("button", { name: "Reopen registration" })).toHaveClass("btn-primary");
  });

  it("Invite teams only for an event that takes teams", () => {
    const { unmount } = view({ t: { entryType: "players" } });
    expect(screen.queryByRole("button", { name: "Invite teams" })).toBeNull();
    unmount();
    view();
    expect(screen.getByRole("button", { name: "Invite teams" })).toBeInTheDocument();
  });

  it("inside Manage, Run your event has no open, close or reopen buttons: the Manage row's are the only ones (QA m1)", () => {
    const { unmount } = view();
    expect(screen.getAllByRole("button", { name: "Close registration" })).toHaveLength(1);
    const run = screen.getByRole("heading", { name: "Run your event" }).closest("section") as HTMLElement;
    expect(within(run).queryByRole("button", { name: /registration/i })).toBeNull();
    unmount();
    const draft = view({ t: { status: "draft" } });
    expect(screen.getAllByRole("button", { name: "Publish and open registration" })).toHaveLength(1);
    draft.unmount();
    view({ t: { status: "seeding" } });
    expect(screen.getAllByRole("button", { name: "Reopen registration" })).toHaveLength(1);
  });

  it("outside Manage (a finished event's Overview) Run your event is unchanged", () => {
    view({ t: { status: "finished" } });
    expect(screen.getByRole("heading", { name: "Run your event" })).toBeInTheDocument();
  });
});

describe("Needs you (parity)", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => entry(`T${i}`, "applied"));

  it("shows the first 3 and See N more, which opens the Teams tab", () => {
    view({ divisions: [div("d1", "women", 20)], entries: many(5) });
    const card = needsCard();
    expect(within(card).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(within(card).getByRole("button", { name: "See 2 more" }));
    expect(screen.getByRole("button", { name: "Teams" })).toHaveAttribute("aria-pressed", "true");
  });

  it("3 or fewer have no See more", () => {
    view({ divisions: [div("d1", "women", 20)], entries: many(3) });
    expect(within(needsCard()).queryByRole("button", { name: /See \d+ more/ })).toBeNull();
  });
});

describe("the link button (parity)", () => {
  it("Copy link becomes Link copied", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    view();
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByRole("button", { name: "Link copied" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
  });
});
