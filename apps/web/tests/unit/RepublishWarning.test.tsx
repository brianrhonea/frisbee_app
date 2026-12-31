import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// FMT1 follow-up: re-publishing a published division warns that 6-, 10- and 16-team pool play moves to
// the new format (the helper's wording is shared with the app); other divisions get only the old wording.
const ask = vi.fn();
const run = vi.fn();
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => ask }));
vi.mock("@/components/tournaments/useTournament", async () => {
  const actual = await vi.importActual<typeof import("@/components/tournaments/useTournament")>("@/components/tournaments/useTournament");
  return { ...actual, useAction: () => ({ busy: false, error: null, run }) };
});

import { engineSettings, scheduleFor } from "@stall10/shared";
import { ScheduleTab } from "@/components/tournaments/TournamentGames";
import { confirmMessage, newFormatNote } from "@/lib/formatChange";

type Shape = "old" | "new" | "none";
const rawSettings = (format: string, poolCount: number) => ({ format, poolCount, startsAt: "2027-01-02T09:00:00.000Z", fields: 2 });
/** Published games: what the engine generates now ("new"), or an earlier, different shape ("old"). */
function gamesOf(teams: number, poolCount: number, shape: Shape, played: boolean, format = "poolsPlacement") {
  if (shape === "none") return [];
  const seeds = Array.from({ length: teams }, (_, i) => `t${i + 1}`);
  const fresh = scheduleFor(seeds, engineSettings(rawSettings(format, poolCount))).games;
  const games = shape === "new" ? fresh : fresh.filter((g) => g.stage === "pool").slice(0, 3);
  return games.map((g, i) => ({ ...g, status: played && i === 0 ? "done" : "scheduled" }));
}

function state(teams: number, poolCount: number, published: boolean, played = false, format = "poolsPlacement", shape: Shape = "old") {
  const seeds = Array.from({ length: teams }, (_, i) => `t${i + 1}`);
  return {
    id: "ev1",
    manager: true,
    t: { kind: "tournament", entryType: "teams" },
    division: { id: "d1", division: "mixed", level: "club", name: "Mixed", seeds, teams: [], placements: [], settings: rawSettings(format, poolCount) },
    divisions: [],
    games: published ? gamesOf(teams, poolCount, shape, played, format) : [],
    published,
    myUpcoming: [],
    teamName: (id: string) => id,
    captainOf: new Set<string>(),
    liveOf: () => null,
    canKeepLive: () => false,
  } as never;
}

async function confirmText(s: never) {
  ask.mockResolvedValue(false);
  render(<ScheduleTab s={s} />);
  fireEvent.click(screen.getByRole("button", { name: /Regenerate schedule|Publish schedule/ }));
  await waitFor(() => expect(ask).toHaveBeenCalled());
  return ask.mock.calls[0][0] as { message: string; destructive: boolean };
}

beforeEach(() => {
  ask.mockReset();
  run.mockReset();
});

describe("republish warning", () => {
  it("16 teams in 4 pools mentions the new format and keeps the destructive confirm", async () => {
    const c = await confirmText(state(16, 4, true));
    expect(c.message).toContain("This division will switch to the new format for 16 teams: four pools of 4, crossovers into the quarterfinals, and a game for every place.");
    expect(c.message).toContain("Every game is regenerated from the current seeds.");
    expect(c.destructive).toBe(true);
  });

  it("keeps the scores-lost wording when scores were entered", async () => {
    const c = await confirmText(state(10, 2, true, true));
    expect(c.message).toContain("Scores already entered are lost");
    expect(c.message).toContain("for 10 teams: two pools of 5 and four crossovers; pool winners enter at the semifinals.");
  });

  it("16 teams in 4 pools already published in the new shape get no new-format sentence", async () => {
    const c = await confirmText(state(16, 4, true, false, "poolsPlacement", "new"));
    expect(c.message).not.toContain("new format");
    expect(c.message).toBe("Every game is regenerated from the current seeds.");
    expect(c.destructive).toBe(true);
  });

  it("8 teams in 2 pools does not mention a new format", async () => {
    const c = await confirmText(state(8, 2, true));
    expect(c.message).not.toContain("new format");
  });

  it("an unpublished division does not ask", async () => {
    ask.mockResolvedValue(true);
    render(<ScheduleTab s={state(16, 4, false)} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish schedule" }));
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("newFormatNote", () => {
  it("covers 6/1, 10/2 and 16/4 for pool play with placement only", () => {
    expect(newFormatNote("poolsPlacement", 6, 1)).toContain("one pool of 6, then semifinals, a final and placement games.");
    expect(newFormatNote("poolsPlacement", 10, 2)).toContain("two pools of 5");
    expect(newFormatNote("poolsPlacement", 16, 4)).toContain("four pools of 4");
    expect(newFormatNote("poolsPlacement", 12, 3)).toBe("");
    expect(newFormatNote("poolsPlacement", 16, 2)).toBe("");
    expect(newFormatNote("poolsSingleElim", 16, 4)).toBe("");
    expect(confirmMessage("a", "", "b")).toBe("a b");
  });
});
