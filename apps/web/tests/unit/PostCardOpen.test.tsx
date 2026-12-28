import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A post card: clicking anywhere that is not a control opens the post's page (through its one real link), and on the Home feed
// (commentsIn="sheet") the Comment button and the comment count open the comments in a dialog, not inline.

const auth = { user: { uid: "me" } as { uid: string } | null };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/firebase", () => ({ firebaseStorage: () => null }));
vi.mock("firebase/storage", () => ({ getDownloadURL: vi.fn(), ref: vi.fn() }));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: () => false }) }));
// The footer: the Comment button and the count, both passing the button they were used on, and the count the card gives.
vi.mock("@/components/PostActions", () => ({
  PostActions: ({ post, onComment, commentCount, commentsDialog }: { post: { commentCount?: number }; onComment?: (el?: HTMLElement) => void; commentCount?: number; commentsDialog?: boolean }) => (
    <div>
      <button type="button" aria-label="Like post">Like post</button>
      {onComment && (
        <>
          <button type="button" aria-label="Comment" aria-haspopup={commentsDialog ? "dialog" : undefined} onClick={(e) => onComment(e.currentTarget)}>Comment</button>
          <button type="button" onClick={(e) => onComment(e.currentTarget)}>{`${commentCount ?? post.commentCount ?? 0} comments`}</button>
        </>
      )}
    </div>
  ),
}));
vi.mock("@/components/Comments", () => ({ Comments: () => <div data-testid="inline-comments">inline comments</div> }));
let counted: ((n: number) => void) | undefined;
vi.mock("@/components/CommentsSheet", () => ({
  CommentsSheet: ({ postId, onClose, onCount }: { postId: string; onClose: () => void; onCount?: (n: number) => void }) => {
    counted = onCount;
    return (
      <div role="dialog" aria-label="Comments" data-post={postId}>
        <button type="button" onClick={onClose}>Close</button>
        <p>inside the sheet</p>
      </div>
    );
  },
}));
vi.mock("@/components/Composer", () => ({ Composer: () => <textarea aria-label="Edit post" /> }));
vi.mock("@/components/Report", () => ({ BlockButton: () => null, ReportDialog: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => vi.fn() }));

import { PostCard } from "@/components/PostCard";

const post = (over: Record<string, unknown> = {}) =>
  ({ id: "p1", authorId: "a1", authorName: "Ada", body: "Great game today", createdAt: "2026-12-01T10:00:00Z", commentCount: 3, ...over }) as never;
const timeLink = (c: HTMLElement) => c.querySelector("article > .post-head a.post-time") as HTMLAnchorElement;

let opened: Array<{ href: string; modified: boolean }>;
let openSpy: ReturnType<typeof vi.spyOn>;
let selection = "";
const record = (e: Event) => {
  const anchor = (e.target as Element).closest?.("a");
  if (anchor?.matches("a.post-time")) opened.push({ href: anchor.getAttribute("href")!, modified: false });
  if (anchor) e.preventDefault(); // jsdom cannot navigate
};
beforeEach(() => {
  auth.user = { uid: "me" };
  opened = [];
  selection = "";
  counted = undefined;
  openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
  vi.spyOn(window, "getSelection").mockImplementation(() => ({ toString: () => selection }) as Selection);
  // Count what the real link would do on a plain click (and stop jsdom navigating).
  document.addEventListener("click", record, true);
});
afterEach(() => {
  document.removeEventListener("click", record, true);
  vi.restoreAllMocks();
});

