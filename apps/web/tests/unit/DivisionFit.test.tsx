import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Entry fit on the web (a team's division and level must match the event's division; a league's
// League-level division takes any level): the greyed "Not able to register for this event" state in
// EnterTeam, the event page's Your teams, and the invite search. The rule itself is @stall10/shared's.
const callApi = vi.fn();
const auth = { user: { uid: "u1" } };
let state: Record<string, unknown> = {};

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
const replace = vi.fn();
let search = new URLSearchParams();
const router = { push: vi.fn(), replace: (...a: unknown[]) => replace(...a) };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/tournaments/ev1", useSearchParams: () => search }));
vi.mock("@/components/tournaments/useTournament", async () => {
  const actual = await vi.importActual<typeof import("@/components/tournaments/useTournament")>("@/components/tournaments/useTournament");
  return { ...actual, useTournament: () => state };
});
vi.mock("@/components/payments/Payments", () => ({ PayOnline: () => null, PayoutsCard: () => null, HostPaymentControls: () => null }));
vi.mock("@/components/tournaments/TournamentGames", () => ({
  TeamMark: () => null,
  DivisionPicker: () => null,
  NoDivisions: () => null,
  planFor: () => null,
  ResultsTab: () => null,
  ScheduleTab: () => null,
}));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: undefined, error: null }) }));

import { EnterTeam } from "@/components/tournaments/EnterTeam";
import { HostNotEnteredNote, hostNotEnteredNote, InviteTeams, useHostNotEntered } from "@/components/tournaments/TournamentPage";
import { HeaderAction } from "@/components/tournaments/HeaderAction";

const label = "Not able to register for this event";
const clubMixed = { id: "d1", division: "mixed", level: "club", maxTeams: 8, name: "Club Mixed" };
const clubOpen = { id: "d2", division: "open", level: "club", maxTeams: 8, name: "Club Open" };

const team = (id: string, name: string, division: string, level: string) => ({
  id,
  name,
  division,
  level,
  kind: "team",
  memberNames: { u1: "Me" },
});

function makeState(over: Record<string, unknown> = {}) {
  const divisions = (over.divisions as unknown[]) ?? [clubMixed, clubOpen];
  const teams = (over.teams as ReturnType<typeof team>[]) ?? [];
  return {
    id: "ev1",
    uid: "u1",
    user: auth.user,
    loaded: true,
    entriesLoaded: true,
    visitor: false,
    manager: true,
    t: { id: "ev1", name: "Spring Open", kind: "tournament", entryType: "teams", status: "registration", visibility: "public", startsOn: "2027-03-01T10:00:00Z", hostName: "Host", hostId: "h1", divisions: divisions.map((d) => (d as { id: string }).id), ...(over.t as object) },
    divisions,
    entryOf: () => null,
    entriesIn: () => [],
    myAdminTeams: teams,
    myTeams: teams,
    entries: [],
    teamsToEnter: teams,
    myEntries: [],
    myActiveEntry: null,
    ...Object.fromEntries(Object.entries(over).filter(([k]) => !["t", "teams", "divisions"].includes(k))),
  };
}

beforeEach(() => {
  callApi.mockReset();
  callApi.mockResolvedValue({ status: "applied" });
});

describe("EnterTeam: entry fit", () => {
  it("shows the greyed not-eligible message with the reason when no team fits", () => {
    state = makeState({ teams: [team("t1", "Owls", "women", "college")] });
    render(<EnterTeam tournamentId="ev1" />);
    // The label (bold) on line 1, the reason on its own line below: no "label: reason" joining.
    expect(screen.getByText(label).tagName).toBe("B");
    expect(screen.getByText("College Women · this event has Club Mixed, Club Open")).toHaveClass("not-eligible-reason");
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
  });

  it("also gates a deep link to a team that doesn't fit, even when another team does", () => {
    state = makeState({ teams: [team("t1", "Owls", "women", "college"), team("t2", "Hawks", "mixed", "club")] });
    render(<EnterTeam tournamentId="ev1" teamId="t1" />);
    expect(screen.getByText(new RegExp(`^${label}`))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
  });

  it("greys the team that doesn't fit, selects the one that does, and locks the other divisions", async () => {
    state = makeState({ teams: [team("t1", "Owls", "women", "college"), team("t2", "Hawks", "open", "club")] });
    render(<EnterTeam tournamentId="ev1" />);
    const owls = screen.getByRole("radio", { name: /Owls/ });
    const hawks = screen.getByRole("radio", { name: /Hawks/ });
    expect(owls).toBeDisabled();
    expect(owls).toHaveAccessibleDescription(new RegExp(label));
    expect(screen.getByText("College Women · this event has Club Mixed, Club Open")).toBeInTheDocument();
    // The division group says why its buttons are locked, linked by aria-describedby.
    const group = screen.getByRole("group", { name: "Division" });
    expect(group).toHaveAccessibleDescription("Division and level must match your team's.");
    expect(hawks).toBeEnabled();
    expect(hawks).toBeChecked();
    const open = screen.getByRole("button", { name: /Club Open/ });
    expect(open).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Club Mixed/ })).toBeDisabled();
    expect(open).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(callApi.mock.calls[0][1]).toBe("/v1/tournaments/ev1/entries/t2");
    expect(callApi.mock.calls[0][2]).toMatchObject({ method: "PUT", body: { divisionId: "d2" } });
  });

  it("treats a team with no division or level as club mixed", () => {
    state = makeState({ teams: [{ id: "t3", name: "Old", kind: "team", memberNames: {} }] });
    render(<EnterTeam tournamentId="ev1" />);
    expect(screen.getByRole("button", { name: /Club Mixed/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Club Open/ })).toBeDisabled();
  });

  it("lets a league's League-level division take a team of any level", () => {
    state = makeState({
      t: { kind: "league" },
      divisions: [{ id: "d9", division: "mixed", level: "league", maxTeams: 8, name: "League Mixed" }],
      teams: [team("t4", "Pickup Crew", "mixed", "pickup")],
    });
    render(<EnterTeam tournamentId="ev1" />);
    expect(screen.queryByText(new RegExp(label))).toBeNull();
    expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
  });
});

