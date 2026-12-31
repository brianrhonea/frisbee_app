import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const callApi = vi.fn();
const user = { uid: "u1" };

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/components/payments/Payments", () => ({ PayoutsCard: () => null }));
vi.mock("@/components/team/InviteDialog", () => ({
  InviteButton: () => null,
  useInvite: () => ({ hasRequests: false, requests: [], requestCount: 0 }),
}));
vi.mock("@/components/team/JoinRequests", () => ({ JoinRequests: () => null }));
vi.mock("@/components/team/TeamRoles", () => ({ TeamRoles: () => null }));
vi.mock("@/components/team/MemberPermissions", () => ({ MemberPermissions: () => null, ownPermissionsLabel: () => "" }));
vi.mock("@/components/team/DiscordImport", () => ({ DiscordImport: () => null }));
vi.mock("@/components/team/CommunityAdmin", () => ({ TeamCommunity: () => null }));
vi.mock("@/components/team/TeamReports", () => ({ TeamReports: () => null }));
vi.mock("@/components/team/TeamNav", () => ({ MembersOnlySection: () => null }));
vi.mock("@/components/team/SectionGate", () => ({ optionalSectionInfo: {} }));
vi.mock("@/components/ProfileDashboard", () => ({ roleLabel: (t: string) => t }));
vi.mock("@/components/team/TeamContext", () => ({
  LEAVE_CONFIRM: "Leave?",
  useTeamHub: () => ({
    teamId: "t1",
    name: "Hawks",
    kind: "team",
    viewer: {
      state: "member",
      tier: "coach",
      uid: "u1",
      can: (p: string) => p === "manageTeam",
      team: { name: "Hawks", level: "college", division: "women", city: "Austin", leagueId: "x", memberIds: ["u1"] },
    },
  }),
}));

import { ApiError } from "@/lib/client";
import { TeamSettings } from "@/components/team/TeamSettings";

beforeEach(() => {
  callApi.mockReset();
});

describe("Team settings: the level is fixed after creation", () => {
  it("shows the level as read-only text with how to change it, not a select", () => {
    render(<TeamSettings />);
    expect(screen.queryByRole("combobox", { name: /Level/ })).toBeNull();
    expect(screen.getByTestId("team-level")).toHaveTextContent("College");
    expect(screen.getByText("To change the level, contact support.")).toBeInTheDocument();
  });

  it("shows the division read-only too, as a term and its value, with how to change it", () => {
    render(<TeamSettings />);
    expect(screen.queryByRole("combobox", { name: /Division/ })).toBeNull();
    const dt = screen.getByText("Division", { selector: "dt" });
    expect(dt.tagName).toBe("DT");
    expect(screen.getByTestId("team-division")).toHaveTextContent("Women");
    expect(screen.getByTestId("team-division").tagName).toBe("DD");
    expect(screen.getByText("Level", { selector: "dt" })).toBeInTheDocument();
    expect(screen.getByTestId("team-level").tagName).toBe("DD");
    expect(screen.getByText("To change the division, contact support.")).toBeInTheDocument();
  });

  it("saves the other details without sending a level", async () => {
    callApi.mockResolvedValue(undefined);
    render(<TeamSettings />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Hawks Reborn" } });
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "Dallas" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    const [, path, init] = callApi.mock.calls[0] as [unknown, string, { method: string; body: Record<string, unknown> }];
    expect(path).toBe("/v1/teams/t1");
    expect(init.method).toBe("PATCH");
    expect(init.body).toEqual({ name: "Hawks Reborn", city: "Dallas" });
    expect(init.body).not.toHaveProperty("level");
  });

  it("shows a failed save as the form error", async () => {
    callApi.mockImplementation(() => Promise.reject(new ApiError("Couldn't save.", 500)));
    render(<TeamSettings />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
  });
});
