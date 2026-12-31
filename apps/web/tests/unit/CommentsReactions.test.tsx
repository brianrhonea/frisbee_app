import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A post's comments: each comment gets a reaction button; the member's own reactions are read once for the thread.

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/lib/live", () => ({
  useLiveQuery: () => ({
    data: [
      { id: "c2", body: "Second", authorId: "ben", authorName: "Ben", reactionCounts: { love: 2 }, createdAt: "2026-12-01T10:05:00Z" },
      { id: "c1", body: "First", authorId: "cam", authorName: "Cam", reactionCounts: { fire: 1 }, createdAt: "2026-12-01T10:00:00Z" },
    ],
  }),
}));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: () => false }) }));
vi.mock("@/components/Report", () => ({ ReportButton: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => vi.fn() }));
const paths: string[] = [];
let mineAnswer: () => Promise<unknown>;
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (_u: unknown, path: string) => (paths.push(path), mineAnswer()) };
});

import { Comments } from "@/components/Comments";
import { ApiError } from "@/lib/client";

const row = (text: string) => screen.getByText(text).closest(".comment") as HTMLElement;

beforeEach(() => {
  paths.length = 0;
  mineAnswer = () => Promise.resolve({ c1: "fire" });
});

describe("Comments reactions", () => {
  it("reads the member's reactions on the thread once, and shows each comment's own", async () => {
    render(<Comments postId="p1" />);
    await waitFor(() => expect(within(row("First")).getByRole("button", { name: "Reaction: Fire" })).toHaveAttribute("aria-pressed", "true"));
    expect(paths).toEqual(["/v1/posts/p1/comments/reactions/mine"]);
    const second = within(row("Second"));
    expect(second.getByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "false");
    expect(second.getByRole("button", { name: /2 reactions \(Love 2\)/ })).toBeInTheDocument();
    expect(within(row("First")).getByRole("button", { name: /1 reaction \(Fire 1\)/ })).toBeInTheDocument();
  });

  it("an API without the mine route still lists comments, with the old like as a 👍", async () => {
    mineAnswer = () => Promise.reject(new ApiError("Not found", 404));
    render(<Comments postId="p1" />);
    await waitFor(() => expect(within(row("Second")).getByRole("button", { name: "Like" })).toBeEnabled());
    expect(screen.getAllByRole("button", { name: "Like" })).toHaveLength(2);
    // S10: each comment has its own "More reactions" button for touch screen readers (invisible until focused).
    expect(screen.getAllByRole("button", { name: "More reactions" })).toHaveLength(2);
  });

  it("the meta line reads 'time · Like · Reply', Like becomes the reaction's name once reacted, and the pill sits on the bubble", async () => {
    render(<Comments postId="p1" />);
    const first = within(row("First"));
    await waitFor(() => expect(first.getByRole("button", { name: "Reaction: Fire" })).toBeEnabled());
    const meta = row("First").querySelector(".comment-meta") as HTMLElement;
    const names = Array.from(meta.querySelectorAll("button:not(.reaction-more)")).map((b) => b.textContent);
    expect(names.slice(0, 2)).toEqual(["Fire", "Reply"]);
    expect(meta.querySelectorAll(".comment-dot")).toHaveLength(2);
    expect(first.getByRole("button", { name: "Reaction: Fire" })).toHaveClass("reaction-tone-fire");
    // The pill: the top emoji and the total, a child of the bubble's wrapper (not of the meta line), opening who reacted.
    const pill = first.getByRole("button", { name: /1 reaction \(Fire 1\).*See who reacted/ });
    expect(pill).toHaveTextContent("🔥1");
    expect(pill).toHaveClass("reaction-pill");
    expect(pill.parentElement).toHaveClass("comment-bubble-wrap");
    expect(meta.contains(pill)).toBe(false);
  });
});
