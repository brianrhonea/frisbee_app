import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Home: a team post gets the comments dialog only when the viewer is on that team (the same rule as the team page).

const seen: Array<{ teamId: string; commentsSheet?: boolean; moderator?: boolean }> = [];
const feed = {
  items: [
    { kind: "team", id: "t:a", createdAt: "2026-12-01T00:00:00Z", teamId: "a", teamName: "A", member: true, post: { id: "p1" } },
    { kind: "team", id: "t:b", createdAt: "2026-12-01T00:00:00Z", teamId: "b", teamName: "B", member: false, post: { id: "p2" } },
    { kind: "team", id: "t:c", createdAt: "2026-12-01T00:00:00Z", teamId: "c", teamName: "C", member: true, post: { id: "p3" } },
  ],
  loaded: true, hasMore: false, loadingMore: false, loadMore: vi.fn(), followsAnything: true,
};
vi.mock("@/components/home/useForYou", () => ({ useForYou: () => feed }));
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => ({ data: [{ id: "a", members: { me: "owner" } }, { id: "c", members: { me: "player" } }] }) }));
vi.mock("@/components/PostCard", () => ({ PostCard: () => null }));
vi.mock("@/components/team/TeamPostCard", () => ({ TeamPostCard: (p: { teamId: string; commentsSheet?: boolean; moderator?: boolean }) => (seen.push(p), null) }));
vi.mock("@/components/home/StartOrJoin", () => ({ StartOrJoinButton: () => null }));

import { ForYouFeed } from "@/components/home/ForYou";

describe("ForYouFeed team posts", () => {
  it("a member's team post opens its comments in the dialog; another team's does not", () => {
    render(<ForYouFeed uid="me" users={{ posts: [], next: null, loadMore: async () => {}, busy: false, error: false }} needsUsername={false} />);
    expect(seen.find((p) => p.teamId === "a")!.commentsSheet).toBe(true);
    expect(seen.find((p) => p.teamId === "b")!.commentsSheet).toBe(false);
  });

  it("only a viewer who manages the team (manageTeam) may moderate its thread", () => {
    seen.length = 0;
    render(<ForYouFeed uid="me" users={{ posts: [], next: null, loadMore: async () => {}, busy: false, error: false }} needsUsername={false} />);
    expect(seen.find((p) => p.teamId === "a")!.moderator).toBe(true); // owner
    expect(seen.find((p) => p.teamId === "c")!.moderator).toBe(false); // player
    expect(seen.find((p) => p.teamId === "b")!.moderator).toBe(false); // not a member
  });
});
