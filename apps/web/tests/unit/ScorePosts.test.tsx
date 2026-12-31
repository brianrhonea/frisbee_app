import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Tournament dashboard G3 (the app mirrors these): an automatic final-score post (kind "score") is a score row
// that opens the event and its game, in the tournament's News tab, the Home feed (a team post or a followed
// player-feed post) and a post page; a score map that is malformed reads as the plain text body; the host team's
// own page leaves score posts out. isScorePost and the post shape are @stall10/shared's.

let news: unknown[] = [];
const auth = { user: { uid: "u1" } as { uid: string } | null };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/live", () => ({
  useLiveQuery: (path: string | null) => ({ data: path ? news : undefined, error: null }),
  useLiveDoc: () => ({ data: undefined, error: null }),
  useChangeSignal: () => 0,
}));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: () => false }) }));
vi.mock("@/components/PostActions", () => ({ PostActions: () => null }));
vi.mock("@/components/Comments", () => ({ Comments: () => null }));
vi.mock("@/components/Composer", () => ({ Composer: () => null }));
vi.mock("@/components/Report", () => ({ BlockButton: () => null, ReportDialog: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => vi.fn() }));
vi.mock("@/lib/createOnce", () => ({ postWithId: vi.fn() }));

import { PostCard } from "@/components/PostCard";
import { TeamPostCard } from "@/components/team/TeamPostCard";
import { TournamentNews } from "@/components/tournaments/TournamentNews";
import { scoreViewOf, withoutScorePosts } from "@/lib/scorePosts";

const score = {
  tournamentId: "ev1",
  divisionId: "d1",
  gameId: "g7",
  teamAId: "a",
  teamAName: "Sirens",
  teamBId: "b",
  teamBName: "Kestrel",
  scoreA: 13,
  scoreB: 11,
  divisionLabel: "Club Women",
  roundLabel: "Pool A",
  field: 2,
  startsAt: "2027-01-09T15:00:00.000Z",
  finalAt: "2027-01-09T16:00:00.000Z",
};
const scorePost = (over: Record<string, unknown> = {}) => ({
  id: "score_d1_g7",
  kind: "score",
  score,
  title: "Final score",
  body: "Sirens 13–11 Kestrel · Club Women · Pool A",
  tournamentKey: "tournament_h1_ev1",
  tournamentName: "Spring Open",
  authorName: "Final scores",
  createdAt: new Date().toISOString(),
  public: true,
  likeCount: 0,
  repostCount: 0,
  ...over,
});
const plain = (over: Record<string, unknown> = {}) => ({ id: "p1", title: "Parking", body: "Lot B opens at 7.", authorName: "Host", createdAt: new Date().toISOString(), public: true, ...over });

beforeEach(() => {
  news = [];
  auth.user = { uid: "u1" };
});

describe("scoreViewOf", () => {
  it("reads a well-formed score post: teams, score, meta and a link to the game", () => {
    const v = scoreViewOf(scorePost())!;
    expect(v).toMatchObject({ teamA: "Sirens", teamB: "Kestrel", scoreA: 13, scoreB: 11, meta: "Club Women · Pool A" });
    expect(v.href).toBe("/tournaments/ev1?host=h1&division=d1&game=g7");
  });

  it("leaves out an empty division or round, and the host when the key is not this event's", () => {
    const v = scoreViewOf(scorePost({ score: { ...score, roundLabel: "" }, tournamentKey: "tournament_h1_other" }))!;
    expect(v.meta).toBe("Club Women");
    expect(v.href).toBe("/tournaments/ev1?division=d1&game=g7");
  });

  it("is null for ordinary posts and for malformed scores", () => {
    expect(scoreViewOf(plain())).toBeNull();
    expect(scoreViewOf({ kind: "score" })).toBeNull();
    expect(scoreViewOf({ kind: "score", score: null })).toBeNull();
    expect(scoreViewOf(scorePost({ score: { ...score, scoreA: "13" } }))).toBeNull();
    expect(scoreViewOf(scorePost({ score: { ...score, teamAName: undefined } }))).toBeNull();
    expect(scoreViewOf(scorePost({ score: { ...score, gameId: undefined } }))).toBeNull();
    expect(scoreViewOf(scorePost({ score: { ...score, scoreB: -1 } }))).toBeNull();
    expect(scoreViewOf(scorePost({ kind: "text" }))).toBeNull();
    expect(scoreViewOf(null)).toBeNull();
  });
});

