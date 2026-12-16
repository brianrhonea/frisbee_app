import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactionResult, ReactionState } from "@stall10/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Reactions on a team post: the member's own from the batched team-post state, the totals from the post itself.

let user: { uid: string } | null = { uid: "me" };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
const keepalives: Array<boolean | undefined> = [];
let respond: () => Promise<unknown>;
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: (_u: unknown, path: string, o?: { method?: string; body?: unknown; keepalive?: boolean }) => {
      keepalives.push(o?.keepalive);
      calls.push({ path, method: o?.method, body: o?.body });
      return respond();
    },
  };
});
const asked: string[] = [];
let stateFor: () => Promise<(ReactionState & { canListReactors?: boolean }) | undefined>;
vi.mock("@/lib/postState", () => ({
  teamPostState: (_u: unknown, teamId: string, postId: string) => {
    asked.push(`${teamId}/${postId}`);
    return stateFor();
  },
}));
vi.mock("@/components/team/TeamPostComments", () => ({ TeamPostComments: () => <div>thread</div> }));

import { TeamPostCard } from "@/components/team/TeamPostCard";
import { ApiError } from "@/lib/client";

const summary = (counts: Record<string, number>) => {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { counts, total, top: Object.keys(counts) } as never;
};
const post = (over: Record<string, unknown> = {}) => ({ id: "p1", body: "Practice moves", createdAt: "2026-12-01T10:00:00Z", reactionCounts: { like: 1 }, ...over }) as never;
const card = (over: Record<string, unknown> = {}, props: Record<string, unknown> = {}) => render(<TeamPostCard post={post(over)} teamName="Gulls" teamId="t1" {...props} />);
const like = () => screen.getByRole("button", { name: /^(Like|Reaction: )/ });

beforeEach(() => {
  user = { uid: "me" };
  calls.length = 0;
  keepalives.length = 0;
  asked.length = 0;
  respond = () => Promise.reject(new Error("unexpected"));
  stateFor = () => Promise.resolve({ myReaction: null, reactions: summary({ like: 1 }) });
});

