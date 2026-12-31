import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Tournament dashboard H2: the host's Manage tab, live view (from the event's first game). Round progress, the
// actions, Needs you (scores that differ; no score 20 minutes after a game's scheduled end), the round's games with
// Settle, Enter and Edit on the existing score dialogs, the Next step (seed the bracket) and today's counts. Every
// score action obeys the score gate. Team admins, viewers and visitors never see it. No fee shows.
// The app mirrors the labels, order and conditions (lib/hostManage.ts).

const callApi = vi.fn();
const openChat = vi.fn();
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
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => vi.fn().mockResolvedValue(true) }));
vi.mock("@/components/tournaments/TournamentChats", () => ({
  inChats: () => true,
  inCaptainsChannel: () => true,
  useOpenChat: () => ({ busy: false, error: "", open: openChat }),
  OrganizerChats: () => <section aria-label="Organizer chats">organizer chats</section>,
  TeamChatButton: () => null,
}));
vi.mock("@/components/tournaments/TournamentNews", () => ({ TournamentNews: () => <p>news tab</p>, NewsComposer: () => <button type="button">Post an update</button> }));

import { TournamentView } from "@/components/tournaments/TournamentPage";
import { currentRoundGames, endedAgoText, nextStep, roundGameAction, roundGameState } from "@/lib/hostManage";

const settings = { format: "poolsSingleElim", playersOnField: 7, poolCount: 1, gameMinutes: 75, breakMinutes: 15, scoreCap: 13, timeoutsPerHalf: 2, fields: 4, startsAt: "", idealEndsAt: null, laterDays: [], scoring: "points" };
const first = "2027-01-16T16:00:00.000Z";
const at = (hhmm: string) => new Date(`2027-01-16T${hhmm}:00.000Z`);
const now = new Date("2027-01-16T18:00:00.000Z");
const names: Record<string, string> = { s: "Sirens", k: "Kestrel", n: "Northside", d: "Driftwood", l: "Lantern", t: "Tailwind", gr: "Granite", c: "Cedar", x: "Xena", y: "Yarrow", p: "Pine", q: "Quail" };

const game = (id: string, order: number, a: string | null, b: string | null, startsAt: Date | null, over: Record<string, unknown> = {}) =>
  ({ id, order, stage: "pool", round: 1, label: "Pool A", pool: "A", field: order + 1, startsAt, teamA: a, teamB: b, sourceA: null, sourceB: null, status: "scheduled", scoreA: null, scoreB: null, report: null, ifNeeded: false, ...over }) as never;

const roundOne = () => [
  game("g1", 0, "s", "k", at("16:00"), { status: "done", scoreA: 13, scoreB: 11 }),
  game("g2", 1, "n", "d", at("17:30")),
  game("g3", 2, "l", "t", at("16:30"), { status: "reported", report: { byTeam: "l", scoreA: 13, scoreB: 11 } }),
  game("g4", 3, "gr", "c", at("16:00")),
  game("g6", 4, "p", "q", at("19:30")),
  game("g7", 5, null, "q", at("19:30")),
  game("g5", 6, "x", "y", at("20:00"), { round: 2 }),
];
// The running scores the server keeps: Northside is winning 9-7 now; Tailwind's scorekeeper has Tailwind ahead of what Lantern reported.
const lives = () =>
  new Map<string, unknown>([
    ["g2", { scoreA: 9, scoreB: 7, updatedAt: now.toISOString() }],
    ["g3", { scoreA: 11, scoreB: 13, updatedAt: now.toISOString() }],
  ]);

