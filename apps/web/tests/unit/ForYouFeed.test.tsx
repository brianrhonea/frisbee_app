import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Home's one feed: the posts, loading, empty and error states, and the way on to the community.

type Item = { kind: "user"; id: string; createdAt: string; post: { id: string; body: string } };
const feed = {
  items: [] as Item[],
  loaded: true,
  hasMore: false,
  loadingMore: false,
  loadMore: vi.fn(),
  followsAnything: true,
};
vi.mock("@/components/home/useForYou", () => ({ useForYou: () => feed }));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [{ id: "t1" }] }) }));
vi.mock("@/components/PostCard", () => ({ PostCard: ({ post }: { post: { body: string } }) => <article>{post.body}</article> }));
vi.mock("@/components/team/TeamPostCard", () => ({ TeamPostCard: () => null }));
vi.mock("@/components/home/StartOrJoin", () => ({ StartOrJoinButton: () => null }));

import { ForYouFeed } from "@/components/home/ForYou";

const users = { posts: [], next: null, loadMore: async () => {}, busy: false, error: false };
const item = (id: string): Item => ({ kind: "user", id: `u:${id}`, createdAt: "2026-12-01T00:00:00Z", post: { id, body: `post ${id}` } });

beforeEach(() => {
  feed.items = [];
  feed.loaded = true;
  feed.hasMore = false;
});

describe("ForYouFeed", () => {
  it("ends with a link to the community once everything is loaded", () => {
    feed.items = [item("a"), item("b")];
    render(<ForYouFeed uid="me" users={users} needsUsername={false} />);
    expect(screen.getByText("post a")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See more from the community" })).toHaveAttribute("href", "/community");
  });

  it("has no end link while there is more to load", () => {
    feed.items = [item("a")];
    feed.hasMore = true;
    render(<ForYouFeed uid="me" users={users} needsUsername={false} />);
    expect(screen.queryByRole("link", { name: "See more from the community" })).toBeNull();
  });

  it("loading", () => {
    feed.loaded = false;
    render(<ForYouFeed uid="me" users={users} needsUsername={false} />);
    expect(screen.getByText("Loading posts…")).toBeInTheDocument();
  });

  it("an error with nothing to show", () => {
    render(<ForYouFeed uid="me" users={{ ...users, error: true }} needsUsername={false} />);
    expect(screen.getByText(/Couldn.t load posts/)).toBeInTheDocument();
  });

  it("empty: a link to the community and to find people", () => {
    render(<ForYouFeed uid="me" users={users} needsUsername={false} />);
    expect(screen.getByText(/No posts yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See what the community is posting/ })).toHaveAttribute("href", "/community");
    expect(screen.getByRole("link", { name: /find people and teams to follow/ })).toHaveAttribute("href", "/explore");
  });
});
