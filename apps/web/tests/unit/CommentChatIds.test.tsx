import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const callApi = vi.fn();
const user = { uid: "me" };
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  // The thread's "my reactions" read (made once when a thread opens) is not what these tests count.
  return { ...actual, callApi: (...a: unknown[]) => (String(a[1]).endsWith("/comments/reactions/mine") ? Promise.resolve({}) : callApi(...a)) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: [] }), useLiveDoc: () => ({ data: null }) }));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: () => false }) }));
vi.mock("@/components/Report", () => ({ ReportButton: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => async () => true }));
vi.mock("@/lib/messages", () => ({
  usePagedMessages: () => ({ list: [], removed: () => undefined }),
  useThreadScroll: () => undefined,
}));
vi.mock("@/components/OlderMessages", () => ({ loadAtTop: () => () => undefined, OlderMessages: () => null }));

import { ApiError } from "@/lib/client";
import { MeetingChat } from "@/components/team/meetings/MeetingChat";
import { TeamPostComments } from "@/components/team/TeamPostComments";

const bodyOf = (call: unknown[]) => (call[2] as { body: { id?: string } }).body;
const posts = () => callApi.mock.calls.filter((c) => (c[2] as { method: string }).method === "POST");

beforeEach(() => callApi.mockReset());

describe("TeamPostComments: one comment per id", () => {
  it("a double submit sends one request", async () => {
    let finish!: (v: unknown) => void;
    callApi.mockReturnValueOnce(new Promise((r) => (finish = r)));
    render(<TeamPostComments teamId="t1" postId="p1" moderator={false} />);
    const box = screen.getByLabelText("Write a comment");
    fireEvent.change(box, { target: { value: "Nice" } });
    const form = box.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(posts()).toHaveLength(1);
    expect(bodyOf(posts()[0]!).id).toMatch(/^[A-Za-z0-9]{1,40}$/);
    finish({ id: "c1" });
    await waitFor(() => expect(box).toHaveValue(""));
  });

  it("a retry after a failed request reuses the id; the next comment gets a new one", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Couldn't reach Hylite.", 0));
    callApi.mockResolvedValueOnce({ id: "c1" });
    callApi.mockResolvedValueOnce({ id: "c2" });
    render(<TeamPostComments teamId="t1" postId="p1" moderator={false} />);
    const box = screen.getByLabelText("Write a comment");
    const form = box.closest("form")!;
    fireEvent.change(box, { target: { value: "Nice" } });
    fireEvent.submit(form);
    await screen.findByText(/Couldn't reach/);
    fireEvent.submit(form);
    await waitFor(() => expect(box).toHaveValue(""));
    fireEvent.change(box, { target: { value: "Again" } });
    fireEvent.submit(form);
    await waitFor(() => expect(posts()).toHaveLength(3));
    const ids = posts().map((c) => bodyOf(c).id);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[1]);
  });

  it("counts a replayed id (409 already_exists) as posted", async () => {
    callApi.mockRejectedValueOnce(new ApiError("That comment was already posted.", 409, "already_exists"));
    render(<TeamPostComments teamId="t1" postId="p1" moderator={false} />);
    const box = screen.getByLabelText("Write a comment");
    fireEvent.change(box, { target: { value: "Nice" } });
    fireEvent.submit(box.closest("form")!);
    await waitFor(() => expect(box).toHaveValue(""));
  });
});

describe("MeetingChat: one message per id", () => {
  it("a double submit sends one request, and a retry after a failure reuses the id", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Couldn't reach Hylite.", 0));
    callApi.mockResolvedValueOnce({ id: "m1" });
    render(<MeetingChat teamId="t1" meetingId="m1" canModerate={false} />);
    const input = screen.getByLabelText("Message");
    fireEvent.change(input, { target: { value: "hi" } });
    const form = input.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(posts()).toHaveLength(1);
    await screen.findByText(/Couldn't reach/);
    fireEvent.submit(form);
    await waitFor(() => expect(input).toHaveValue(""));
    const ids = posts().map((c) => bodyOf(c).id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toMatch(/^[A-Za-z0-9]{1,40}$/);
    expect(ids[0]).toBe(ids[1]);
  });
});