describe("TeamPostCard reactions", () => {
  it("asks the team-post state for team/post and shows my reaction, with the totals from the document's reactionCounts", async () => {
    stateFor = () => Promise.resolve({ myReaction: "love", reactions: summary({ love: 1, like: 1 }) });
    card({ reactionCounts: { love: 1, like: 1 } });
    expect(await screen.findByRole("button", { name: "Reaction: Love" })).toHaveAttribute("aria-pressed", "true");
    expect(asked).toEqual(["t1/p1"]);
    expect(screen.getByRole("button", { name: /2 reactions.*See who reacted/ })).toBeInTheDocument();
  });

  it("canListReactors false: the counts show, with no button that opens who reacted", async () => {
    stateFor = () => Promise.resolve({ myReaction: null, reactions: summary({ like: 1 }), canListReactors: false });
    card();
    await waitFor(() => expect(like()).toBeEnabled());
    expect(screen.getByRole("img", { name: /1 reaction \(Like 1\)/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /See who reacted/ })).toBeNull();
  });

  it("canListReactors true, or missing (an older API): the counts open who reacted", async () => {
    for (const extra of [{ canListReactors: true }, {}]) {
      stateFor = () => Promise.resolve({ myReaction: null, reactions: summary({ like: 1 }), ...extra });
      const r = card();
      await waitFor(() => expect(like()).toBeEnabled());
      expect(screen.getByRole("button", { name: /1 reaction.*See who reacted/ })).toBeInTheDocument();
      r.unmount();
    }
  });

  it("uses the API's reactions when the post has them", async () => {
    stateFor = () => Promise.resolve({ myReaction: null, reactions: summary({ clap: 4 }) });
    card({ reactionCounts: undefined, reactions: summary({ clap: 4 }) });
    await waitFor(() => expect(like()).toBeEnabled());
    expect(screen.getByRole("button", { name: /4 reactions \(Clap 4\)/ })).toBeInTheDocument();
  });

  it("a click reacts at once and PUTs to the team post's reaction route", async () => {
    let answer!: (r: ReactionResult) => void;
    respond = () => new Promise((r) => (answer = r));
    card();
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(like());
    expect(screen.getByRole("button", { name: "Reaction: Like" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /2 reactions/ })).toBeInTheDocument();
    await waitFor(() => expect(calls).toEqual([{ path: "/v1/teams/t1/posts/p1/reaction", method: "PUT", body: { type: "like" } }]));
    expect(keepalives).toEqual([true]); // a reaction write survives leaving the page
    await act(async () => answer({ reaction: "like", counts: { like: 2 }, total: 2, top: ["like"] }));
    expect(screen.getByRole("button", { name: "Reaction: Like" })).toBeInTheDocument();
  });

  it("takes it back with DELETE", async () => {
    stateFor = () => Promise.resolve({ myReaction: "fire", reactions: summary({ fire: 1 }) });
    respond = () => Promise.resolve({ reaction: null, counts: {}, total: 0, top: [] });
    card({ reactionCounts: { fire: 1 } });
    fireEvent.click(await screen.findByRole("button", { name: "Reaction: Fire" }));
    await waitFor(() => expect(calls).toEqual([{ path: "/v1/teams/t1/posts/p1/reaction", method: "DELETE", body: undefined }]));
    expect(keepalives).toEqual([true]);
    expect(await screen.findByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "false");
  });

  it("rolls back when the API refuses and says why", async () => {
    let fail!: (e: unknown) => void;
    respond = () => new Promise((_r, rej) => (fail = rej));
    card();
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(like());
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => fail(new ApiError("You can't react to this post.", 403)));
    expect(screen.getByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /1 reaction \(Like 1\)/ })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("You can't react to this post.");
  });

  it("a post the state leaves out (not visible to the member) shows the totals only", async () => {
    stateFor = () => Promise.resolve(undefined);
    card();
    await waitFor(() => expect(asked).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Like/ })).toBeNull());
    expect(screen.getByRole("img", { name: /1 reaction/ })).toBeInTheDocument();
  });

  it("an API without team-post state (404) shows the totals only", async () => {
    stateFor = () => Promise.reject(new ApiError("Not found", 404));
    card();
    await waitFor(() => expect(screen.queryByRole("button", { name: /Like/ })).toBeNull());
    expect(screen.getByRole("img", { name: /1 reaction/ })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("any other failure of the state read says so with a Retry, the button waits, and Retry reads it again", async () => {
    stateFor = () => Promise.reject(new ApiError("Down", 500));
    card();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your reactions");
    expect(like()).toBeDisabled();
    stateFor = () => Promise.resolve({ myReaction: "clap", reactions: summary({ clap: 1 }) });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Reaction: Clap" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(asked).toHaveLength(2);
  });

  it("a Retry that fails again stays available (never a button disabled for good)", async () => {
    stateFor = () => Promise.reject(new ApiError("Down", 500));
    card();
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(await screen.findByRole("button", { name: "Retry" })).toBeEnabled();
  });

  it("a visitor sees the totals and no button, and nothing is asked", () => {
    user = null;
    card();
    expect(screen.queryByRole("button", { name: /Like/ })).toBeNull();
    expect(screen.getByRole("img", { name: /1 reaction/ })).toBeInTheDocument();
    expect(asked).toHaveLength(0);
  });

  it("without a team (a tournament's news) it shows no reaction button and asks nothing", () => {
    render(<TeamPostCard post={post()} teamName="Host" />);
    expect(screen.queryByRole("button", { name: /Like/ })).toBeNull();
    expect(asked).toHaveLength(0);
  });

  it("totals from the live document replace ours", async () => {
    const { rerender } = card();
    await waitFor(() => expect(like()).toBeEnabled());
    rerender(<TeamPostCard post={post({ reactionCounts: { like: 1, wow: 2 } })} teamName="Gulls" teamId="t1" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /3 reactions/ })).toBeInTheDocument());
  });

  // S6: comments are for members, so a viewer who cannot open them sees no count either (as the app).
  it("a non-member (no way to open comments) sees no comment count", async () => {
    card({ commentCount: 5 });
    await waitFor(() => expect(like()).toBeEnabled());
    expect(screen.queryByText(/comments?$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /comment/i })).toBeNull();
  });

  it("a visitor (signed out) sees no comment count either", () => {
    user = null;
    card({ commentCount: 5 });
    expect(screen.queryByText(/5 comments/)).toBeNull();
  });

  it("sits beside the comments toggle for members", async () => {
    card({ commentCount: 2 }, { comments: () => <div>thread</div> });
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /2 comments/ }));
    expect(screen.getByText("thread")).toBeInTheDocument();
  });
});
