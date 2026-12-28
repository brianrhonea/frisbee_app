import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Tournament dashboard G3: the host team's own page leaves automatic score posts out (they show in the
// tournament's News and in followers' Home); other posts, and a pinned post, are untouched.

let members = false;
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));
vi.mock("@/lib/live", () => ({
  useLiveQuery: (_path: string | null, _c: unknown, key: string) => ({ data: members ? (key === "feed" ? livePosts : []) : undefined, error: null }),
  useLiveDoc: () => ({ data: undefined, error: null }),
}));
let livePosts: unknown[] = [];
vi.mock("@/components/team/TeamContext", () => ({
  useTeamHub: () => ({
    teamId: "h1",
    name: "Mesa",
    kind: "team",
    privateGroup: false,
    privatePage: false,
    youth: false,
    viewer: members ? { state: "member", uid: "u1", can: () => false } : { state: "outsider", can: () => false },
  }),
}));
vi.mock("@/components/team/TeamSchedule", () => ({ useTeamEvents: () => ({ data: [] }), useYouthOutsiderPublic: () => ({ posts: { data: [] }, events: { data: [] } }), youthVisitorNote: "" }));
vi.mock("@/components/tournaments/useTournamentDays", () => ({ useTournamentDays: () => [] }));
vi.mock("@/components/team/TeamStatTiles", () => ({ TeamStatTiles: () => null, useTeamChatRooms: () => ({}) }));
vi.mock("@/components/team/CommunitySections", () => ({ CommunityChat: () => null, CommunityOrganizers: () => null, NextPickupCard: () => null }));
vi.mock("@/components/team/SectionsHint", () => ({ SectionsHint: () => null }));
vi.mock("@/components/team/TournamentInvites", () => ({ TournamentInvites: () => null }));
vi.mock("@/components/team/TeamPostComposer", () => ({ TeamPostComposer: () => null }));
vi.mock("@/components/team/TeamPostComments", () => ({ TeamPostComments: () => null }));
vi.mock("@/components/team/TeamShare", () => ({ TeamShare: () => null }));
vi.mock("@/components/team/TeamBanner", () => ({ membersInOrder: () => [] }));
vi.mock("@/components/team/InviteDialog", () => ({ InviteButton: () => null }));
vi.mock("@/components/ProfileDashboard", () => ({ roleLabel: () => "" }));
vi.mock("@/components/Report", () => ({ ReportButton: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => vi.fn() }));
vi.mock("@/components/tournaments/TournamentDayCard", () => ({ TournamentDayCard: () => null }));

import { TeamFeed } from "@/components/team/TeamFeed";

const score = { tournamentId: "ev1", divisionId: "d1", gameId: "g1", teamAName: "Sirens", teamBName: "Kestrel", scoreA: 13, scoreB: 11 };
const posts = [
  { id: "p1", title: "Parking", body: "Lot B opens at 7.", public: true, createdAt: "2027-01-01T10:00:00Z" },
  { id: "score_d1_g1", kind: "score", score, title: "Final score", body: "Sirens 13–11 Kestrel", public: true, createdAt: "2027-01-02T10:00:00Z" },
  { id: "bad", kind: "score", title: "Final score", body: "A broken score post", public: true, createdAt: "2027-01-03T10:00:00Z" },
];

describe("the host team's page", () => {
  it("leaves score posts out of what visitors and outsiders read", () => {
    members = false;
    render(<TeamFeed publicPosts={posts as never} publicEvents={[]} />);
    expect(screen.getByText("Lot B opens at 7.")).toBeInTheDocument();
    expect(screen.queryByText(/Sirens/)).toBeNull();
    expect(screen.queryByText("A broken score post")).toBeNull();
  });

  it("and out of a member's live list", () => {
    members = true;
    livePosts = posts;
    render(<TeamFeed publicPosts={[]} publicEvents={[]} />);
    expect(screen.getByText("Lot B opens at 7.")).toBeInTheDocument();
    expect(screen.queryByText(/Sirens/)).toBeNull();
    expect(screen.queryByText("A broken score post")).toBeNull();
  });
});
