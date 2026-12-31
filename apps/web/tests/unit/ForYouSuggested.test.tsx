import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Suggested posts in Home's feed (contract 3.5 and 8): one after every 5 of the feed's own, the rest once the feed has ended.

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
vi.mock("@/components/team/TeamPostCard", () => ({ TeamPostCard: ({ post, teamHref }: { post: { body?: string }; teamHref?: string }) => <article data-team-href={teamHref}>{post.body}</article> }));
vi.mock("@/components/home/StartOrJoin", () => ({ StartOrJoinButton: () => null }));

import { ForYouFeed } from "@/components/home/ForYou";

const users = { posts: [], next: null, loadMore: async () => {}, busy: false, error: false };
const item = (id: string): Item => ({ kind: "user", id: `u:${id}`, createdAt: "2026-12-01T00:00:00Z", post: { id, body: `post ${id}` } });
const sug = (id: string) => ({ kind: "user" as const, post: { id, body: `suggested ${id}` } }) as never;
const main = (n: number) => Array.from({ length: n }, (_v, i) => item(`m${i + 1}`));
const order = () => screen.getAllByRole("article").map((a) => a.textContent);
const show = (suggested: unknown[]) => <ForYouFeed uid="me" users={users} needsUsername={false} suggested={suggested as never} />;

beforeEach(() => {
  feed.items = [];
  feed.loaded = true;
  feed.hasMore = false;
  feed.loadingMore = false;
});

describe("ForYouFeed suggested posts", () => {
  it("puts one suggested post after every fifth post, under the Suggested label", () => {
    feed.items = main(10);
    feed.hasMore = true;
    render(show([sug("s1"), sug("s2"), sug("s3")]));
    expect(order()).toEqual(["post m1", "post m2", "post m3", "post m4", "post m5", "suggested s1", "post m6", "post m7", "post m8", "post m9", "post m10", "suggested s2"]);
    expect(screen.getAllByText("Suggested")).toHaveLength(2);
    expect(screen.getAllByText(/Popular in the community/)).toHaveLength(2);
  });

  it("keeps the rest back while older pages may still come, and shows them once the feed has ended", () => {
    feed.items = main(2);
    feed.hasMore = true;
    const { rerender } = render(show([sug("s1")]));
    expect(order()).toEqual(["post m1", "post m2"]);
    feed.hasMore = false;
    rerender(show([sug("s1")]));
    expect(order()).toEqual(["post m1", "post m2", "suggested s1"]);
  });

  it("does not end the feed while a page is loading", () => {
    feed.items = main(2);
    feed.loadingMore = true;
    render(show([sug("s1")]));
    expect(order()).toEqual(["post m1", "post m2"]);
  });

  it("drops a suggestion that is already in the feed, and repeats", () => {
    feed.items = main(5);
    render(show([sug("m3"), sug("s1"), sug("s1")]));
    expect(order().filter((t) => t?.startsWith("suggested"))).toEqual(["suggested s1"]);
    expect(order().filter((t) => t === "post m3")).toHaveLength(1);
  });

  it("with no suggestions (none, or the read failed) the feed shows alone", () => {
    feed.items = main(6);
    render(show([]));
    expect(order()).toHaveLength(6);
    expect(screen.queryByText("Suggested")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("an empty feed shows its note, then what is popular", () => {
    render(show([sug("s1"), sug("s2")]));
    expect(screen.getByText(/No posts yet/)).toBeInTheDocument();
    expect(order()).toEqual(["suggested s1", "suggested s2"]);
  });

  it("an empty feed still loading shows no suggestions yet", () => {
    feed.loaded = false;
    render(show([sug("s1")]));
    expect(screen.getByText("Loading posts…")).toBeInTheDocument();
    expect(screen.queryByText("suggested s1")).toBeNull();
  });

  it("a suggested team post shows under its team's name", () => {
    feed.items = main(1);
    render(show([{ kind: "team", teamId: "t9", teamName: "Gulls", post: { id: "tp1", body: "team news" } }]));
    // The card carries the team link itself (its name, inside the card); there is no caption line above it.
    expect(screen.getByText("team news")).toHaveAttribute("data-team-href", "/teams/t9");
    expect(screen.queryByRole("link", { name: "Gulls" })).toBeNull();
    expect(order()).toEqual(["post m1", "team news"]);
    expect(screen.getByText("Suggested")).toBeInTheDocument();
  });

  it("the same id as a player's post does not hide a team post (keys differ by kind)", () => {
    feed.items = main(1);
    render(show([{ kind: "team", teamId: "t9", teamName: "Gulls", post: { id: "m1", body: "team news" } }]));
    expect(order()).toEqual(["post m1", "team news"]);
  });
});
