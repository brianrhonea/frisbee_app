import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// QA (CS1): the whole path on Home, with the real ForYouFeed, TeamPostCard, CommentsSheet and TeamPostComments (only data is faked):
// a team admin sees Delete on anyone's comment in the sheet, a plain player only on their own, a non-member gets no sheet at all.

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
const live: { data: unknown[] } = { data: [] };
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: live.data, error: null }) }));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: (id?: string) => id === "mal" }) }));
vi.mock("@/lib/online", () => ({ useOnline: () => true }));
vi.mock("@/components/Report", () => ({ ReportButton: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => () => Promise.resolve(true) }));
vi.mock("@/lib/createOnce", () => ({ postWithId: () => Promise.resolve({}) }));
const api: Array<{ path: string; method?: string }> = [];
vi.mock("@/lib/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/client")>("@/lib/client")),
  callApi: (_u: unknown, path: string, init?: { method?: string }) => (api.push({ path, method: init?.method }), Promise.resolve({})),
}));
vi.mock("@/components/reactions/CommentReactions", () => ({
  CommentReactions: ({ children }: { children: (p: { like: null; pill: null }) => React.ReactNode }) => <>{children({ like: null, pill: null })}</>,
  useMyCommentReactions: () => ({ mine: {}, failed: false }),
}));
vi.mock("@/components/reactions/TeamPostReactions", () => ({
  TeamPostReactions: ({ onComment }: { onComment?: (el?: HTMLElement) => void }) =>
    onComment ? <button type="button" onClick={(e) => onComment(e.currentTarget)}>Comment</button> : <p>no comment button</p>,
}));
const teamsData: { data: unknown[] } = { data: [] };
vi.mock("@/components/useMyTeams", () => ({ useMyTeams: () => teamsData }));
const feed = {
  items: [{ kind: "team", id: "t:a", createdAt: "2026-12-01T00:00:00Z", teamId: "a", teamName: "A", member: true, post: { id: "p1", body: "Practice", authorName: "Coach", createdAt: "2026-12-01T10:00:00Z" } }],
  loaded: true, hasMore: false, loadingMore: false, loadMore: vi.fn(), followsAnything: true,
};
vi.mock("@/components/home/useForYou", () => ({ useForYou: () => feed }));
vi.mock("@/components/PostCard", () => ({ PostCard: () => null }));
vi.mock("@/components/home/StartOrJoin", () => ({ StartOrJoinButton: () => null }));

import { ForYouFeed } from "@/components/home/ForYou";

const c = (id: string, authorId: string, body: string) => ({ id, authorId, authorName: authorId, body, createdAt: `2026-12-01T10:0${id.length}:00Z` });
const home = () => render(<ForYouFeed uid="me" users={{ posts: [], next: null, loadMore: async () => {}, busy: false, error: false }} needsUsername={false} />);

beforeEach(() => {
  cleanup();
  api.length = 0;
  live.data = [c("c1", "ben", "ben says hi"), c("c22", "me", "my own"), c("c333", "mal", "a blocked one")];
  feed.items[0].member = true;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const openSheet = () => fireEvent.click(screen.getByRole("button", { name: "Comment" }));

describe("Home team-post sheet: who can delete what", () => {
  it("the team's owner deletes anyone's comment, and the DELETE goes to that comment's route", async () => {
    teamsData.data = [{ id: "a", members: { me: "owner" } }];
    home();
    openSheet();
    expect(screen.getByText("ben says hi")).toBeInTheDocument();
    const deletes = screen.getAllByRole("button", { name: "Delete" });
    expect(deletes).toHaveLength(2); // ben's and mine; the blocked one is not shown at all
    // Ben's comment is not the moderator's own: its Delete is the one in his row.
    const row = screen.getByText("ben says hi").closest(".comment") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Delete" }));
    await vi.waitFor(() => expect(api.some((x) => x.method === "DELETE")).toBe(true));
    expect(api.find((x) => x.method === "DELETE")!.path).toBe("/v1/teams/a/posts/p1/comments/c1");
  });

  it("a member with the manageTeam permission (custom role) is a moderator too", () => {
    teamsData.data = [{ id: "a", members: { me: "player" }, memberPerms: { me: ["manageTeam"] } }];
    home();
    openSheet();
    expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(2);
  });

  it("a plain player deletes only their own", () => {
    teamsData.data = [{ id: "a", members: { me: "player" } }];
    home();
    openSheet();
    expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(1);
  });

  it("comments of someone blocked (either direction) never show in the sheet, for a moderator too", () => {
    teamsData.data = [{ id: "a", members: { me: "owner" } }];
    home();
    openSheet();
    expect(screen.queryByText("a blocked one")).toBeNull();
  });

  it("someone who is not on the team gets no Comment button that opens a sheet", () => {
    teamsData.data = [];
    feed.items[0].member = false;
    home();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Comment" })).toBeNull();
  });
});
