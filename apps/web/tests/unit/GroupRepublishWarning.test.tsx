import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { engineSettings, scheduleFor } from "@stall10/shared";

// FMT1 follow-up on the group tournament editor: "Republish schedule" warns about the new format only
// when the games already published differ in shape from what the engine generates now.
const ask = vi.fn();
let games: unknown[] = [];
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => ask }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/client", () => ({ callApi: vi.fn() }));
vi.mock("@/lib/createOnce", () => ({ postNewEvent: vi.fn(), postWithId: vi.fn() }));
vi.mock("@/lib/live", () => ({
  useLiveDoc: () => ({ data: undefined, error: null }),
  useLiveQuery: (_path: string | null, _c: unknown, key: string) => ({ data: key === "games" ? games : [], error: null }),
}));
vi.mock("@/components/team/TeamContext", () => ({
  useTeamHub: () => ({ teamId: "g1", kind: "community", viewer: { state: "member", can: () => true, team: { id: "g1" } } }),
}));

import { TournamentEditorPage } from "@/components/team/group_tournaments/TournamentEditor";

const startsAt = "2027-01-02T09:00:00.000Z";
const teamsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, name: `Team ${i + 1}`, captainId: null, playerIds: [], playerNames: {} }));
let doc: Record<string, unknown>;

function docFor(n: number, pools: number) {
  return { id: "tr1", name: "Cup", status: "scheduled", settings: { format: "poolsPlacement", poolCount: pools, startsAt, fields: 2 }, teams: teamsOf(n) };
}
const freshGames = (n: number, pools: number) =>
  scheduleFor(teamsOf(n).map((t) => t.id), engineSettings({ format: "poolsPlacement", poolCount: pools, startsAt, fields: 2 })).games;

async function confirmText() {
  ask.mockResolvedValue(false);
  render(<TournamentEditorPage tournamentId="tr1" />);
  fireEvent.click(await screen.findByRole("button", { name: "Republish schedule" }));
  await waitFor(() => expect(ask).toHaveBeenCalled());
  return ask.mock.calls[0][0] as { message: string; destructive: boolean };
}

beforeEach(async () => {
  ask.mockReset();
  games = [];
  const live = await import("@/lib/live");
  vi.spyOn(live, "useLiveDoc").mockImplementation((() => ({ data: doc, error: null })) as never);
});

describe("group tournament republish warning", () => {
  it("16 teams in 4 pools published in the old shape mention the new format", async () => {
    doc = docFor(16, 4);
    games = freshGames(16, 4).filter((g) => g.stage === "pool");
    const c = await confirmText();
    expect(c.message).toContain("This replaces every game, including scores already entered.");
    expect(c.message).toContain("This division will switch to the new format for 16 teams: four pools of 4, crossovers into the quarterfinals, and a game for every place.");
    expect(c.destructive).toBe(true);
  });

  it("16 teams in 4 pools already in the new shape get no new-format sentence", async () => {
    doc = docFor(16, 4);
    games = freshGames(16, 4);
    const c = await confirmText();
    expect(c.message).toBe("This replaces every game, including scores already entered.");
  });

  it("8 teams in 2 pools get no new-format sentence", async () => {
    doc = docFor(8, 2);
    games = freshGames(8, 2).slice(0, 4);
    const c = await confirmText();
    expect(c.message).not.toContain("new format");
  });
});
