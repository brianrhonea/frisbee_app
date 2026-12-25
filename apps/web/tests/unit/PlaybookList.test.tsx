import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => {
  throw new Error(`redirect:${to}`);
});
let rows: unknown[] | undefined = [];
let viewerCan = true;
let params = new URLSearchParams();
let liveDoc: { data?: unknown; error: string | null } = { data: undefined, error: null };
vi.mock("next/navigation", () => ({
  redirect: (to: string) => redirect(to),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => params,
}));
vi.mock("@/lib/live", () => ({ useLiveQuery: () => ({ data: rows, error: null }), useLiveDoc: () => liveDoc }));
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "me" } }) }));
vi.mock("@/components/team/TeamContext", () => ({
  useTeamHub: () => ({ teamId: "t1", kind: "team", viewer: { state: "member", can: () => viewerCan } }),
}));
vi.mock("@/components/team/playbook/PlayEditor", () => ({
  PlayEditor: (p: { id: string | null; canSave: boolean; board?: boolean }) => (
    <div data-testid="editor" data-id={p.id ?? ""} data-cansave={String(p.canSave)} data-board={String(!!p.board)} />
  ),
}));

import { Playbook } from "@/components/team/playbook/Playbook";
import { PlayPage } from "@/components/team/playbook/PlayPage";
import TeamWhiteboardsIndex from "@/app/teams/[teamId]/whiteboards/page";
import TeamWhiteboardPage from "@/app/teams/[teamId]/whiteboards/[playId]/page";

beforeEach(() => {
  redirect.mockClear();
  rows = [];
  viewerCan = true;
  params = new URLSearchParams();
  liveDoc = { data: undefined, error: null };
});
afterEach(cleanup);

describe("the playbook list", () => {
  it("is one list: no Plays | Whiteboard switch, even with the old query", () => {
    params = new URLSearchParams("view=whiteboard");
    rows = [{ id: "p1", name: "Vert", category: "offense", elements: [], arrows: [], drawings: [] }];
    render(<Playbook teamId="t1" editor />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByText("Whiteboard")).toBeNull();
    expect(screen.getByText("Vert")).toBeInTheDocument();
  });

  it("lists old whiteboards as plays, with no whiteboard label", () => {
    rows = [
      { id: "w1", kind: "whiteboard", category: "offense", elements: [], arrows: [], drawings: [] },
      { id: "p1", name: "Vert", category: "offense", elements: [], arrows: [], drawings: [] },
    ];
    const { container } = render(<Playbook teamId="t1" editor />);
    expect(screen.getByText("Untitled play")).toBeInTheDocument();
    expect(screen.getByText("Vert")).toBeInTheDocument();
    expect(container.textContent?.toLowerCase()).not.toContain("whiteboard");
    expect(screen.getByRole("link", { name: /Untitled play/ })).toHaveAttribute("href", "/teams/t1/plays/w1");
  });

  it("gives admins New play and Blank field", () => {
    render(<Playbook teamId="t1" editor />);
    expect(screen.getByRole("link", { name: "New play" })).toHaveAttribute("href", "/teams/t1/plays/new");
    expect(screen.getByRole("link", { name: "Blank field" })).toHaveAttribute("href", "/teams/t1/plays/new?board=1");
  });

  it("gives other members Blank field but not New play", () => {
    render(<Playbook teamId="t1" editor={false} />);
    expect(screen.queryByRole("link", { name: "New play" })).toBeNull();
    expect(screen.getByRole("link", { name: "Blank field" })).toBeInTheDocument();
    expect(screen.getByText("No plays yet.")).toBeInTheDocument();
  });
});

describe("the play page", () => {
  it("opens the blank field with the pen for an admin", () => {
    params = new URLSearchParams("board=1");
    render(<PlayPage playId="new" />);
    expect(screen.getByTestId("editor")).toHaveAttribute("data-board", "true");
    expect(screen.getByTestId("editor")).toHaveAttribute("data-cansave", "true");
  });

  it("opens a blank field for a member who cannot save, with saving off", () => {
    viewerCan = false;
    render(<PlayPage playId="new" />);
    expect(screen.getByTestId("editor")).toHaveAttribute("data-cansave", "false");
    expect(screen.getByTestId("editor")).toHaveAttribute("data-board", "true");
  });

  it("opens a saved play (an old whiteboard too) in the editor, not a redirect", () => {
    liveDoc = { data: { id: "w1", kind: "whiteboard", name: "Chalk" }, error: null };
    render(<PlayPage playId="w1" />);
    expect(screen.getByTestId("editor")).toHaveAttribute("data-id", "w1");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("shows loading and a deleted play", () => {
    const { unmount } = render(<PlayPage playId="w1" />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    unmount();
    liveDoc = { data: null, error: null };
    render(<PlayPage playId="w1" />);
    expect(screen.getByText(/was deleted/)).toBeInTheDocument();
  });

  it("shows an error", () => {
    liveDoc = { data: undefined, error: "Nope" };
    render(<PlayPage playId="w1" />);
    expect(screen.getByText("Nope")).toBeInTheDocument();
  });
});

describe("old whiteboard links", () => {
  it("/whiteboards goes to the playbook", async () => {
    await expect(TeamWhiteboardsIndex({ params: Promise.resolve({ teamId: "t1" }) })).rejects.toThrow("redirect:/teams/t1/playbook");
  });
  it("/whiteboards/new goes to the blank field", async () => {
    await expect(TeamWhiteboardPage({ params: Promise.resolve({ teamId: "t1", playId: "new" }) })).rejects.toThrow("redirect:/teams/t1/plays/new?board=1");
  });
  it("/whiteboards/:id goes to the play", async () => {
    await expect(TeamWhiteboardPage({ params: Promise.resolve({ teamId: "t1", playId: "abc" }) })).rejects.toThrow("redirect:/teams/t1/plays/abc");
  });
});
