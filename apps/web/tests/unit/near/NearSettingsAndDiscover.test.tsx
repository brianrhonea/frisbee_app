import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const callApi = vi.fn();
let docs: Record<string, unknown> = {};
let auth: { user: { uid: string } | null | undefined } = { user: { uid: "me" } };

vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a), getPublicApi: async () => ({ teams: [], tournaments: [] }) };
});
vi.mock("@/lib/live", () => ({
  useLiveDoc: (path: string | null) => ({ data: path ? docs[path] : undefined, error: null }),
  useLiveQuery: () => ({ data: [], error: null }),
}));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [] }) }));
vi.mock("@/components/tournaments/TournamentLists", () => ({
  useUpcomingTournaments: () => ({ list: [], error: null }),
  TournamentCard: () => null,
  tournamentHref: (id: string) => `/tournaments/${id}`,
  datesLabel: () => "",
}));
vi.mock("@/components/usePublicEvents", () => ({ usePublicEvents: () => undefined }));
vi.mock("@/components/near/NearYou", () => ({
  NearYou: ({ location, active }: { location: string | undefined; active: boolean }) => (
    <div data-testid="near" data-location={location} hidden={!active}>
      Near you
    </div>
  ),
}));

import { Discover } from "@/components/explore/Explore";
import { SuggestNearbySetting, suggestLine } from "@/components/settings/SuggestNearbySetting";
import { ApiError } from "@/lib/client";

beforeEach(() => {
  callApi.mockReset();
  callApi.mockResolvedValue({ players: [], teams: [] });
  auth = { user: { uid: "me" } };
  docs = { "users/me": {}, "profiles/me": { hometown: "Denver, CO" } };
});

describe("Discover shows Near you", () => {
  const discover = (q = "", only: "teams" | null = null) => render(<Discover initialQuery={q} initialFilter={only} tournaments={[]} events={{ events: [], tournaments: [] }} />);

  it("under the search card, to members, with the profile's Location", () => {
    discover();
    const near = screen.getByTestId("near");
    expect(near).toBeVisible();
    expect(near).toHaveAttribute("data-location", "Denver, CO");
    expect(near.previousElementSibling).toHaveClass("explore-search");
  });

  it("not to visitors or while sign-in loads", () => {
    auth = { user: null };
    const view = discover();
    expect(screen.queryByTestId("near")).toBeNull();
    view.unmount();
    auth = { user: undefined };
    discover();
    expect(screen.queryByTestId("near")).toBeNull();
  });

  it("not started with search text or another chip", () => {
    const view = discover("den");
    expect(screen.queryByTestId("near")).toBeNull();
    view.unmount();
    discover("", "teams");
    expect(screen.queryByTestId("near")).toBeNull();
  });

  it("is hidden while typing or on a chip, and comes back", () => {
    discover();
    const box = screen.getByRole("searchbox", { name: "Search Hylite" });
    fireEvent.change(box, { target: { value: "d" } });
    expect(screen.getByTestId("near")).not.toBeVisible();
    fireEvent.change(box, { target: { value: "" } });
    expect(screen.getByTestId("near")).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "Teams" }));
    expect(screen.getByTestId("near")).not.toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "All" }));
    expect(screen.getByTestId("near")).toBeVisible();
  });
});

describe("Suggest me to players nearby", () => {
  const toggle = () => screen.getByRole("switch", { name: /Suggest me to players nearby/ });

  it("is off unless the stored value is exactly true, with no line", () => {
    docs["users/me"] = { suggestNearby: "yes" };
    render(<SuggestNearbySetting />);
    expect(toggle()).not.toBeChecked();
    expect(screen.getByText(/Other players near your city can find and follow you in Discover\. They see your name, photo and city, never your exact location or how far away you are\./)).toBeInTheDocument();
    expect(screen.queryByText(/Shown in/)).toBeNull();
  });

  it("saves through the API and says where you're shown", async () => {
    render(<SuggestNearbySetting />);
    fireEvent.click(toggle());
    expect(callApi).toHaveBeenCalledWith({ uid: "me" }, "/v1/me/suggest-nearby", { method: "PUT", body: { on: true } });
    expect(toggle()).toBeChecked();
    expect(screen.getByText("Shown in Denver, CO")).toBeInTheDocument();
    await waitFor(() => expect(toggle()).toBeEnabled());
  });

  it("goes back and says why when saving fails", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Try later.", 500));
    render(<SuggestNearbySetting />);
    fireEvent.click(toggle());
    expect(await screen.findByRole("alert")).toHaveTextContent("Try later.");
    expect(toggle()).not.toBeChecked();
  });

  it("can be turned off", async () => {
    docs["users/me"] = { suggestNearby: true };
    render(<SuggestNearbySetting />);
    expect(toggle()).toBeChecked();
    fireEvent.click(toggle());
    expect(callApi).toHaveBeenCalledWith({ uid: "me" }, "/v1/me/suggest-nearby", { method: "PUT", body: { on: false } });
    await waitFor(() => expect(toggle()).toBeEnabled());
  });

  it("has the three lines", () => {
    expect(suggestLine({ private: true, hometown: "Denver, CO" })).toBe("Your profile is private, so you won't be suggested.");
    expect(suggestLine({ hometown: " " })).toBe("Add a Location to your profile to be suggested.");
    expect(suggestLine({ hometown: "Denver, CO" })).toBe("Shown in Denver, CO");
  });
});
