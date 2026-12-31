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
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: push, back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/live", () => ({ useLiveDoc: () => ({ data: null }), useLiveQuery: () => ({ data: [] }) }));
vi.mock("@/components/team/TeamContext", () => ({
  useTeamHub: () => ({
    teamId: "t1",
    viewer: { state: "member", team: { members: {}, memberNames: {} }, can: () => true },
  }),
}));
vi.mock("@/components/team/TeamNav", () => ({ MembersOnlySection: () => null }));

import { ApiError } from "@/lib/client";
import { CreateTeam } from "@/components/CreateTeam";
import { MeetingEditorPage } from "@/components/team/meetings/MeetingEditor";

const posts = () => callApi.mock.calls.filter((c) => (c[2] as { method: string }).method === "POST");
const idOf = (call: unknown[]) => (call[2] as { body: { id?: string } }).body.id;

beforeEach(() => {
  callApi.mockReset();
  push.mockReset();
});

describe("MeetingEditor: a new meeting is created once", () => {
  it("a double submit sends one request, with a client id; the page opens the meeting", async () => {
    let finish!: (v: unknown) => void;
    callApi.mockReturnValueOnce(new Promise((r) => (finish = r)));
    render(<MeetingEditorPage meetingId={null} />);
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Film review" } });
    const form = screen.getByLabelText(/^Title/).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(posts()).toHaveLength(1);
    expect(idOf(posts()[0]!)).toMatch(/^[A-Za-z0-9]{1,40}$/);
    finish({ id: "m9" });
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /Saving|Save|Schedule|Add/ })).toBeDisabled();
    expect(posts()).toHaveLength(1);
  });

  it("a retry after a failed request reuses the id", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Couldn't reach Hylite.", 0));
    callApi.mockRejectedValueOnce(new ApiError("That meeting already exists.", 409, "already_exists"));
    render(<MeetingEditorPage meetingId={null} />);
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Film review" } });
    const form = screen.getByLabelText(/^Title/).closest("form")!;
    fireEvent.submit(form);
    await screen.findByText(/Couldn't reach/);
    fireEvent.submit(form);
    await waitFor(() => expect(push).toHaveBeenCalled());
    const ids = posts().map(idOf);
    expect(ids[0]).toBe(ids[1]);
    expect(push).toHaveBeenCalledWith(expect.stringContaining(ids[0]!));
  });
});

describe("CreateTeam: a new team is created once", () => {
  it("a double submit sends one request with a client id", async () => {
    let finish!: (v: unknown) => void;
    callApi.mockReturnValueOnce(new Promise((r) => (finish = r)));
    render(<CreateTeam />);
    fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "Hawks" } });
    const form = screen.getByLabelText("Team name").closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(posts()).toHaveLength(1);
    const id = idOf(posts()[0]!)!;
    expect(id).toMatch(/^[A-Za-z0-9]{1,40}$/);
    finish({ id });
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/teams/${id}`));
  });

  it("a retry reuses the id, and a 409 name clash is shown, never treated as success", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Hawks is already taken.", 409, "already_exists"));
    callApi.mockResolvedValueOnce({ id: "x" });
    render(<CreateTeam />);
    fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "Hawks" } });
    const form = screen.getByLabelText("Team name").closest("form")!;
    fireEvent.submit(form);
    await screen.findByText("Hawks is already taken.");
    expect(push).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "Hawks 2" } });
    fireEvent.submit(form);
    await waitFor(() => expect(push).toHaveBeenCalled());
    const ids = posts().map(idOf);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });
});