function makeState(over: { t?: object; games?: unknown[]; [k: string]: unknown } = {}) {
  const { t, games = roundOne(), ...rest } = over;
  const liveById = lives();
  const liveOf = (g: { id: string; status: string }) => (g.status === "scheduled" && g.id === "g2" ? { scoreA: 9, scoreB: 7 } : null);
  const division = { id: "d1", division: "women", level: "club", maxTeams: 8, minRoster: 5, settings, seeds: Object.keys(names), captains: {}, placements: [], teams: [] };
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
      director: null,
      bidFee: null,
      teamFee: null,
      divisions: [{ id: "d1" }],
      ...t,
    },
    divisions: [division],
    division,
    divisionId: "d1",
    selectDivision: vi.fn(),
    entries: [],
    entryOf: () => null,
    entriesIn: () => [],
    entriesWith: () => [],
    myTeams: [],
    myAdminTeams: [],
    myEntries: [],
    teamsToEnter: [],
    myActiveEntry: null,
    myTeamIds: new Set<string>(),
    teamName: (id: string | null | undefined) => (id ? (names[id] ?? id) : "TBD"),
    captainOf: new Set<string>(),
    games,
    gamesLoaded: true,
    published: true,
    liveById,
    liveOf,
    liveGames: (games as Array<{ id: string; status: string }>).filter((g) => liveOf(g) !== null),
    canKeepLive: () => true,
    live: { error: null, stopping: false, setError: vi.fn(), setLive: vi.fn(), stopLive: vi.fn() },
    myUpcoming: [],
    ...rest,
  };
}

const view = (o: Parameters<typeof makeState>[0] = {}) => render(<TournamentView s={makeState(o) as never} />);
const needsCard = () => screen.getByRole("region", { name: "Needs you" });
const table = () => screen.getByRole("table", { name: "Games this round" });
const rowOf = (name: string) => within(table()).getByRole("rowheader", { name }).closest("tr") as HTMLElement;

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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});
afterEach(() => vi.useRealTimers());

describe("the live Manage view's words", () => {
  const all = roundOne() as never as Parameters<typeof currentRoundGames>[0];
  it("the round is the first unfinished game's, and an if-needed game that isn't needed is left out", () => {
    expect(currentRoundGames(all).map((g) => g.id)).toEqual(["g1", "g2", "g3", "g4", "g6", "g7"]);
    const done = (all as never as Array<Record<string, unknown>>).map((g) => ({ ...g, status: "done", scoreA: 1, scoreB: 0 })) as never;
    expect(currentRoundGames(done).map((g) => g.id)).toEqual(["g5"]);
    expect(currentRoundGames([])).toEqual([]);
  });
  it("words how long ago a game should have ended", () => {
    expect(endedAgoText({ startsAt: at("16:00") }, 75, now)).toBe("Ended about 45 min ago");
    expect(endedAgoText({ startsAt: null }, 75, now)).toBe("");
  });
  it("a game's row action: Settle, Enter, Edit; none without both teams", () => {
    const g = (id: string) => all.find((x) => x.id === id)!;
    expect(roundGameAction({ g: g("g3"), state: "scoresDiffer", games: all })?.label).toBe("Settle");
    expect(roundGameAction({ g: g("g4"), state: "noScore", games: all })?.label).toBe("Enter");
    expect(roundGameAction({ g: g("g6"), state: "scheduled", games: all })?.label).toBe("Enter");
    expect(roundGameAction({ g: g("g1"), state: "final", games: all })?.label).toBe("Edit");
    expect(roundGameAction({ g: g("g2"), state: "live", games: all })).toMatchObject({ kind: "live", label: "Edit" });
    expect(roundGameAction({ g: g("g7"), state: "scheduled", games: all })).toBeNull();
    expect(roundGameState({ g: g("g1"), live: false, needs: null })).toBe("final");
    expect(roundGameState({ g: g("g3"), live: false, needs: "scoresDiffer" })).toBe("scoresDiffer");
    expect(roundGameState({ g: g("g2"), live: true, needs: null })).toBe("live");
    expect(roundGameState({ g: g("g6"), live: false, needs: null })).toBe("scheduled");
  });
  it("the next step needs a bracket waiting on its pools, and is enabled once the pools are final", () => {
    const bracket = game("b1", 9, null, null, at("21:00"), { stage: "winners", round: 1, pool: null, sourceA: { type: "pool", pool: "A", rank: 1 }, sourceB: { type: "pool", pool: "A", rank: 2 } });
    const poolDone = [game("a", 0, "s", "k", at("16:00"), { status: "done", scoreA: 13, scoreB: 2 })];
    expect(nextStep(poolDone as never)).toBeNull();
    expect(nextStep([...poolDone, bracket] as never)).toMatchObject({ enabled: true, reason: null });
    const poolOpen = [game("a", 0, "s", "k", at("16:00")), bracket];
    expect(nextStep(poolOpen as never)).toMatchObject({ enabled: false, reason: "Available when pools are final." });
  });
});

