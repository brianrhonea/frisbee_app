import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MyCommentReactions, ReactionResult } from "@stall10/shared";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Reactions on comments of a player post and a team post: the thread's "mine" read once, totals from each comment.

const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
let respond: (path: string) => Promise<unknown>;
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return {
    ...actual,
    callApi: (_u: unknown, path: string, o?: { method?: string; body?: unknown }) => {
      calls.push({ path, method: o?.method, body: o?.body });
      return respond(path);
    },
  };
});

import { CommentReactions, useMyCommentReactions } from "@/components/reactions/CommentReactions";
import { ApiError } from "@/lib/client";

const me = { uid: "me" } as User;
const path = "/v1/posts/p1/comments/c1";

function Row(props: Partial<React.ComponentProps<typeof CommentReactions>>) {
  return (
    <CommentReactions user={me} commentPath={path} commentId="c1" mine={{}} mineFailed={false} {...props}>
      {({ like, pill }) => (
        <>
          <span className="comment-meta">{like}</span>
          <span data-testid="pill">{pill}</span>
        </>
      )}
    </CommentReactions>
  );
}
const like = () => screen.getByRole("button", { name: /^(Like|Reaction: )/ });

beforeEach(() => {
  calls.length = 0;
  respond = () => Promise.reject(new Error("unexpected"));
});

describe("CommentReactions", () => {
  it("shows my reaction from the thread's mine, and the comment's own totals", async () => {
    render(<Row mine={{ c1: "fire" }} reactionCounts={{ fire: 2, like: 1 }} />);
    expect(await screen.findByRole("button", { name: "Reaction: Fire" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /3 reactions \(Fire 2, Like 1\)/ })).toBeInTheDocument();
  });

  it("a comment I did not react to is not pressed", async () => {
    render(<Row mine={{ other: "love" }} reactionCounts={{ love: 1 }} />);
    await waitFor(() => expect(like()).toBeEnabled());
    expect(like()).toHaveAttribute("aria-pressed", "false");
  });

  it("waits for the thread's answer", async () => {
    const { rerender } = render(<Row mine={null} />);
    expect(like()).toBeDisabled();
    rerender(<Row mine={{}} />);
    await waitFor(() => expect(like()).toBeEnabled());
  });

  it("reacts with PUT to the comment's reaction route, optimistically, and takes the API's totals", async () => {
    let answer!: (r: ReactionResult) => void;
    respond = () => new Promise((r) => (answer = r));
    render(<Row reactionCounts={{ like: 1 }} />);
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(like());
    expect(screen.getByRole("button", { name: "Reaction: Like" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /2 reactions/ })).toBeInTheDocument();
    await waitFor(() => expect(calls).toEqual([{ path: `${path}/reaction`, method: "PUT", body: { type: "like" } }]));
    await act(async () => answer({ reaction: "like", counts: { like: 4 }, total: 4, top: ["like"] }));
    expect(screen.getByRole("button", { name: /4 reactions/ })).toBeInTheDocument();
  });

  it("removes with DELETE", async () => {
    respond = () => Promise.resolve({ reaction: null, counts: {}, total: 0, top: [] });
    render(<Row mine={{ c1: "wow" }} reactionCounts={{ wow: 1 }} />);
    fireEvent.click(await screen.findByRole("button", { name: "Reaction: Wow" }));
    await waitFor(() => expect(calls).toEqual([{ path: `${path}/reaction`, method: "DELETE", body: undefined }]));
  });

  it("rolls back and reports the error", async () => {
    const onError = vi.fn();
    respond = () => Promise.reject(new ApiError("Comments are closed.", 403));
    render(<Row onError={onError} reactionCounts={{ like: 1 }} />);
    await waitFor(() => expect(like()).toBeEnabled());
    fireEvent.click(like());
    await waitFor(() => expect(onError).toHaveBeenCalledWith("Comments are closed."));
    expect(screen.getByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /1 reaction \(Like 1\)/ })).toBeInTheDocument();
  });

  it("an older API (no mine, no reactionCounts): likedBy gives my like and the count", async () => {
    render(<Row mine={null} mineFailed likedBy={["me", "x"]} />);
    expect(await screen.findByRole("button", { name: "Reaction: Like" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /2 reactions \(Like 2\)/ })).toBeInTheDocument();
  });

  it("an older API where I did not like it", async () => {
    render(<Row mine={null} mineFailed likedBy={["x"]} />);
    await waitFor(() => expect(like()).toBeEnabled());
    expect(like()).toHaveAttribute("aria-pressed", "false");
  });

  it("new totals from the live comment replace ours", async () => {
    const { rerender } = render(<Row reactionCounts={{ like: 1 }} />);
    await waitFor(() => expect(like()).toBeEnabled());
    rerender(<Row reactionCounts={{ like: 1, love: 3 }} />);
    await waitFor(() => expect(screen.getByRole("button", { name: /4 reactions/ })).toBeInTheDocument());
  });
});

describe("useMyCommentReactions", () => {
  function Probe({ p }: { p: string }) {
    const { mine, failed } = useMyCommentReactions(me, p);
    return <p>{failed ? "failed" : mine === null ? "loading" : JSON.stringify(mine)}</p>;
  }

  it("reads the thread's mine once", async () => {
    respond = () => Promise.resolve({ c1: "fire" } satisfies MyCommentReactions);
    const { rerender } = render(<Probe p="/v1/posts/p1/comments/reactions/mine" />);
    expect(screen.getByText("loading")).toBeInTheDocument();
    expect(await screen.findByText('{"c1":"fire"}')).toBeInTheDocument();
    rerender(<Probe p="/v1/posts/p1/comments/reactions/mine" />);
    expect(calls).toHaveLength(1);
  });

  it("a failure is reported as failed (the caller falls back to likedBy)", async () => {
    respond = () => Promise.reject(new ApiError("Not found", 404));
    render(<Probe p="/v1/posts/p1/comments/reactions/mine" />);
    expect(await screen.findByText("failed")).toBeInTheDocument();
  });

  it("another thread reads again", async () => {
    respond = (p) => Promise.resolve(p.includes("p2") ? { c9: "clap" } : {});
    const { rerender } = render(<Probe p="/v1/posts/p1/comments/reactions/mine" />);
    await screen.findByText("{}");
    rerender(<Probe p="/v1/posts/p2/comments/reactions/mine" />);
    expect(await screen.findByText('{"c9":"clap"}')).toBeInTheDocument();
  });
});
