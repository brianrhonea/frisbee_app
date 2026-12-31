import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The comments dialog of the Home feed: the thread of a post in a modal dialog (a bottom sheet on a phone, centred on wider
// screens, by CSS), with the writing box fixed under it. Read, react, reply, edit and delete your own, and write.

const auth = { user: { uid: "me" } as { uid: string } | null };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
const live: { data: unknown[] | undefined; error: string | null; calls: number } = { data: [], error: null, calls: 0 };
vi.mock("@/lib/live", () => ({
  useLiveQuery: () => {
    live.calls++;
    return { data: live.error ? undefined : live.data, error: live.error };
  },
}));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: () => false }) }));
const net = { online: true };
vi.mock("@/lib/online", () => ({ useOnline: () => net.online }));
vi.mock("@/components/Report", () => ({ ReportButton: () => null }));
const confirmAnswer = { yes: true };
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => () => Promise.resolve(confirmAnswer.yes) }));
const api: Array<{ path: string; method?: string; body?: unknown }> = [];
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: (_u: unknown, path: string, o?: { method?: string; body?: unknown }) => {
      api.push({ path, method: o?.method, body: o?.body });
      // A reaction's answer is its new totals; everything else answers with nothing in particular.
      return Promise.resolve(o?.method === "PUT" && /\/reaction$/.test(path) ? { counts: { like: 1 }, total: 1, top: ["like"], reaction: "like" } : {});
    },
  };
});
const sent: Array<{ path: string; body: unknown }> = [];
vi.mock("@/lib/outbox", () => ({
  submitOutbox: (_u: unknown, e: { path: string; body: unknown }) => {
    sent.push({ path: e.path, body: e.body });
    return Promise.resolve("sent");
  },
  queuedNotice: (what: string) => `${what} saved`,
}));

import { CommentsSheet } from "@/components/CommentsSheet";

const comment = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  body: `text ${id}`,
  authorId: "ben",
  authorName: "Ben",
  createdAt: `2026-12-01T10:0${id.length}:00Z`,
  ...over,
});