describe("withoutScorePosts (the host team's own page)", () => {
  it("drops posts of kind score, malformed or not, and keeps the rest in order", () => {
    const list = [plain({ id: "a" }), scorePost(), { id: "m", kind: "score", body: "broken" }, plain({ id: "b" })];
    expect(withoutScorePosts(list).map((p) => p.id)).toEqual(["a", "b"]);
  });
});

describe("TeamPostCard (Home feed, News)", () => {
  it("shows a score post as a score row linking to the game", () => {
    render(<TeamPostCard post={scorePost() as never} teamName="Mesa" />);
    const link = screen.getByRole("link", { name: /Final score: Sirens 13, Kestrel 11/ });
    expect(link).toHaveAttribute("href", "/tournaments/ev1?host=h1&division=d1&game=g7");
    expect(within(link).getByText("Final")).toBeInTheDocument();
    expect(within(link).getByText("Sirens 13–11 Kestrel")).toBeInTheDocument();
    expect(within(link).getByText("Club Women · Pool A")).toBeInTheDocument();
    expect(within(link).getByText(/Spring Open/)).toBeInTheDocument();
  });

  it("shows a malformed score post's body as plain text", () => {
    render(<TeamPostCard post={scorePost({ score: { tournamentId: "ev1" } }) as never} teamName="Mesa" />);
    expect(screen.queryByRole("link", { name: /Final score/ })).toBeNull();
    expect(screen.getByText("Sirens 13–11 Kestrel · Club Women · Pool A")).toBeInTheDocument();
  });

  it("an ordinary post is unchanged", () => {
    render(<TeamPostCard post={plain() as never} teamName="Mesa" />);
    expect(screen.getByText("Lot B opens at 7.")).toBeInTheDocument();
    expect(screen.queryByText("Final")).toBeNull();
  });
});

describe("PostCard (a followed tournament's post in the player feed, a post page)", () => {
  it("shows a score post as a score row and a malformed one as its body", () => {
    const { unmount } = render(<PostCard post={scorePost() as never} />);
    expect(screen.getByRole("link", { name: /Final score: Sirens 13, Kestrel 11/ })).toHaveAttribute("href", expect.stringContaining("game=g7"));
    unmount();
    render(<PostCard post={scorePost({ score: { ...score, scoreA: null } }) as never} />);
    expect(screen.queryByRole("link", { name: /Final score/ })).toBeNull();
    expect(screen.getByText("Sirens 13–11 Kestrel · Club Women · Pool A")).toBeInTheDocument();
  });
});

describe("score posts have no Edit or Delete menu (parity)", () => {
  const menu = <details className="post-menu"><summary>More</summary><button type="button">Edit</button><button type="button">Delete</button></details>;
  const malformed = { score: { tournamentId: "ev1" } };

  it("TeamPostCard drops the admin actions for a score post, well-formed or malformed; an ordinary post keeps them", () => {
    const { unmount } = render(<TeamPostCard post={scorePost() as never} teamName="Mesa" actions={menu} />);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    unmount();
    const m = render(<TeamPostCard post={scorePost(malformed) as never} teamName="Mesa" actions={menu} />);
    expect(screen.getByText("Sirens 13–11 Kestrel · Club Women · Pool A")).toBeInTheDocument();
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
    m.unmount();
    render(<TeamPostCard post={plain() as never} teamName="Mesa" actions={menu} />);
    expect(screen.getByText("Edit")).toBeInTheDocument();
  });

  it("PostCard shows no Edit or Delete for a score post even when the viewer is its recorded author", () => {
    for (const over of [{ authorId: "u1" }, { authorId: "u1", ...malformed }]) {
      const { unmount } = render(<PostCard post={scorePost(over) as never} />);
      expect(screen.queryByText("Edit")).toBeNull();
      expect(screen.queryByText("Delete")).toBeNull();
      unmount();
    }
  });

  it("PostCard still shows them on the viewer's own ordinary post", () => {
    render(<PostCard post={{ ...plain(), authorId: "u1", likeCount: 0, repostCount: 0 } as never} />);
    expect(screen.getByText("Edit")).toBeInTheDocument();
    expect(screen.getByText("Delete")).toBeInTheDocument();
  });
});

describe("tournament News tab", () => {
  const state = { id: "ev1", uid: "u1", t: { hostId: "h1", hostName: "Mesa", status: "registration" }, host: null } as never;

  it("lists the score row with the host's updates", () => {
    news = [plain(), scorePost({ createdAt: new Date(Date.now() + 1000).toISOString() })];
    render(<TournamentNews s={state} />);
    expect(screen.getByRole("link", { name: /Final score: Sirens 13, Kestrel 11/ })).toBeInTheDocument();
    expect(screen.getByText("Lot B opens at 7.")).toBeInTheDocument();
  });
});
