import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Team posts on the Home feed: a member's Comment button opens the team thread in the comments dialog (no replies or edits there);
// someone not on the team gets no button.

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
const live: { data: unknown[] | undefined; error: string | null; calls: number } = { data: [], error: null, calls: 0 };
vi.mock("@/lib/live", () => ({
  useLiveQuery: () => {
    live.calls++;
    return { data: live.error ? undefined : live.data, error: live.error };
  },
}));
const blocked = new Set<string>();
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: (id?: string) => !!id && blocked.has(id) }) }));
vi.mock("@/lib/online", () => ({ useOnline: () => true }));
vi.mock("@/components/Report", () => ({ ReportButton: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => () => Promise.resolve(true) }));
const posted: Array<{ path: string; body: unknown }> = [];
vi.mock("@/lib/createOnce", () => ({
  postWithId: (_u: unknown, path: string, body: unknown) => (posted.push({ path, body }), Promise.resolve({})),
}));
vi.mock("@/lib/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/client")>("@/lib/client")),
  callApi: () => Promise.resolve({}),
}));
// The footer: Comment and the count, only when the card gives a way to open them.
vi.mock("@/components/reactions/TeamPostReactions", () => ({
  TeamPostReactions: ({ onComment, commentsDialog }: { onComment?: (el?: HTMLElement) => void; commentsDialog?: boolean }) =>
    onComment ? (
      <>
        <button type="button" aria-haspopup={commentsDialog ? "dialog" : undefined} onClick={(e) => onComment(e.currentTarget)}>Comment</button>
        <button type="button" onClick={(e) => onComment(e.currentTarget)}>2 comments</button>
      </>
    ) : (
      <p>totals only</p>
    ),
}));

import { TeamPostCard } from "@/components/team/TeamPostCard";
import { TeamPostComments } from "@/components/team/TeamPostComments";

const post = { id: "tp1", body: "Practice moves", authorName: "Coach", createdAt: "2026-12-01T10:00:00Z", commentCount: 2 } as never;
const card = (props: Record<string, unknown> = {}) =>
  render(<TeamPostCard post={post} teamName="Wolves" teamId="t1" teamHref="/teams/t1" showAudience commentsSheet {...props} />);
const comment = (id: string, body: string) => ({ id, body, authorId: "ben", authorName: "Ben", createdAt: `2026-12-01T10:0${id.length}:00Z` });

beforeEach(() => {
  live.data = [comment("c1", "see you there")];
  live.error = null;
  live.calls = 0;
  posted.length = 0;
  blocked.clear();
  window.localStorage.clear();
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

describe("team post comments on Home", () => {
  it("a member's Comment button opens the thread in a dialog named Comments, and the count does too", async () => {
    card();
    const button = screen.getByRole("button", { name: "Comment" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(button);
    const d = screen.getByRole("dialog", { name: "Comments" });
    expect(d).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("see you there")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close comments" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(button).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "2 comments" }));
    expect(screen.getByRole("dialog", { name: "Comments" })).toBeInTheDocument();
  });

  it("someone not on the team gets no Comment button and no dialog", () => {
    card({ commentsSheet: false });
    expect(screen.queryByRole("button", { name: "Comment" })).toBeNull();
    expect(screen.getByText("totals only")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("without a team there is nothing to open", () => {
    card({ teamId: undefined });
    expect(screen.queryByRole("button", { name: "Comment" })).toBeNull();
  });

  it("the team thread has no Reply or Edit, and writing goes to the team's comments route", async () => {
    card();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.queryByRole("button", { name: "Reply" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    const box = screen.getByRole("textbox", { name: "Write a comment" });
    fireEvent.change(box, { target: { value: "On my way" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({ path: "/v1/teams/t1/posts/tp1/comments", body: { body: "On my way" } });
  });

  it("the thread scrolls and the writing box stays outside it", () => {
    card();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    const scroll = document.querySelector(".comments-scroll") as HTMLElement;
    const box = screen.getByRole("textbox");
    expect(scroll).toContainElement(screen.getByText("see you there"));
    expect(scroll.contains(box)).toBe(false);
  });

  it("loading", () => {
    live.data = undefined;
    card();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.getByText("Loading comments…")).toBeInTheDocument();
  });

  it("empty", () => {
    live.data = [];
    card();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.getByText("No comments yet.")).toBeInTheDocument();
  });

  it("an error says so and Try again loads it again", () => {
    live.error = "Couldn't load this.";
    card();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load this.");
    const before = live.calls;
    live.error = null;
    fireEvent.click(screen.getByRole("button", { name: /Try again|Retry/ }));
    expect(live.calls).toBeGreaterThan(before);
    expect(screen.getByText("see you there")).toBeInTheDocument();
  });

  it("elsewhere (no commentsSheet) the thread still opens inline through [comments]", () => {
    card({ commentsSheet: false, comments: () => <p>inline thread</p> });
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.getByText("inline thread")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("hides comments from people you blocked or who blocked you, in the dialog and inline", () => {
    live.data = [comment("c1", "from a friend"), { ...comment("c22", "from a blocked one"), authorId: "mal", authorName: "Mal" }];
    blocked.add("mal");
    card();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.getByText("from a friend")).toBeInTheDocument();
    expect(screen.queryByText("from a blocked one")).toBeNull();
    cleanup();
    card({ commentsSheet: false, comments: () => <TeamPostComments teamId="t1" postId="tp1" moderator={false} /> });
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.getByText("from a friend")).toBeInTheDocument();
    expect(screen.queryByText("from a blocked one")).toBeNull();
  });

  it("a team manager may delete anyone's comment in the dialog; others only their own", () => {
    live.data = [comment("c1", "theirs"), { ...comment("c22", "mine"), authorId: "me", authorName: "Me" }];
    card();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(1);
    cleanup();
    card({ moderator: true });
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(2);
  });

  it("keeps an unsent team comment per post, and the box says 'Add a comment…'", () => {
    card();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    const box = screen.getByRole("textbox", { name: "Write a comment" });
    expect(box).toHaveAttribute("placeholder", "Add a comment…");
    fireEvent.change(box, { target: { value: "draft" } });
    cleanup();
    card();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("draft");
  });
});
