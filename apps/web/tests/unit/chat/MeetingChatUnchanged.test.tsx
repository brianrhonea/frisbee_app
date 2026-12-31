import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Meeting chat has its own box and list: none of the instant send or ticks of conversations and team rooms.
const post = vi.fn();

vi.mock("@/lib/createOnce", () => ({ postWithId: (...a: unknown[]) => post(...a) }));
vi.mock("@/lib/messages", () => ({ usePagedMessages: () => ({ list: [], error: null, hasMore: false }), useThreadScroll: () => undefined }));
vi.mock("@/components/OlderMessages", () => ({ OlderMessages: () => null, loadAtTop: () => () => undefined }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useConfirm: () => async () => true }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));

import { MeetingChat } from "@/components/team/meetings/MeetingChat";

describe("meeting chat", () => {
  it("keeps its own box: the text stays until sent, and there are no ticks or pending rows", async () => {
    let done!: () => void;
    post.mockImplementation(() => new Promise<void>((r) => (done = r)));
    render(<MeetingChat teamId="t" meetingId="m" canModerate={false} />);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "hi" } });
    fireEvent.submit(box.closest("form")!);
    expect(box).toHaveValue("hi");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("menuitemcheckbox")).toBeNull();
    await act(async () => done());
    expect(box).toHaveValue("");
  });
});
