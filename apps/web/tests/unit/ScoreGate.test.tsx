import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Tournament dashboard B (website): no score comes before its game. Report score and Set final score are
// disabled before the game starts, with the reason (the API's own words); from the start they work, and the
// API's 412s ("This game hasn't started yet.", "The event goes live at its first game.") show as the error.
// canScoreGame and isTournamentLive are @stall10/shared's; the API checks it all again.

const callApi = vi.fn();
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: undefined, error: null }) }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => vi.fn().mockResolvedValue(true) }));

import { ApiError } from "@/lib/client";
import { GameCard } from "@/components/tournaments/TournamentGames";
import { eventNotLiveMessage, gameNotStartedMessage, scoreBlockedReason } from "@/lib/tournamentDashboard";

const startsAt = new Date("2027-01-09T15:00:00.000Z");
const game = (over: Record<string, unknown> = {}) =>
  ({ id: "g1", order: 0, stage: "pool", round: 1, label: "Pool A", pool: "A", field: 1, startsAt, teamA: "a", teamB: "b", sourceA: null, sourceB: null, status: "scheduled", scoreA: null, scoreB: null, report: null, ifNeeded: false, ...over }) as never;

function state(over: Record<string, unknown> = {}) {
  const g = game();
  return {
    id: "ev1",
    divisionId: "d1",
    user: { uid: "u1" },
    t: { status: "live", firstGameAt: startsAt.toISOString(), startsOn: "2027-01-09T05:00:00.000Z" },
    manager: false,
    captainOf: new Set(["a"]),
    games: [g],
    teamName: (id: string | null) => (id === "a" ? "Sirens" : id === "b" ? "Kestrel" : "TBD"),
    liveOf: () => null,
    canKeepLive: () => false,
    live: { error: null, stopping: false, setError: vi.fn(), setLive: vi.fn(), stopLive: vi.fn() },
    ...over,
  } as never;
}

beforeEach(() => {
  callApi.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("scoreBlockedReason", () => {
  const t = { status: "live", firstGameAt: startsAt.toISOString() };
  it("blocks before the game's own start, not at or after it", () => {
    expect(scoreBlockedReason({ startsAt }, t, startsAt.getTime() - 1)).toBe(gameNotStartedMessage);
    expect(scoreBlockedReason({ startsAt }, t, startsAt.getTime())).toBeNull();
    expect(scoreBlockedReason({ startsAt }, t, startsAt.getTime() + 3_600_000)).toBeNull();
  });
  it("a game without a time waits for the event's first game", () => {
    expect(scoreBlockedReason({ startsAt: null }, t, startsAt.getTime() - 1)).toBe(gameNotStartedMessage);
    expect(scoreBlockedReason({ startsAt: null }, t, startsAt.getTime())).toBeNull();
  });
  it("does not block without a tournament to read", () => {
    expect(scoreBlockedReason({ startsAt }, null, 0)).toBeNull();
  });
  it("names the API's two 412 messages", () => {
    expect(gameNotStartedMessage).toBe("This game hasn't started yet.");
    expect(eventNotLiveMessage).toBe("The event goes live at its first game.");
  });
});

describe("a captain's Report score", () => {
  it("is disabled before the game starts, with the reason", () => {
    vi.setSystemTime(new Date(startsAt.getTime() - 60_000));
    render(<GameCard s={state()} g={game()} />);
    const btn = screen.getByRole("button", { name: "Report score" });
    expect(btn).toBeDisabled();
    expect(screen.getByText(gameNotStartedMessage)).toBeInTheDocument();
    expect(btn).toHaveAccessibleDescription(gameNotStartedMessage);
  });

  it("opens the score form once the game has started, and sends the report", async () => {
    vi.setSystemTime(new Date(startsAt.getTime() + 60_000));
    callApi.mockResolvedValue({});
    render(<GameCard s={state()} g={game()} />);
    expect(screen.queryByText(gameNotStartedMessage)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Report score" }));
    fireEvent.change(screen.getByLabelText("Score for Sirens"), { target: { value: "13" } });
    fireEvent.change(screen.getByLabelText("Score for Kestrel"), { target: { value: "11" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Report score" }).pop()!);
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/divisions/d1/games/g1/report");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "POST", body: { scoreA: 13, scoreB: 11 } });
  });

  it("shows the API's 412 as the error when the clocks disagree", async () => {
    vi.setSystemTime(new Date(startsAt.getTime() + 1000));
    callApi.mockRejectedValue(new ApiError(gameNotStartedMessage, 412, "failed_precondition"));
    render(<GameCard s={state()} g={game()} />);
    fireEvent.click(screen.getByRole("button", { name: "Report score" }));
    fireEvent.change(screen.getByLabelText("Score for Sirens"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Score for Kestrel"), { target: { value: "0" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Report score" }).pop()!);
    expect(await screen.findByText(gameNotStartedMessage)).toBeInTheDocument();
  });

  it("shows the live-gate 412 the same way", async () => {
    vi.setSystemTime(new Date(startsAt.getTime() + 1000));
    callApi.mockRejectedValue(new ApiError(eventNotLiveMessage, 412, "failed_precondition"));
    render(<GameCard s={state({ manager: true, captainOf: new Set() })} g={game()} />);
    fireEvent.click(screen.getByRole("button", { name: "Set final score" }));
    fireEvent.change(screen.getByLabelText("Score for Sirens"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Score for Kestrel"), { target: { value: "1" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Set final score" }).pop()!);
    expect(await screen.findByText(eventNotLiveMessage)).toBeInTheDocument();
  });
});

describe("the host's Set final score", () => {
  it("is disabled before the game starts, enabled from it", () => {
    vi.setSystemTime(new Date(startsAt.getTime() - 60_000));
    const s = state({ manager: true, captainOf: new Set() });
    const { unmount } = render(<GameCard s={s} g={game()} />);
    expect(screen.getByRole("button", { name: "Set final score" })).toBeDisabled();
    expect(screen.getByText(gameNotStartedMessage)).toBeInTheDocument();
    unmount();
    vi.setSystemTime(startsAt);
    render(<GameCard s={s} g={game()} />);
    expect(screen.getByRole("button", { name: "Set final score" })).toBeEnabled();
  });

  it("a game without a time waits for the event's first game", () => {
    vi.setSystemTime(new Date(startsAt.getTime() - 60_000));
    render(<GameCard s={state({ manager: true, captainOf: new Set() })} g={game({ startsAt: null })} />);
    expect(screen.getByRole("button", { name: "Set final score" })).toBeDisabled();
  });
});