// Moved from "Your teams: the Enter a team call to action": the event page's one action is now the header's
// (HeaderAction, shared primaryAction), so these assertions run on it. The old Your teams button is gone.
describe("Header action: Apply with a team and Not able to register", () => {
  const header = () => render(<HeaderAction s={state as never} onReserve={vi.fn()} onSignUp={vi.fn()} />);

  it("links to entering when a team fits", () => {
    state = makeState({ teams: [team("t2", "Hawks", "open", "club")] });
    header();
    expect(screen.getByRole("link", { name: "Apply with a team" })).toHaveAttribute("href", "/tournaments/ev1/enter");
  });

  it("shows a disabled greyed button with the reason when none fits", () => {
    state = makeState({ teams: [team("t1", "Owls", "women", "college")] });
    header();
    expect(screen.queryByRole("link", { name: "Apply with a team" })).toBeNull();
    expect(screen.getByText(label)).toBeInTheDocument();
    const b = screen.getByRole("button", { name: "Apply with a team" });
    expect(b).toHaveAttribute("aria-disabled", "true");
    expect(b).toHaveAccessibleDescription(/College Women · this event has Club Mixed, Club Open/);
  });

  it("with several teams each reason leads with its team's name, one per line", () => {
    state = makeState({ teams: [team("t1", "Sirens", "women", "college"), team("t5", "Owls", "masters", "club")] });
    header();
    expect(screen.getByText("Sirens: College Women · this event has Club Mixed, Club Open")).toBeInTheDocument();
    expect(screen.getByText("Owls: Club Masters · this event has Club Mixed, Club Open")).toBeInTheDocument();
  });
});

describe("Invite a team: results that don't fit the division", () => {
  const results = {
    teams: [
      { id: "r1", name: "Fit FC", kind: "team", division: "mixed", level: "club" },
      { id: "r2", name: "Wrong Women", kind: "team", division: "women", level: "club" },
      { id: "r3", name: "Wrong Level", kind: "team", division: "mixed", level: "college" },
    ],
  };

  it("keeps Invite for a team that fits and greys the rest with the reason and no button", async () => {
    state = makeState();
    callApi.mockResolvedValue(results);
    render(<InviteTeams s={state as never} divisionId="d1" />);
    fireEvent.change(screen.getByPlaceholderText("Search teams"), { target: { value: "fc" } });
    expect(await screen.findByText("Fit FC")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Invite" })).toHaveLength(1);
    expect(screen.getAllByText(label)).toHaveLength(2);
    expect(screen.getByText("Club Mixed is for Mixed teams; Wrong Women plays Women.")).toBeInTheDocument();
    expect(screen.getByText("Club Mixed is for Club teams; Wrong Level is College.")).toBeInTheDocument();
  });
});

function Flag() {
  return useHostNotEntered() ? <HostNotEnteredNote /> : null;
}

describe("Host not entered flag", () => {
  beforeEach(() => {
    replace.mockReset();
    search = new URLSearchParams();
  });

  it("shows the note once and removes only hostEntered from the URL", () => {
    search = new URLSearchParams("hostEntered=0&tab=teams");
    render(<Flag />);
    expect(screen.getByRole("status")).toHaveTextContent("Your team wasn't entered: no division fits it.");
    expect(replace).toHaveBeenCalledWith("/tournaments/ev1?tab=teams");
  });

  it("replaces with the bare path when it was the only parameter", () => {
    search = new URLSearchParams("hostEntered=0");
    render(<Flag />);
    expect(replace).toHaveBeenCalledWith("/tournaments/ev1");
  });

  it("shows nothing and leaves the URL alone without the flag", () => {
    render(<Flag />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("Host not entered note", () => {
  it("says it in the sentence the owner approved, as a status", () => {
    expect(hostNotEnteredNote).toBe("Your team wasn't entered: no division fits it.");
    render(<HostNotEnteredNote />);
    expect(screen.getByRole("status")).toHaveTextContent("Your team wasn't entered: no division fits it.");
  });
});