describe("who gets the live Manage view", () => {
  it("the host's managers open on Manage, the live view, from the first game", () => {
    view();
    const tabs = within(screen.getByRole("navigation", { name: "Sections" })).getAllByRole("button");
    expect(tabs[0]).toHaveTextContent("Manage");
    expect(tabs[0]).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("You're hosting")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Needs you" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Event stages" })).toBeNull();
  });

  it("before the first game a 'live' event is still the registration view", () => {
    vi.setSystemTime(new Date("2027-01-16T15:00:00.000Z"));
    view();
    expect(screen.getByRole("list", { name: "Event stages" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Games this round" })).toBeNull();
  });

  it("a finished event has no Manage tab", () => {
    view({ t: { status: "finished" } });
    expect(screen.queryByRole("button", { name: "Manage" })).toBeNull();
  });

  it.each([
    ["a team admin", { manager: false, myAdminTeams: [{ id: "t9", name: "Hawks", kind: "team" }], myTeams: [{ id: "t9" }] }],
    ["a viewer", { manager: false }],
    ["a visitor", { manager: false, visitor: true, user: null }],
  ])("%s gets the viewer live dashboard, never Manage or a score action for others", (_who, over) => {
    view(over);
    expect(screen.queryByRole("button", { name: "Manage" })).toBeNull();
    expect(screen.queryByText("You're hosting")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Set final score/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Enter score/ })).toBeNull();
    expect(screen.queryByRole("table", { name: "Games this round" })).toBeNull();
    expect(screen.getByRole("region", { name: "Live now" })).toBeInTheDocument();
  });
});