beforeEach(() => {
  auth.user = { uid: "me" };
  live.data = [comment("c1")];
  live.error = null;
  live.calls = 0;
  confirmAnswer.yes = true;
  net.online = true;
  window.localStorage.clear();
  delete (window as unknown as Record<string, unknown>).matchMedia;
  delete (window as unknown as Record<string, unknown>).visualViewport;
  api.length = 0;
  sent.length = 0;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const open = (props: Partial<Parameters<typeof CommentsSheet>[0]> = {}) => {
  const onClose = vi.fn();
  render(<CommentsSheet postId="p1" postAuthorId="author" onClose={onClose} {...props} />);
  return onClose;
};
const box = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const write = (text: string) => fireEvent.change(box(), { target: { value: text } });

describe("CommentsSheet: the dialog", () => {
  it("is a modal dialog named Comments with a visible Comments title", () => {
    open();
    const d = screen.getByRole("dialog", { name: "Comments" });
    expect(d).toHaveAttribute("aria-modal", "true");
    expect(within(d).getByRole("heading", { name: "Comments", level: 2 })).toBeInTheDocument();
    expect(d).toHaveAttribute("open");
  });

  it("the close button, Escape and a click on the backdrop close it", () => {
    const onClose = open();
    fireEvent.click(screen.getByRole("button", { name: "Close comments" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const d = screen.getByRole("dialog", { name: "Comments" });
    fireEvent(d, new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(d);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("a click inside the box is not a click on the backdrop", () => {
    const onClose = open();
    fireEvent.click(screen.getByText("text c1"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("the thread scrolls in its own region and the writing box sits outside it, so it stays in view", () => {
    open();
    const scroll = document.querySelector(".comments-scroll") as HTMLElement;
    const composer = document.querySelector(".comments-composer") as HTMLElement;
    expect(scroll).toContainElement(screen.getByText("text c1"));
    expect(composer).toContainElement(box());
    expect(scroll.contains(box())).toBe(false);
  });
});

describe("CommentsSheet: the states", () => {
  it("shows the comments, oldest first", () => {
    live.data = [comment("c22", { body: "newer" }), comment("c1", { body: "older" })];
    open();
    const texts = screen.getAllByText(/^(older|newer)$/).map((e) => e.textContent);
    expect(texts).toEqual(["older", "newer"]);
  });

  it("loading", () => {
    live.data = undefined;
    open();
    expect(screen.getByText("Loading comments…")).toBeInTheDocument();
  });

  it("empty: invites the first comment, and the box is there", () => {
    live.data = [];
    open();
    expect(screen.getByText("No comments yet. Start the conversation.")).toBeInTheDocument();
    expect(box()).toBeInTheDocument();
  });

  it("an error says so, and Try again loads the thread again", () => {
    live.error = "Couldn't load this.";
    open();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load this.");
    const before = live.calls;
    live.error = null;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(live.calls).toBeGreaterThan(before);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("text c1")).toBeInTheDocument();
  });

  it("someone who cannot comment (signed out) is asked to sign up or log in, and has no box", () => {
    auth.user = null;
    open();
    expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/sign-up");
    expect(screen.getByRole("link", { name: "log in" })).toHaveAttribute("href", "/sign-in");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("reports the exact number of comments, replies included, and stays quiet when the thread is cut at 100", () => {
    const onCount = vi.fn();
    live.data = [comment("c1"), comment("c22", { parentId: "c1" }), comment("c3")];
    const { unmount } = render(<CommentsSheet postId="p1" onClose={() => {}} onCount={onCount} />);
    expect(onCount).toHaveBeenLastCalledWith(3);
    unmount();
    const cut = vi.fn();
    live.data = Array.from({ length: 100 }, (_, i) => comment(`x${i}`));
    render(<CommentsSheet postId="p1" onClose={() => {}} onCount={cut} />);
    expect(cut).not.toHaveBeenCalled();
  });
});

describe("CommentsSheet: writing", () => {
  it("posts a comment with Enter, and clears the box", async () => {
    open();
    write("Nice play");
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ path: "/v1/posts/p1/comments", body: { body: "Nice play" } });
    await waitFor(() => expect(box().value).toBe(""));
    // The send button goes dark with the empty box: focus stays in the box, not lost to the page.
    expect(box()).toHaveFocus();
  });

  it("posts with the Comment button; it is off while the box is empty; Shift+Enter does not send", async () => {
    open();
    const send = screen.getByRole("button", { name: "Comment" });
    expect(send).toBeDisabled();
    write("Hello");
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    expect(sent).toHaveLength(0);
    fireEvent.click(send);
    await waitFor(() => expect(sent).toHaveLength(1));
  });

  it("Reply shows a 'Replying to' bar, sends with the comment's id and goes away; Cancel drops it", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    const bar = screen.getByRole("status");
    expect(bar).toHaveTextContent("Replying to Ben");
    expect(box()).toHaveFocus();
    write("Agreed");
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toEqual({ body: "Agreed", replyTo: "c1" });
    await waitFor(() => expect(screen.queryByText(/Replying to/)).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    expect(screen.getByText(/Replying to/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel reply" }));
    expect(screen.queryByText(/Replying to/)).toBeNull();
  });

  it("a draft survives choosing Reply (one box, no remount)", () => {
    open();
    write("half a thought");
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    expect(box().value).toBe("half a thought");
  });

  it("there is one writing box, not one under the thread as well", () => {
    live.data = [comment("c1"), comment("c22", { parentId: "c1" })];
    open();
    fireEvent.click(screen.getAllByRole("button", { name: "Reply" })[0]!);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  });

  it("edits your own comment with Save, and others' have no Edit or Delete", async () => {
    live.data = [comment("c1", { authorId: "me", authorName: "Me", body: "mine" }), comment("c22", { body: "theirs" })];
    open();
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const editor = screen.getByRole("textbox", { name: "Edit your comment" });
    fireEvent.change(editor, { target: { value: "mine, fixed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.some((c) => c.method === "PATCH")).toBe(true));
    expect(api.find((c) => c.method === "PATCH")).toEqual({ path: "/v1/posts/p1/comments/c1", method: "PATCH", body: { body: "mine, fixed" } });
  });

  it("deletes your own comment after confirming; declining deletes nothing", async () => {
    live.data = [comment("c1", { authorId: "me", authorName: "Me" })];
    open();
    confirmAnswer.yes = false;
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await act(async () => {});
    expect(api.some((c) => c.method === "DELETE")).toBe(false);
    confirmAnswer.yes = true;
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(api.some((c) => c.method === "DELETE")).toBe(true));
    expect(api.find((c) => c.method === "DELETE")!.path).toBe("/v1/posts/p1/comments/c1");
  });

  it("the post's author may delete anyone's comment", () => {
    auth.user = { uid: "author" };
    open();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("reacting to a comment goes through the comment's own reaction route", async () => {
    open();
    await waitFor(() => expect(screen.getByRole("button", { name: "Like" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    await waitFor(() => expect(api.some((c) => c.method === "PUT" && /\/comments\/c1\/reaction$/.test(c.path))).toBe(true));
  });
});

describe("CommentsSheet: review fixes", () => {
  it("Escape during an inline edit ends the edit, keeps the text and does not close the dialog", () => {
    live.data = [comment("c1", { authorId: "me", authorName: "Me", body: "mine" })];
    const onClose = open();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const editor = screen.getByRole("textbox", { name: "Edit your comment" });
    const notPrevented = fireEvent.keyDown(editor, { key: "Escape" });
    expect(notPrevented).toBe(false); // preventDefault: the browser's dialog cancel does not follow
    expect(screen.queryByRole("textbox", { name: "Edit your comment" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps an unsent comment per member and post, restores it, and clears it on send", async () => {
    const { unmount } = render(<CommentsSheet postId="p1" onClose={() => {}} />);
    write("half a thought");
    unmount();
    render(<CommentsSheet postId="p1" onClose={() => {}} />);
    expect(box().value).toBe("half a thought");
    cleanup();
    render(<CommentsSheet postId="p2" onClose={() => {}} />);
    expect(box().value).toBe(""); // another post
    cleanup();
    render(<CommentsSheet postId="p1" onClose={() => {}} />);
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(sent).toHaveLength(1));
    cleanup();
    render(<CommentsSheet postId="p1" onClose={() => {}} />);
    expect(box().value).toBe("");
  });

  it("a signed-in drafts store is cleared with the member's other drafts at sign-out", async () => {
    render(<CommentsSheet postId="p1" onClose={() => {}} />);
    write("left unsent");
    const { clearDrafts } = await import("@/lib/drafts");
    clearDrafts("me");
    cleanup();
    render(<CommentsSheet postId="p1" onClose={() => {}} />);
    expect(box().value).toBe("");
  });

  it("says so when offline, and nothing when online", () => {
    net.online = false;
    open();
    expect(screen.getByText(/You're offline\. Comments may be out of date/)).toBeInTheDocument();
    cleanup();
    net.online = true;
    open();
    expect(screen.queryByText(/You're offline/)).toBeNull();
  });

  it("the box says 'Add a comment…'", () => {
    open();
    expect(box()).toHaveAttribute("placeholder", "Add a comment…");
  });

  it("on a touch keyboard Enter is a new line and the button sends; Shift+Enter never sends", async () => {
    (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({ matches: q.includes("coarse") });
    open();
    write("two\nlines");
    expect(fireEvent.keyDown(box(), { key: "Enter" })).toBe(true); // not prevented: a newline
    expect(sent).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    await waitFor(() => expect(sent).toHaveLength(1));
  });

  it("after a delete focus goes to the writing box", async () => {
    live.data = [comment("c1", { authorId: "me", authorName: "Me" })];
    open();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(api.some((c) => c.method === "DELETE")).toBe(true));
    await waitFor(() => expect(box()).toHaveFocus());
  });

  it("the keyboard inset lifts the sheet, and pinch-zoom is not a keyboard", () => {
    const vv = (scale: number) => ({ scale, height: 400, offsetTop: 0, addEventListener: () => {}, removeEventListener: () => {} });
    (window as unknown as { visualViewport: unknown }).visualViewport = vv(1);
    open();
    expect(document.querySelector(".comments-sheet-card")).toHaveAttribute("data-kb", "up");
    cleanup();
    (window as unknown as { visualViewport: unknown }).visualViewport = vv(2);
    open();
    expect(document.querySelector(".comments-sheet-card")).not.toHaveAttribute("data-kb");
  });
});