describe("PostCard: a click on the card opens the post", () => {
  it("a click on the text opens the post page through the time link", () => {
    render(<PostCard post={post()} />);
    fireEvent.click(screen.getByText("Great game today"));
    expect(opened).toEqual([{ href: "/posts/p1", modified: false }]);
  });

  it("a click on empty space of the card (the article itself) opens it too", () => {
    const { container } = render(<PostCard post={post()} />);
    fireEvent.click(container.querySelector("article")!);
    expect(opened).toHaveLength(1);
  });

  it("the card has one real link to the post, and no control inside another", () => {
    const { container } = render(<PostCard post={post()} />);
    const links = Array.from(container.querySelectorAll("a")).filter((a) => a.getAttribute("href") === "/posts/p1");
    expect(links).toHaveLength(1);
    expect(container.querySelectorAll("a a, a button, button a, button button")).toHaveLength(0);
    expect(container.querySelector("article")).not.toHaveAttribute("onclick");
    expect(container.querySelector("article")).not.toHaveAttribute("tabindex");
    expect(container.querySelector("article")).not.toHaveAttribute("role");
    expect(container.querySelector("article")).toHaveClass("post-openable");
  });

  it("a click on a control does not navigate: a button, the author's link, the menu", () => {
    render(<PostCard post={post({ authorId: "other" })} />);
    fireEvent.click(screen.getByRole("button", { name: "Like post" }));
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    fireEvent.click(screen.getByLabelText("Post options"));
    expect(opened).toHaveLength(0);
    const author = screen.getAllByRole("link").find((a) => a.getAttribute("href") === "/players/other")!;
    fireEvent.click(author);
    expect(opened).toHaveLength(0);
  });

  it("a click inside the inline comments or a form in the card does not navigate", () => {
    const { container } = render(<PostCard post={post()} />);
    for (const html of ['<div class="comments"><p id="c1">a comment</p></div>', '<form><div id="c2">padding</div></form>']) {
      const host = document.createElement("div");
      host.innerHTML = html;
      container.querySelector("article")!.appendChild(host);
    }
    fireEvent.click(container.querySelector("#c1")!);
    fireEvent.click(container.querySelector("#c2")!);
    expect(opened).toHaveLength(0);
  });

  it("a click on a link in the text does not navigate the card", () => {
    render(<PostCard post={post({ body: "see https://example.com/x now" })} />);
    fireEvent.click(screen.getByRole("link", { name: /example\.com/ }));
    expect(opened).toHaveLength(0);
  });

  it("selecting text is not a click on the card", () => {
    selection = "Great game";
    render(<PostCard post={post()} />);
    fireEvent.click(screen.getByText("Great game today"));
    expect(opened).toHaveLength(0);
  });

  it("a modified click opens a new tab even with text selected, a plain click does not", () => {
    selection = "Great game";
    render(<PostCard post={post()} />);
    fireEvent.click(screen.getByText("Great game today"), { ctrlKey: true });
    expect(openSpy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Great game today"));
    expect(opened).toHaveLength(0);
  });

  it("Ctrl, Cmd and Shift click open a new tab, and so does a middle click", () => {
    render(<PostCard post={post()} />);
    const body = screen.getByText("Great game today");
    fireEvent.click(body, { ctrlKey: true });
    fireEvent.click(body, { metaKey: true });
    fireEvent.click(body, { shiftKey: true });
    fireEvent(body, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(openSpy).toHaveBeenCalledTimes(4);
    expect(openSpy.mock.calls[0]![0]).toMatch(/\/posts\/p1$/);
    expect(openSpy.mock.calls[0]![1]).toBe("_blank");
    expect(openSpy.mock.calls[0]![2]).toBe("noopener");
    expect(opened).toHaveLength(0);
  });

  it("a middle click on a control opens nothing, and a right click on text neither", () => {
    render(<PostCard post={post()} />);
    fireEvent(screen.getByRole("button", { name: "Like post" }), new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    fireEvent.click(screen.getByText("Great game today"), { button: 2 });
    expect(openSpy).not.toHaveBeenCalled();
    expect(opened).toHaveLength(0);
  });

  it("the post's own page (standalone) does not open itself", () => {
    const { container } = render(<PostCard post={post()} standalone />);
    fireEvent.click(screen.getByText("Great game today"));
    expect(opened).toHaveLength(0);
    expect(container.querySelector("article")).not.toHaveClass("post-openable");
  });

  it("while editing, a click on the card does not leave the editor", () => {
    render(<PostCard post={post({ authorId: "me" })} />);
    fireEvent.click(screen.getByLabelText("Post options"));
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.click(screen.getByLabelText("Edit post").closest("article")!);
    expect(opened).toHaveLength(0);
  });

  it("a repost opens the repost's own page, not the quoted post's", () => {
    const original = { id: "orig", authorId: "o1", authorName: "Bo", body: "the original", createdAt: "2026-11-30T10:00:00Z" };
    const { container } = render(<PostCard post={post({ id: "rp1", repostOf: { postId: "orig" }, original, body: "my note" })} />);
    fireEvent.click(screen.getByText("my note"));
    expect(opened).toEqual([{ href: "/posts/rp1", modified: false }]);
    expect(container.querySelectorAll("a.post-time")).toHaveLength(2);
  });
});

describe("PostCard: comments on the Home feed open in a dialog", () => {
  it("the Comment button opens the dialog for the post; nothing opens inline", () => {
    render(<PostCard post={post()} commentsIn="sheet" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    const button = screen.getByRole("button", { name: "Comment" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(button);
    expect(screen.getByRole("dialog", { name: "Comments" })).toHaveAttribute("data-post", "p1");
    expect(screen.queryByTestId("inline-comments")).toBeNull();
    expect(opened).toHaveLength(0);
  });

  it("the 'N comments' count opens it too", () => {
    render(<PostCard post={post()} commentsIn="sheet" />);
    fireEvent.click(screen.getByRole("button", { name: "3 comments" }));
    expect(screen.getByRole("dialog", { name: "Comments" })).toBeInTheDocument();
  });

  it("a repost's comments are its original's", () => {
    const original = { id: "orig", authorId: "o1", authorName: "Bo", body: "the original", createdAt: "2026-11-30T10:00:00Z" };
    render(<PostCard post={post({ id: "rp1", repostOf: { postId: "orig" }, original })} commentsIn="sheet" />);
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(screen.getByRole("dialog")).toHaveAttribute("data-post", "orig");
  });

  it("closing it takes focus back to the button that opened it", async () => {
    render(<PostCard post={post()} commentsIn="sheet" />);
    const count = screen.getByRole("button", { name: "3 comments" });
    fireEvent.click(count);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(count).toHaveFocus());
  });

  it("a click inside the dialog never opens the post page", () => {
    render(<PostCard post={post()} commentsIn="sheet" />);
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    fireEvent.click(screen.getByText("inside the sheet"));
    fireEvent.click(screen.getByRole("dialog"));
    expect(opened).toHaveLength(0);
  });

  it("the card's count follows the thread once it reports", () => {
    render(<PostCard post={post()} commentsIn="sheet" />);
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    act(() => counted?.(4));
    expect(screen.getByRole("button", { name: "4 comments" })).toBeInTheDocument();
    act(() => counted?.(0));
    expect(screen.getByRole("button", { name: "0 comments" })).toBeInTheDocument();
  });

  it("elsewhere the comments still open inline, and the Comment button toggles them", () => {
    render(<PostCard post={post()} />);
    const button = screen.getByRole("button", { name: "Comment" });
    expect(button).not.toHaveAttribute("aria-haspopup");
    fireEvent.click(button);
    expect(screen.getByTestId("inline-comments")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(button);
    expect(screen.queryByTestId("inline-comments")).toBeNull();
  });

  it("on the post's own page the comments stay inline even where a dialog is asked for", () => {
    render(<PostCard post={post()} standalone commentsIn="sheet" />);
    expect(screen.getByTestId("inline-comments")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
