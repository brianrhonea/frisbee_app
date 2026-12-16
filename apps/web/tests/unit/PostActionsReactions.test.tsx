import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PostState, PublicPost, ReactionResult } from "@stall10/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

// PostActions: reactions in place of Like, optimistic with a rollback, and an API older than reactions.

let user: { uid: string } | null = { uid: "me" };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/components/ShareButton", () => ({ ShareButton: () => null, postUrl: (id: string) => `/p/${id}` }));

const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
let respond: (path: string, method?: string, body?: unknown) => Promise<unknown>;
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: (_u: unknown, path: string, o?: { method?: string; body?: unknown }) => {
      calls.push({ path, method: o?.method, body: o?.body });
      return respond(path, o?.method, o?.body);
    },
  };
});
let stateFor: () => Promise<PostState | undefined>;
vi.mock("@/lib/postState", () => ({ postState: () => stateFor() }));

import { PostActions } from "@/components/PostActions";
import { ApiError } from "@/lib/client";

const post = (over: Partial<PublicPost> = {}) => ({ id: "p1", authorId: "a", likeCount: 0, repostCount: 0, commentCount: 0, ...over }) as PublicPost;
const baseState = { liked: false, reposted: false, canRepost: true, likeCount: 0, repostCount: 0 };
const summary = (counts: Record<string, number>) => {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { counts, total, top: Object.keys(counts) } as never;
};

beforeEach(() => {
  user = { uid: "me" };
  calls.length = 0;
  respond = () => Promise.reject(new Error("unexpected"));
  stateFor = () => Promise.resolve({ ...baseState, myReaction: null, reactions: summary({}) } as PostState);
});

const like = () => screen.getByRole("button", { name: /^(Like|Reaction: )/ });

