import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const callApi = vi.fn();
const push = vi.fn();
const user = { uid: "me" };
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: push }) }));
vi.mock("@/lib/live", () => ({
  useLiveDoc: () => ({ data: { kind: "team", members: { me: "owner" } } }),
  useLiveQuery: () => ({ data: [] }),
}));
vi.mock("@/components/payments/Payments", () => ({
  usePaymentFees: () => null,
  FeeBreakdownNote: () => null,
  PayoutsCard: () => null,
}));
vi.mock("@/components/tournaments/DirectorStep", () => ({ DirectorStep: () => null }));

import { ApiError } from "@/lib/client";
import { TournamentForm } from "@/components/tournaments/TournamentForm";

const idOf = (call: unknown[]) => (call[2] as { body: { id?: string } }).body.id;
const posts = () => callApi.mock.calls.filter((c) => (c[2] as { method: string }).method === "POST" && c[1] === "/v1/tournaments");

beforeEach(() => {
  callApi.mockReset();
  push.mockReset();
  window.scrollTo = vi.fn();
});

function fillName() {
  fireEvent.change(screen.getByPlaceholderText("e.g. Spring Fling"), { target: { value: "Spring Fling" } });
}

describe("TournamentForm: a new event is created once", () => {
  it("a double-click on Save draft makes one POST, with a client id, and stays disabled while the page changes", async () => {
    let finish!: (v: unknown) => void;
    callApi.mockReturnValueOnce(new Promise((r) => (finish = r)));
    render(<TournamentForm hostId="t1" type="tournament" />);
    fillName();
    const save = screen.getByRole("button", { name: "Save draft" });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(posts()).toHaveLength(1);
    expect(idOf(posts()[0]!)).toMatch(/^[A-Za-z0-9]{1,40}$/);
    finish({ id: "new1" });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/tournaments/new1"));
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    expect(posts()).toHaveLength(1);
  });

  it("after the create landed but Publish failed, a second save PATCHes the same id instead of creating", async () => {
    callApi.mockImplementation(async (_u: unknown, path: string, init: { method: string }) => {
      if (init.method === "POST") return { id: "made1" };
      if (path.endsWith("/status")) throw new ApiError("Not yet.", 412);
      return undefined;
    });
    render(<TournamentForm hostId="t1" type="tournament" />);
    fillName();
    for (let i = 0; i < 12 && !screen.queryByRole("button", { name: "Publish" }); i++) {
      fireEvent.click(screen.getByRole("button", { name: /^Next:/ }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await screen.findByText("Not yet.");
    expect(posts()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(callApi.mock.calls.some((c) => c[1] === "/v1/tournaments/made1" && (c[2] as { method: string }).method === "PATCH")).toBe(true));
    expect(posts()).toHaveLength(1);
  });

  it("a retry after a failed request sends the same id, and a replayed id (409) carries on as created", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Couldn't reach Hylite.", 0));
    callApi.mockRejectedValueOnce(new ApiError("That tournament already exists.", 409, "already_exists"));
    render(<TournamentForm hostId="t1" type="tournament" />);
    fillName();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText(/Couldn't reach/);
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    const ids = posts().map(idOf);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(push).toHaveBeenCalledWith(`/tournaments/${ids[0]}`);
  });
});

describe("TournamentForm: the level an event can be at", () => {
  const levelSelect = () => screen.getByRole("combobox", { name: /^Level/ }) as HTMLSelectElement;
  const optionValues = () => Array.from(levelSelect().options).map((o) => o.value);
  const go = (n: number) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Step ${n}:`) }));

  it("offers every level for a league that takes teams", () => {
    render(<TournamentForm hostId="t1" type="league" />);
    go(4);
    expect(optionValues()).toEqual(["club", "college", "youth", "league", "pickup"]);
  });

  it("offers only League and Youth once players sign up, and moves a level outside those to League", () => {
    render(<TournamentForm hostId="t1" type="league" />);
    go(4);
    fireEvent.change(levelSelect(), { target: { value: "club" } });
    go(3);
    fireEvent.click(screen.getByRole("button", { name: "Players sign up" }));
    go(4);
    expect(optionValues()).toEqual(["league", "youth"]);
    expect(levelSelect().value).toBe("league");
  });

  it("keeps Youth when players sign up and shows every level again for teams", () => {
    render(<TournamentForm hostId="t1" type="league" />);
    go(4);
    fireEvent.change(levelSelect(), { target: { value: "youth" } });
    go(3);
    fireEvent.click(screen.getByRole("button", { name: "Players sign up" }));
    go(4);
    expect(levelSelect().value).toBe("youth");
    go(3);
    fireEvent.click(screen.getByRole("button", { name: "Teams apply" }));
    go(4);
    expect(optionValues()).toHaveLength(5);
  });

  it("shows the API's 400 level message as a readable error", async () => {
    const message = "A league players sign up for plays at the League or Youth level.";
    callApi.mockRejectedValueOnce(new ApiError(message, 400, "invalid_argument"));
    render(<TournamentForm hostId="t1" type="tournament" />);
    fillName();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("shows the API's 412 when teams have entered, and keeps the form for another try", async () => {
    const message = "Teams have entered Club Mixed; its level can't change.";
    callApi.mockRejectedValueOnce(new ApiError(message, 412, "failed_precondition"));
    render(<TournamentForm hostId="t1" type="tournament" />);
    fillName();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
  });
});

describe("TournamentForm: the host team that fit no division", () => {
  it("hostEntered false sends the host to the event with the not-entered flag", async () => {
    callApi.mockResolvedValueOnce({ id: "new2", hostEntered: false });
    render(<TournamentForm hostId="t1" type="tournament" />);
    fillName();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/tournaments/new2?hostEntered=0"));
  });

  it("hostEntered true leaves no flag", async () => {
    callApi.mockResolvedValueOnce({ id: "new3", hostEntered: true });
    render(<TournamentForm hostId="t1" type="tournament" />);
    fillName();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/tournaments/new3"));
  });

  it("an absent hostEntered (unknown) leaves no flag", async () => {
    callApi.mockResolvedValueOnce({ id: "new4" });
    render(<TournamentForm hostId="t1" type="tournament" />);
    fillName();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/tournaments/new4"));
  });
});