describe("progress and actions", () => {
  it("shows the round and the games final", () => {
    view();
    const bar = screen.getByRole("progressbar", { name: /progress/ });
    expect(bar).toHaveAttribute("aria-valuetext", "1 of 7 games final");
    expect(screen.getByText("Round 1 of 2")).toBeInTheDocument();
  });

  it("has Post an update, Message all captains and Edit schedule, in that order", () => {
    view();
    const labels = [...screen.getByRole("group", { name: "Actions" }).querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).toEqual(["Post an update", "Message all captains", "Edit schedule"]);
  });

  it("Message all captains opens the existing Captains' channel", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Message all captains" }));
    expect(openChat).toHaveBeenCalledWith("/v1/tournaments/ev1/chats/captains");
  });

  it("Edit schedule opens the existing Schedule tab", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Edit schedule" }));
    expect(screen.queryByText("You're hosting")).toBeNull();
    expect(screen.getByRole("button", { name: "Schedule" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Needs you", () => {
  it("lists scores that differ and games with no score 20 minutes after their scheduled end, in game order", () => {
    view();
    const card = needsCard();
    expect(within(card).getByRole("heading", { name: "Needs you · 2" })).toBeInTheDocument();
    const rows = within(card).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Scores differ");
    expect(rows[0]).toHaveTextContent("Lantern vs Tailwind · Field 3");
    expect(rows[0]).toHaveTextContent("Lantern reported Lantern 13, Tailwind 11");
    expect(rows[0]).toHaveTextContent("Live count 11–13");
    expect(within(rows[0]).getByRole("button", { name: "Set final score" })).toBeInTheDocument();
    expect(within(rows[0]).getByRole("button", { name: "Message captains" })).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent("No score yet");
    expect(rows[1]).toHaveTextContent("Granite vs Cedar · Field 4");
    expect(rows[1]).toHaveTextContent("Ended about 45 min ago");
    expect(within(rows[1]).getByRole("button", { name: "Enter score" })).toBeInTheDocument();
  });

  it("a game is flagged only once its end plus 20 minutes has passed (the division's game length)", () => {
    // g4 started 16:00, 75 min long: ends 17:15, flagged from 17:35.
    vi.setSystemTime(new Date("2027-01-16T17:34:00.000Z"));
    const { unmount } = view();
    expect(within(needsCard()).queryByText("Granite vs Cedar · Field 4")).toBeNull();
    unmount();
    vi.setSystemTime(new Date("2027-01-16T17:35:00.000Z"));
    view();
    expect(within(needsCard()).getByText("Granite vs Cedar · Field 4")).toBeInTheDocument();
  });

  it("is hidden when nothing needs the host", () => {
    view({ games: [game("g1", 0, "s", "k", at("16:00"), { status: "done", scoreA: 13, scoreB: 11 })] });
    expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull();
  });

  it("Set final score opens the existing host score form and sets the score", async () => {
    view();
    fireEvent.click(within(needsCard()).getByRole("button", { name: "Set final score" }));
    expect(await screen.findByRole("heading", { name: "Set final score" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Score for Lantern"), { target: { value: "13" } });
    fireEvent.change(screen.getByLabelText("Score for Tailwind"), { target: { value: "11" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Set final score" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/divisions/d1/games/g3/score");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "PUT", body: { scoreA: 13, scoreB: 11 } });
  });

  it("Enter score opens the same form for the game with no score", async () => {
    view();
    fireEvent.click(within(needsCard()).getByRole("button", { name: "Enter score" }));
    fireEvent.change(await screen.findByLabelText("Score for Granite"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Score for Cedar"), { target: { value: "12" } });
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: /Set final score/ }).pop()!);
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/divisions/d1/games/g4/score");
  });

  it("Message captains opens the existing Captains' channel", () => {
    view();
    fireEvent.click(within(needsCard()).getAllByRole("button", { name: "Message captains" })[0]);
    expect(openChat).toHaveBeenCalledWith("/v1/tournaments/ev1/chats/captains");
  });

  it("shows the API's refusal (the gate's 412) as the form's error", async () => {
    const { ApiError } = await import("@/lib/client");
    callApi.mockRejectedValue(new ApiError("This game hasn't started yet.", 412, "failed_precondition"));
    view();
    fireEvent.click(within(needsCard()).getByRole("button", { name: "Set final score" }));
    fireEvent.change(await screen.findByLabelText("Score for Lantern"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Score for Tailwind"), { target: { value: "0" } });
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: /Set final score/ }).pop()!);
    expect(await screen.findByText("This game hasn't started yet.")).toBeInTheDocument();
  });
});

describe("the round's games", () => {
  it("lists the current round's games with field, score, status and an action each", () => {
    view();
    const rows = within(table()).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(6);
    expect(rowOf("Sirens vs Kestrel")).toHaveTextContent("F1");
    expect(rowOf("Sirens vs Kestrel")).toHaveTextContent("13–11");
    expect(rowOf("Sirens vs Kestrel")).toHaveTextContent("Final");
    expect(within(rowOf("Sirens vs Kestrel")).getByRole("button", { name: /^Edit/ })).toBeInTheDocument();
    expect(rowOf("Northside vs Driftwood")).toHaveTextContent("9–7");
    expect(rowOf("Northside vs Driftwood")).toHaveTextContent("Live");
    expect(within(rowOf("Northside vs Driftwood")).getByRole("button", { name: /^Edit/ })).toBeInTheDocument();
    expect(rowOf("Lantern vs Tailwind")).toHaveTextContent("Scores differ");
    expect(within(rowOf("Lantern vs Tailwind")).getByRole("button", { name: /^Settle/ })).toBeInTheDocument();
    expect(rowOf("Granite vs Cedar")).toHaveTextContent("No score");
    expect(within(rowOf("Granite vs Cedar")).getByRole("button", { name: /^Enter/ })).toBeInTheDocument();
    // Round 2's game is not in this round.
    expect(within(table()).queryByText("Xena vs Yarrow")).toBeNull();
  });

  it("a game without both teams has no action", () => {
    view();
    expect(within(rowOf("TBD vs Quail")).queryByRole("button")).toBeNull();
  });

  it("Settle opens the host score form; Edit on a final says Correct the score", async () => {
    view();
    fireEvent.click(within(rowOf("Lantern vs Tailwind")).getByRole("button", { name: /^Settle/ }));
    expect(await screen.findByRole("heading", { name: "Set final score" })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(within(rowOf("Sirens vs Kestrel")).getByRole("button", { name: /^Edit/ }));
    expect(await screen.findByRole("heading", { name: "Correct the score" })).toBeInTheDocument();
  });

  it("Edit on a live game opens the existing live-score dialog", async () => {
    view();
    fireEvent.click(within(rowOf("Northside vs Driftwood")).getByRole("button", { name: /^Edit/ }));
    expect(await screen.findByRole("heading", { name: "Live score" })).toBeInTheDocument();
  });

  it("obeys the score gate: a game that has not started is disabled with the reason", () => {
    view();
    const enter = within(rowOf("Pine vs Quail")).getByRole("button", { name: /^Enter/ });
    expect(enter).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(enter);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(callApi).not.toHaveBeenCalled();
  });

  it("Full schedule opens the Schedule tab", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Full schedule" }));
    expect(screen.getByRole("button", { name: "Schedule" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Next step", () => {
  const bracket = () => game("b1", 20, null, null, at("21:00"), { stage: "winners", round: 1, pool: null, sourceA: { type: "pool", pool: "A", rank: 1 }, sourceB: { type: "pool", pool: "A", rank: 2 } });

  it("seeds the bracket once the pools are final, on the existing route", async () => {
    const pools = [game("a", 0, "s", "k", at("16:00"), { status: "done", scoreA: 13, scoreB: 2 }), bracket()];
    view({ games: pools });
    const card = screen.getByRole("region", { name: "Next step" });
    expect(within(card).getByRole("heading", { name: "Next: seed the bracket" })).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Seed bracket" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/divisions/d1/seed-bracket");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "POST" });
  });

  it("is disabled with the reason while a pool game is still to play", () => {
    view({ games: [game("a", 0, "s", "k", at("16:00")), bracket()] });
    const card = screen.getByRole("region", { name: "Next step" });
    const btn = within(card).getByRole("button", { name: "Seed bracket" });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(btn).toHaveAccessibleDescription("Available when pools are final.");
    fireEvent.click(btn);
    expect(callApi).not.toHaveBeenCalled();
  });

  it("has no card for a division with no bracket", () => {
    view();
    expect(screen.queryByRole("region", { name: "Next step" })).toBeNull();
  });
});

describe("Today and chats", () => {
  it("counts today's games: final, live, to settle and left", () => {
    view();
    const card = screen.getByRole("region", { name: "Today" });
    const tile = (label: string) => within(card).getByText(label).closest(".dash-stat") as HTMLElement;
    expect(tile("Final")).toHaveTextContent("1");
    expect(tile("Live")).toHaveTextContent("1");
    expect(tile("To settle")).toHaveTextContent("2");
    expect(tile("To settle")).toHaveClass("dash-stat-attention");
    // Seven games today (the TBD game counts), one final, one live.
    expect(tile("Left today")).toHaveTextContent("5");
  });

  it("shows the existing chats, and the host's last update with the final-scores note", () => {
    view();
    expect(screen.getByText("organizer chats")).toBeInTheDocument();
    const card = screen.getByRole("region", { name: "Scores & posts" });
    expect(within(card).getByText("Final scores post automatically.")).toBeInTheDocument();
    expect(within(card).getByText("No updates yet.")).toBeInTheDocument();
  });
});

// Parity decisions (2026-12-03).
describe("a locked score", () => {
  const later = () => game("lx", 30, null, null, at("21:00"), { stage: "winners", round: 1, pool: null, status: "reported", sourceA: { type: "winner", game: "g4" }, sourceB: null });
  const lockedText = "A later game has been played, so this score is locked.";

  it("Enter on a game a later game depends on is shown disabled with the reason, in Needs you and in its row", () => {
    view({ games: [...(roundOne() as unknown[]), later()] });
    const btn = within(needsCard()).getByRole("button", { name: "Enter score" });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(btn).toHaveAccessibleDescription(lockedText);
    fireEvent.click(btn);
    expect(screen.queryByRole("dialog")).toBeNull();
    const row = rowOf("Granite vs Cedar");
    const rowBtn = within(row).getByRole("button", { name: /^Enter/ });
    expect(rowBtn).toHaveAttribute("aria-disabled", "true");
    expect(rowBtn).toHaveAccessibleDescription(lockedText);
  });

  it("without a dependent game the same action is enabled", () => {
    view();
    expect(within(needsCard()).getByRole("button", { name: "Enter score" })).not.toHaveAttribute("aria-disabled");
  });

  it("roundGameAction marks Settle and Enter locked, and leaves a final game's Edit hidden", () => {
    const all = [...(roundOne() as unknown[]), later()] as never as Parameters<typeof currentRoundGames>[0];
    const g = (id: string) => all.find((x) => x.id === id)!;
    expect(roundGameAction({ g: g("g4"), state: "noScore", games: all })).toMatchObject({ label: "Enter", locked: true });
    expect(roundGameAction({ g: g("g4"), state: "scoresDiffer", games: all })).toMatchObject({ label: "Settle", locked: true });
    expect(roundGameAction({ g: g("g4"), state: "final", games: all })).toBeNull();
    expect(roundGameAction({ g: g("g6"), state: "scheduled", games: all })).toMatchObject({ locked: false });
  });
});

describe("the live view (parity)", () => {
  it("the live row's action is Edit and opens the live-score dialog", () => {
    view();
    expect(within(rowOf("Northside vs Driftwood")).getByRole("button", { name: /^Edit/ })).toBeInTheDocument();
  });

  it("the round list says No games yet. and links Full schedule", () => {
    view({ games: [] });
    expect(screen.getByText("No games yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Full schedule" })).toBeInTheDocument();
  });

  it("Next step always says when it is available", () => {
    const bracket = game("b1", 20, null, null, at("21:00"), { stage: "winners", round: 1, pool: null, sourceA: { type: "pool", pool: "A", rank: 1 }, sourceB: { type: "pool", pool: "A", rank: 2 } });
    view({ games: [game("a", 0, "s", "k", at("16:00"), { status: "done", scoreA: 13, scoreB: 2 }), bracket] });
    const card = screen.getByRole("region", { name: "Next step" });
    expect(within(card).getByText("Available when pools are final.")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Seed bracket" })).not.toHaveAttribute("aria-disabled", "true");
  });
});

describe("no fees", () => {
  it("nothing on the live Manage view mentions a fee", () => {
    view({ t: { bidFee: { amountCents: 5000, currency: "usd", instructions: "" }, teamFee: { amountCents: 5000, currency: "usd", instructions: "" } } });
    expect(screen.queryByText(/fee|\$\d/i)).toBeNull();
  });
});