describe("PostActions reactions", () => {
  it("shows my reaction and everyone's totals from the state", async () => {
    stateFor = () => Promise.resolve({ ...baseState, myReaction: "fire", reactions: summary({ fire: 2, like: 1 }) } as PostState);
    render(<PostActions post={post()} />);
    const b = await screen.findByRole("button", { name: "Reaction: Fire" });
    expect(b).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /3 reactions \(Fire 2, Like 1\).*See who reacted/ })).toBeInTheDocument();
  });

  it("is disabled until the state arrives", async () => {
    let done!: (s: PostState) => void;
    stateFor = () => new Promise((r) => (done = r));
    render(<PostActions post={post()} />);
    expect(like()).toBeDisabled();
    await act(async () => done({ ...baseState, myReaction: null, reactions: summary({}) } as PostState));
    expect(like()).toBeEnabled();
  });

  it("a click reacts with a like at once, then takes the API's totals", async () => {
    let answer!: (r: ReactionResult) => void;
    respond = () => new Promise((r) => (answer = r));
    render(<PostActions post={post()} />);
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(like());
    // Optimistic: pressed and counted before the API answers.
    expect(screen.getByRole("button", { name: "Reaction: Like" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /1 reaction \(Like 1\).*See who reacted/ })).toBeInTheDocument();
    await waitFor(() => expect(calls).toEqual([{ path: "/v1/posts/p1/reaction", method: "PUT", body: { type: "like" } }]));
    await act(async () => answer({ reaction: "like", counts: { like: 5 }, total: 5, top: ["like"] }));
    expect(screen.getByRole("button", { name: /5 reactions \(Like 5\).*See who reacted/ })).toBeInTheDocument();
  });

  it("clicking again removes it with DELETE", async () => {
    stateFor = () => Promise.resolve({ ...baseState, myReaction: "love", reactions: summary({ love: 1 }) } as PostState);
    respond = () => Promise.resolve({ reaction: null, counts: {}, total: 0, top: [] });
    render(<PostActions post={post()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Reaction: Love" }));
    expect(screen.queryByRole("button", { name: /reaction.*See who reacted/ })).toBeNull();
    await waitFor(() => expect(calls).toEqual([{ path: "/v1/posts/p1/reaction", method: "DELETE", body: undefined }]));
    expect(await screen.findByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "false");
  });

  it("changing the type moves the count from the old type to the new one", async () => {
    stateFor = () => Promise.resolve({ ...baseState, myReaction: "like", reactions: summary({ like: 2 }) } as PostState);
    let answer!: (r: ReactionResult) => void;
    respond = () => new Promise((r) => (answer = r));
    render(<PostActions post={post()} />);
    await screen.findByRole("button", { name: "Reaction: Like" });
    fireEvent.keyDown(like(), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Fire" }));
    expect(screen.getByRole("button", { name: /2 reactions \(Like 1, Fire 1\).*See who reacted/ })).toBeInTheDocument();
    await waitFor(() => expect(calls[0]).toEqual({ path: "/v1/posts/p1/reaction", method: "PUT", body: { type: "fire" } }));
    await act(async () => answer({ reaction: "fire", counts: { like: 1, fire: 1 }, total: 2, top: ["like", "fire"] }));
    expect(screen.getByRole("button", { name: "Reaction: Fire" })).toBeInTheDocument();
  });

  it("rolls back and says so when the API refuses", async () => {
    stateFor = () => Promise.resolve({ ...baseState, myReaction: null, reactions: summary({ like: 1 }) } as PostState);
    let fail!: (e: unknown) => void;
    respond = () => new Promise((_r, rej) => (fail = rej));
    render(<PostActions post={post()} />);
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(like());
    expect(screen.getByRole("button", { name: /2 reactions.*See who reacted/ })).toBeInTheDocument();
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => fail(new ApiError("You can't react to this post.", 403)));
    expect(screen.getByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /1 reaction \(Like 1\).*See who reacted/ })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("You can't react to this post.");
  });

  it("a failed removal puts the reaction back", async () => {
    stateFor = () => Promise.resolve({ ...baseState, myReaction: "clap", reactions: summary({ clap: 1 }) } as PostState);
    respond = () => Promise.reject(new Error("network"));
    render(<PostActions post={post()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Reaction: Clap" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reaction: Clap" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save your reaction");
  });

  it("two quick changes are sent one after the other and the last one wins", async () => {
    const answers: Array<(r: ReactionResult) => void> = [];
    respond = () => new Promise((r) => answers.push(r));
    render(<PostActions post={post()} />);
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(like());
    fireEvent.keyDown(like(), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Wow" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => {}); // the second waits for the first
    expect(calls).toHaveLength(1);
    await act(async () => answers[0]!({ reaction: "like", counts: { like: 1 }, total: 1, top: ["like"] }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({ path: "/v1/posts/p1/reaction", method: "PUT", body: { type: "wow" } });
    await act(async () => answers[1]!({ reaction: "wow", counts: { wow: 1 }, total: 1, top: ["wow"] }));
    expect(screen.getByRole("button", { name: "Reaction: Wow" })).toBeInTheDocument();
  });

  it("an older API without reaction fields: liked and likeCount show as a 👍", async () => {
    stateFor = () => Promise.resolve({ ...baseState, liked: true, likeCount: 3 } as PostState);
    render(<PostActions post={post({ likeCount: 3 })} />);
    expect(await screen.findByRole("button", { name: "Reaction: Like" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /3 reactions \(Like 3\).*See who reacted/ })).toBeInTheDocument();
  });

  it("an older API: the post's likeCount shows before the state arrives, and an unliked state is not pressed", async () => {
    let done!: (s: PostState) => void;
    stateFor = () => new Promise((r) => (done = r));
    render(<PostActions post={post({ likeCount: 2 })} />);
    expect(screen.getByRole("button", { name: /2 reactions \(Like 2\).*See who reacted/ })).toBeInTheDocument();
    await act(async () => done({ ...baseState, liked: false, likeCount: 2 } as PostState));
    expect(screen.getByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "false");
  });

  it("a live page's new totals replace ours", async () => {
    stateFor = () => Promise.resolve({ ...baseState, myReaction: null, reactions: summary({ like: 1 }) } as PostState);
    const { rerender } = render(<PostActions post={post({ reactions: summary({ like: 1 }) })} />);
    await waitFor(() => expect(like()).toBeEnabled());
    rerender(<PostActions post={post({ reactions: summary({ like: 1, love: 2 }) })} />);
    await waitFor(() => expect(screen.getByRole("button", { name: /3 reactions.*See who reacted/ })).toBeInTheDocument());
  });

  it("a repost's reactions go to its original", async () => {
    const original = post({ id: "orig" });
    respond = () => Promise.resolve({ reaction: "like", counts: { like: 1 }, total: 1, top: ["like"] });
    render(<PostActions post={post({ id: "r_orig_u", repostOf: { postId: "orig", authorId: "a" }, original })} />);
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(like());
    // The API resolves the original from the repost's id, as it does for likes.
    await waitFor(() => expect(calls[0]?.path).toBe("/v1/posts/r_orig_u/reaction"));
  });
});

describe("PostActions footer", () => {
  it("Like · Comment · Repost · Send in one equal row, the counts line above, 'You' once I have reacted", async () => {
    stateFor = () => Promise.resolve({ ...baseState, myReaction: "like", reactions: summary({ like: 1 }), repostCount: 2 } as PostState);
    render(<PostActions post={post({ commentCount: 3, repostCount: 2 })} onComment={() => {}} />);
    await screen.findByRole("button", { name: "Reaction: Like" });
    const names = Array.from(document.querySelectorAll(".post-footer-row button:not(.reaction-more)")).map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim());
    expect(names).toEqual(["Reaction: Like", "Comment", "Repost"]); // Send is the mocked ShareButton (null)
    expect(document.querySelector(".post-counts-reactions")).toHaveTextContent("You");
    expect(document.querySelector(".post-counts-more")).toHaveTextContent("3 comments · 2 reposts");
  });

  it("the comments count and the Comment button open the comments", async () => {
    const onComment = vi.fn();
    render(<PostActions post={post({ commentCount: 3 })} onComment={onComment} />);
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "3 comments" }));
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(onComment).toHaveBeenCalledTimes(2);
  });

  it("a reaction shows its name in its tone on the Like button", async () => {
    stateFor = () => Promise.resolve({ ...baseState, myReaction: "love", reactions: summary({ love: 1 }) } as PostState);
    render(<PostActions post={post()} />);
    const b = await screen.findByRole("button", { name: "Reaction: Love" });
    expect(b).toHaveClass("reaction-tone-love");
    expect(b).toHaveTextContent("Love");
  });

  it("when reading my reactions fails there is a Retry, the Like button waits, and Retry asks again", async () => {
    let n = 0;
    stateFor = () => (++n === 1 ? Promise.reject(new Error("offline")) : Promise.resolve({ ...baseState, myReaction: "fire", reactions: summary({ fire: 1 }) } as PostState));
    render(<PostActions post={post()} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load your reactions");
    expect(like()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Reaction: Fire" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(n).toBe(2);
  });
});

describe("PostActions for visitors", () => {
  it("shows the totals and a sign-up link, no reaction button, and asks the API nothing", () => {
    user = null;
    render(<PostActions post={post({ reactions: summary({ like: 2 }) })} />);
    expect(screen.getByRole("img", { name: /2 reactions/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign up to react and reply" })).toHaveAttribute("href", "/sign-up");
    expect(screen.queryByRole("button", { name: /Like|Reaction/ })).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("PostActions Repost visibility", () => {
  const repostBtn = () => screen.queryByRole("button", { name: /^Repost(ed)?$/ });
  const stateWith = (over: Partial<PostState>) => () => Promise.resolve({ ...baseState, myReaction: null, reactions: summary({}), ...over } as PostState);

  it("is shown when the post can be reposted", async () => {
    render(<PostActions post={post()} />);
    await waitFor(() => expect(like()).toBeEnabled());
    expect(repostBtn()).toBeInTheDocument();
  });

  it("is hidden while the state has not loaded (no button stuck disabled)", () => {
    stateFor = () => new Promise(() => {});
    render(<PostActions post={post()} />);
    expect(repostBtn()).toBeNull();
  });

  it("is hidden when the state could not load", async () => {
    stateFor = () => Promise.reject(new Error("offline"));
    render(<PostActions post={post()} />);
    await screen.findByText(/Couldn't load your reactions/);
    expect(repostBtn()).toBeNull();
  });

  it("is hidden for my own post and for a private one (the server says canRepost is false)", async () => {
    stateFor = stateWith({ canRepost: false });
    render(<PostActions post={post()} />);
    await waitFor(() => expect(like()).toBeEnabled());
    expect(repostBtn()).toBeNull();
  });

  it("stays when I have already reposted, even if the post is now private, so it can be undone", async () => {
    stateFor = stateWith({ canRepost: false, reposted: true });
    render(<PostActions post={post()} />);
    const b = await screen.findByRole("button", { name: "Reposted" });
    expect(b).toHaveAttribute("aria-pressed", "true");
  });

  // The footer row: Like, Comment, the Repost slot, Send. Send keeps its slot (no layout shift) with or without Repost.
  const rowKinds = () => {
    const row = document.querySelector(".post-footer-row")!;
    return [...row.children].map((c) => (c.classList.contains("repost-slot") ? "slot" : c.classList.contains("reaction-wrap") ? "like" : "other"));
  };
  it("keeps one fixed slot for Repost, so Send is in the same place with and without it", async () => {
    stateFor = () => new Promise(() => {});
    const loading = render(<PostActions post={post()} />);
    const before = rowKinds();
    expect(before).toContain("slot");
    const indexLoading = [...document.querySelector(".post-footer-row")!.children].length;
    loading.unmount();

    stateFor = stateWith({ canRepost: false });
    const off = render(<PostActions post={post()} />);
    await waitFor(() => expect(like()).toBeEnabled());
    expect(rowKinds()).toEqual(before);
    off.unmount();

    stateFor = stateWith({ canRepost: true });
    render(<PostActions post={post()} />);
    await screen.findByRole("button", { name: "Repost" });
    expect(rowKinds()).toEqual(before);
    expect([...document.querySelector(".post-footer-row")!.children].length).toBe(indexLoading);
  });

  it("the empty slot has nothing to focus or announce: only an aria-hidden sizer", async () => {
    stateFor = stateWith({ canRepost: false });
    render(<PostActions post={post()} />);
    await waitFor(() => expect(like()).toBeEnabled());
    const slot = screen.getByTestId("repost-slot");
    expect(slot.querySelector("button, a, input, [tabindex]")).toBeNull();
    const sizer = slot.querySelector(".repost-sizer")!;
    expect(sizer).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText("Repost")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Repost/ })).toBeNull();
  });

  it("the slot reserves the width of the widest label (Reposted), (the sizer is visibility:hidden)", async () => {
    stateFor = stateWith({ canRepost: false });
    render(<PostActions post={post()} />);
    await waitFor(() => expect(like()).toBeEnabled());
    const slot = screen.getByTestId("repost-slot");
    expect(slot.querySelector(".repost-sizer")).toHaveTextContent("Reposted");
    const css = readFileSync(join(__dirname, "../../components/reactions/reactions.css"), "utf8");
    expect(css).toMatch(/\.repost-slot > \.repost-sizer \{ visibility: hidden;/);
  });

  it("is hidden when signed out", () => {
    user = null;
    render(<PostActions post={post()} />);
    expect(repostBtn()).toBeNull();
  });

  it("is hidden when the original is missing", () => {
    render(<PostActions post={post({ repostOf: { postId: "gone", authorId: "a" } })} />);
    expect(repostBtn()).toBeNull();
  });
});
