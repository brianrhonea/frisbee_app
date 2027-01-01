import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Followers and following lists on the website (docs/specifications/contracts/follow-lists.md): who gets
// links, the "Followed by" line, the list dialog and its states. The API is a fake shaped by the contract.

let auth: { user: { uid: string } | null | undefined } = { user: { uid: "me" } };
let online = true;
let pathname = "/players/maya";
let blocked = false;
let live: Record<string, unknown> = {};
const callApi = vi.fn();
const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() };

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/lib/online", () => ({ useOnline: () => online }));
vi.mock("@/lib/live", () => ({
  useChangeSignal: () => 0,
  useLiveDoc: (path: string | null) => ({ data: path && path in live ? live[path] : null, error: null }),
}));
vi.mock("@/lib/firebase", () => ({ firestoreDb: () => null }));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: () => blocked, blockedByMe: () => blocked }), unblockPerson: vi.fn() }));
vi.mock("@/components/Report", () => ({ ReportDialog: () => null, useBlockPerson: () => ({ block: vi.fn() }) }));
vi.mock("@/components/MessageButton", () => ({ MessageButton: () => null }));
vi.mock("@/components/TeamHistory", () => ({ TeamHistory: () => null }));
vi.mock("@/components/RosterSpots", () => ({ RosterSpots: () => null }));
vi.mock("@/components/ProfileEditor", () => ({ ProfileEditor: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => pathname, useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({
  default: ({ href, children, replace, scroll, onClick, ...rest }: { href: string; children: React.ReactNode; replace?: boolean; scroll?: boolean; onClick?: () => void }) => (
    <a
      href={href}
      data-replace={String(!!replace)}
      data-scroll={String(scroll ?? true)}
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

import type { FollowedBy, FollowListPage, FollowPerson } from "@stall10/shared";
import { FollowedByLine, useFollowedBy } from "@/components/follows/FollowedByLine";
import { PlayerView } from "@/components/PlayerPage";
import { ProfileStats } from "@/components/ProfileStats";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import { ApiError } from "@/lib/client";
import { forgetListOpened, noteListOpened } from "@/lib/followList";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

/** The line with its own read, as the profile wires it. */
function Line({ uid, canOpen }: { uid: string; canOpen: boolean }) {
  return <FollowedByLine uid={uid} canOpen={canOpen} found={useFollowedBy(uid)} />;
}

const person = (uid: string, name: string, over: Partial<FollowPerson> = {}): FollowPerson => ({ uid, name, username: uid, photoUrl: null, private: false, relation: "none", ...over });
const sam = person("samortiz", "Sam Ortiz", { relation: "following" });
const riley = person("rileyc", "Riley Chen");
const dev = person("devnair", "Dev Nair", { private: true, relation: "requested" });
const listPage = (over: Partial<FollowListPage> = {}): FollowListPage => ({ mutual: [sam], mutualCount: 8, people: [riley, dev], next: null, ...over });

/** The fake API. */
type Route = (path: string, init?: { method?: string; body?: unknown }) => unknown;
function api(route: Route) {
  callApi.mockImplementation(async (_user, path: string, init) => route(path, init));
}
const calls = () => callApi.mock.calls.map((c) => `${(c[2] as { method?: string } | undefined)?.method ?? "GET"} ${c[1] as string}`);
const fail = (status: number, code?: string, message = "No.") => {
  throw new ApiError(message, status, code);
};
const lists =
  (page: FollowListPage | (() => FollowListPage), extra?: Route): Route =>
  (path, init) => {
    if (path.endsWith("/followed-by")) return { people: [], count: 0 };
    if (!init?.method && /\/(followers|following)/.test(path)) return typeof page === "function" ? page() : page;
    return extra?.(path, init);
  };

const profile = (over: Record<string, unknown> = {}) => ({ id: "maya", name: "Maya Torres", username: "mayatorres", teams: [], ...over });
function view(over: { uid?: string; locked?: boolean; profile?: Record<string, unknown> } = {}) {
  const uid = over.uid ?? "maya";
  // A new element each time, so again() re-reads what the mocks say now.
  const node = () => (
    <ConfirmProvider>
      <PlayerView uid={uid} page={{ profile: profile({ id: uid, ...over.profile }), posts: [] } as never} locked={over.locked ?? false} />
    </ConfirmProvider>
  );
  const out = render(node());
  return { ...out, again: () => out.rerender(node()) };
}
const dialog = () => screen.getByRole("dialog", { name: /Maya Torres, |Your followers/ });
const row = async (name: string) => (await within(dialog()).findByText(name, { selector: "b" })).closest("li")!;
const stats = () => screen.getByRole("list", { name: "Profile stats" });

beforeEach(() => {
  auth = { user: { uid: "me" } };
  online = true;
  blocked = false;
  pathname = "/players/maya";
  live = { "followCounts/user_maya": { followers: 214, following: 167 }, "followCounts/user_me": { followers: 52, following: 61 } };
  callApi.mockReset();
  api(lists(listPage()));
  Object.values(router).forEach((f) => f.mockReset());
  forgetListOpened();
});
afterEach(() => vi.useRealTimers());

describe("who sees what: the profile", () => {
  it("public profile: counts are links named with their number, and keep the page's scroll", () => {
    view();
    const followers = within(stats()).getByRole("link", { name: "Followers, 214" });
    expect(followers).toHaveAttribute("href", "/players/maya/followers");
    expect(followers).toHaveAttribute("data-scroll", "false");
    expect(within(stats()).getByRole("link", { name: "Following, 167" })).toHaveAttribute("href", "/players/maya/following");
  });

  it("private and not approved: plain numbers, a plain Followed by line, the new notice", async () => {
    api((path) => (path.endsWith("/followed-by") ? { people: [sam], count: 1 } : undefined));
    view({ locked: true, profile: { private: true } });
    expect(within(stats()).queryByRole("link")).toBeNull();
    expect(within(stats()).getByText("214")).toBeInTheDocument();
    const line = await screen.findByText(/Followed by/);
    expect(line.closest("a")).toBeNull();
    expect(screen.getByText("Follow Maya to see their posts, teams, stats, followers and following. They'll get a request to accept.")).toBeInTheDocument();
  });

  it("once requested, the private notice says the request was sent", async () => {
    live["profiles/maya/followRequests/me"] = { id: "me" };
    view({ locked: true, profile: { private: true } });
    expect(await screen.findByText("Request sent. You'll see their posts, teams, stats and lists once Maya accepts.")).toBeInTheDocument();
    expect(within(stats()).queryByRole("link")).toBeNull();
  });

  it("private and approved: links, and the line opens Followers", async () => {
    api((path) => (path.endsWith("/followed-by") ? { people: [sam], count: 1 } : undefined));
    view({ profile: { private: true } });
    expect(within(stats()).getByRole("link", { name: "Followers, 214" })).toBeInTheDocument();
    expect((await screen.findByText(/Followed by/)).closest("a")).toHaveAttribute("href", "/players/maya/followers");
  });

  it("your own profile: Followers opens the list, Following stays in settings, no Followed by", () => {
    pathname = "/players/me";
    view({ uid: "me" });
    expect(within(stats()).getByRole("link", { name: "Followers, 52" })).toHaveAttribute("href", "/players/me/followers");
    expect(within(stats()).getByRole("link", { name: "Following, 61" })).toHaveAttribute("href", "/settings/following");
    expect(calls()).toEqual([]);
    expect(screen.queryByText(/Followed by/)).toBeNull();
  });

  it("blocked: no links or line, and a list address says it isn't available, without reading or counting", () => {
    blocked = true;
    pathname = "/players/maya/followers";
    view();
    expect(screen.queryByRole("list", { name: "Profile stats" })).toBeNull();
    expect(within(dialog()).getByText("This list isn't available.")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("navigation")).toBeNull();
    expect(calls()).toEqual([]);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Back to profile" }));
    expect(router.replace).toHaveBeenCalledWith("/players/maya", { scroll: false });
  });

  it("signed out: no links, no line, no list even at a list address, and nothing asked", () => {
    auth = { user: null };
    pathname = "/players/maya/followers";
    render(
      <ConfirmProvider>
        <ProfileStats uid="maya" isMe={false} posts={1} />
        <Line uid="maya" canOpen />
      </ConfirmProvider>,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(callApi).not.toHaveBeenCalled();
  });
});

describe("Followed by", () => {
  const line = async (value: Omit<FollowedBy, "posts">) => {
    api(() => value);
    render(<Line uid="maya" canOpen />);
    const link = await screen.findByRole("link");
    return { link, text: link.textContent!.replace(/^[A-Z]*(?=Followed)/, "") };
  };
  const jo = person("jopark", "Jo Park");
  const alex = person("alexkim", "Alex Kim");

  it("one person", async () => {
    expect((await line({ people: [sam], count: 1 })).text).toBe("Followed by samortiz");
  });
  it("two people", async () => {
    expect((await line({ people: [sam, jo], count: 2 })).text).toBe("Followed by samortiz and jopark");
  });
  it("counts everyone past the two names, with up to three photos", async () => {
    const { link, text } = await line({ people: [sam, jo, alex], count: 8 });
    expect(text).toBe("Followed by samortiz, jopark and 6 others you follow");
    expect(link.querySelectorAll(".followed-by-faces .avatar")).toHaveLength(3);
  });
  it("says 1 other, and uses the name when there is no username", async () => {
    expect((await line({ people: [{ ...sam, username: null }, jo, alex], count: 3 })).text).toBe("Followed by Sam Ortiz, jopark and 1 other you follow");
  });
  it.each([
    ["nobody", async () => ({ people: [], count: 0 })],
    ["a block or an older server (404)", async () => fail(404, "not_found")],
    ["offline", async () => fail(0)],
    ["a refusal", async () => fail(403, "permission_denied")],
    ["an answer of another shape", async () => ({})],
  ])("shows nothing for %s", async (_name, answer) => {
    callApi.mockImplementation(answer);
    const { container } = render(<Line uid="maya" canOpen />);
    await act(async () => undefined);
    expect(callApi).toHaveBeenCalledWith(expect.anything(), "/v1/players/maya/followed-by");
    expect(container).toBeEmptyDOMElement();
  });
});

describe("a locked private profile's Posts", () => {
  const posts = async (answer: Record<string, unknown> | "fails") => {
    api((path) => (path.endsWith("/followed-by") ? (answer === "fails" ? fail(404, "not_found") : answer) : undefined));
    view({ locked: true, profile: { private: true } });
    await act(async () => undefined);
    return within(stats()).queryByText(/^Posts?$/)?.closest("li") ?? null;
  };
  const answer = (n: number | null | undefined, people: FollowPerson[] = [sam]) => ({ people, count: people.length, posts: n });

  it.each([
    [12, "12", "Posts"],
    [1, "1", "Post"],
    [0, "0", "Posts"],
    [50, "50+", "Posts"],
  ])("shows the server's %s as %s, first in the card", async (n, value, label) => {
    const item = await posts(answer(n));
    expect(item).toHaveTextContent(`${value}${label}`);
    expect(within(stats()).getAllByRole("listitem")[0]).toBe(item);
    expect(within(stats()).queryByRole("link")).toBeNull();
  });

  it("shows it with nobody to name in Followed by", async () => {
    expect(await posts(answer(7, []))).toHaveTextContent("7Posts");
    expect(screen.queryByText(/Followed by/)).toBeNull();
  });

  it.each([
    ["an older server without the number", answer(undefined)],
    ["null", answer(null)],
    ["a failed read", "fails" as const],
  ])("leaves it out for %s", async (_name, a) => {
    expect(await posts(a)).toBeNull();
    expect(within(stats()).getAllByRole("listitem")).toHaveLength(2);
  });

  it("is not used on a profile you can open", async () => {
    api((path) => (path.endsWith("/followed-by") ? answer(33) : undefined));
    view({ profile: { private: true } });
    await screen.findByText(/Followed by/);
    expect(within(stats()).queryByText("33")).toBeNull();
  });
});

describe("the list", () => {
  beforeEach(() => {
    pathname = "/players/maya/followers";
  });

  it("has the name and @username, two tabs with counts, both groups and each row's state", async () => {
    view();
    expect(within(dialog()).getByRole("heading", { level: 2, name: "Maya Torres" })).toBeInTheDocument();
    expect(within(dialog()).getByText("@mayatorres")).toBeInTheDocument();
    const tabs = within(dialog()).getByRole("navigation", { name: "Followers and following" });
    expect(within(tabs).getByRole("link", { name: "214 Followers" })).toHaveAttribute("aria-current", "page");
    const following = within(tabs).getByRole("link", { name: "167 Following" });
    expect(following).toHaveAttribute("data-replace", "true");
    expect(following).toHaveAttribute("href", "/players/maya/following");
    expect(within(await row("Sam Ortiz")).getByRole("button", { name: "Following Sam Ortiz" })).toBeInTheDocument();
    expect(within(await row("Riley Chen")).getByRole("button", { name: "Follow Riley Chen" })).toHaveTextContent("Follow");
    const devRow = await row("Dev Nair");
    expect(within(devRow).getByRole("button", { name: "Requested Dev Nair" })).toBeInTheDocument();
    expect(within(devRow).getByText(", private profile")).toBeInTheDocument();
    expect(within(devRow).getByRole("link")).toHaveAttribute("href", "/players/devnair");
    expect(within(dialog()).getByRole("heading", { name: "People you follow 8" })).toBeInTheDocument();
    expect(within(dialog()).getByRole("heading", { name: "Everyone else" })).toBeInTheDocument();
    expect(calls()).toContain("GET /v1/players/maya/followers");
  });

  it("calls the first group You both follow on Following", async () => {
    pathname = "/players/maya/following";
    view();
    expect(await within(dialog()).findByRole("heading", { name: "You both follow 8" })).toBeInTheDocument();
    expect(calls()).toContain("GET /v1/players/maya/following");
  });

  it("switching tabs reads the other list with an empty search", async () => {
    const out = view();
    await row("Sam Ortiz");
    fireEvent.change(within(dialog()).getByRole("searchbox"), { target: { value: "r" } });
    pathname = "/players/maya/following";
    api(lists(listPage({ mutual: [], mutualCount: 0, people: [person("lenab", "Lena Brandt")] })));
    out.again();
    await row("Lena Brandt");
    expect(within(dialog()).getByRole("searchbox")).toHaveValue("");
    expect(within(dialog()).queryByText("Sam Ortiz")).toBeNull();
  });

  it("one group only: no headings; no row button on yourself", async () => {
    api(lists(listPage({ mutual: [], mutualCount: 0, people: [person("me", "Me Myself", { relation: "self" })] })));
    view();
    expect(within(await row("Me Myself")).queryByRole("button")).toBeNull();
    expect(within(dialog()).queryByRole("heading", { level: 3 })).toBeNull();
  });

  it("shows a first group of 300 whole", async () => {
    const many = Array.from({ length: 300 }, (_, i) => person(`m${i}`, `Mutual ${i}`, { relation: "following" }));
    api(lists(listPage({ mutual: many, mutualCount: 300, people: [] })));
    view();
    await row("Mutual 299");
    expect(within(dialog()).getAllByRole("listitem")).toHaveLength(300);
  });

  it("loading, then empty", async () => {
    api(lists(listPage({ mutual: [], mutualCount: 0, people: [] })));
    view();
    expect(within(dialog()).getByRole("status")).toHaveTextContent("Loading…");
    expect(await within(dialog()).findByText("Maya has no followers to show yet.")).toBeInTheDocument();
  });

  it("says when Following is empty", async () => {
    pathname = "/players/maya/following";
    api(lists(listPage({ mutual: [], mutualCount: 0, people: [] })));
    view();
    expect(await within(dialog()).findByText("Maya has no one to show here yet.")).toBeInTheDocument();
  });

  it("an error offers a retry that reads again", async () => {
    let broken = true;
    api(lists(() => (broken ? fail(500, "internal", "Something broke.") : listPage())));
    view();
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Something broke.");
    broken = false;
    fireEvent.click(within(dialog()).getByRole("button", { name: "Try again" }));
    await row("Sam Ortiz");
  });

  it("offline says so, and reads again by itself when back online", async () => {
    online = false;
    let broken = true;
    api(lists(() => (broken ? fail(0) : listPage())));
    const out = view();
    expect(await within(dialog()).findByText("You're offline")).toBeInTheDocument();
    broken = false;
    online = true;
    out.again();
    await row("Sam Ortiz");
  });

  it("going offline with rows showing keeps them and says so inside the dialog", async () => {
    const out = view();
    await row("Sam Ortiz");
    online = false;
    out.again();
    expect(within(dialog()).getByText(/You're offline/)).toBeInTheDocument();
    expect(within(dialog()).getByText("Sam Ortiz")).toBeInTheDocument();
  });

  it("403: the private state, with no names", async () => {
    api(lists(() => fail(403, "permission_denied", "This profile is private.")));
    view();
    expect(await within(dialog()).findByText("Maya's followers and following are only shown to people they approve.")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("listitem")).toBeNull();
  });

  it("another 403 (an unfinished account) is an ordinary error, not the private state", async () => {
    api(lists(() => fail(403, "account_incomplete", "Finish your account first.")));
    view();
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Finish your account first.");
    expect(within(dialog()).queryByText("This profile is private")).toBeNull();
  });

  it("404 (a block, or an older server): not available, with the way back", async () => {
    api(lists(() => fail(404, "not_found", "No such player.")));
    view();
    expect(await within(dialog()).findByText("This list isn't available.")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Back to profile" }));
    expect(router.replace).toHaveBeenCalledWith("/players/maya", { scroll: false });
  });
});

describe("search", () => {
  beforeEach(() => {
    pathname = "/players/maya/followers";
  });
  const type = (value: string) => fireEvent.change(within(dialog()).getByRole("searchbox"), { target: { value } });
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  async function opened(route: Route) {
    vi.useFakeTimers();
    api(route);
    view();
    await wait(0);
  }

  it("is sent 400 ms after typing stops, from 2 characters, trimmed; clearing restores the list without reading it", async () => {
    await opened((path) => (path.includes("q=") ? listPage({ mutual: [], mutualCount: 0, people: [riley] }) : listPage()));
    type("r");
    await wait(1000);
    expect(calls().filter((c) => c.includes("q="))).toEqual([]);
    expect(within(dialog()).getByText("Sam Ortiz")).toBeInTheDocument();
    type(" ri ");
    await wait(399);
    expect(calls().filter((c) => c.includes("q="))).toEqual([]);
    await wait(1);
    expect(calls().filter((c) => c.includes("q="))).toEqual(["GET /v1/players/maya/followers?q=ri"]);
    expect(within(dialog()).queryByText("Sam Ortiz")).toBeNull();
    expect(within(dialog()).getByText("Riley Chen")).toBeInTheDocument();
    expect(within(dialog()).queryByRole("heading", { level: 3 })).toBeNull();
    const before = calls().length;
    type("");
    await wait(0);
    expect(within(dialog()).getByText("Sam Ortiz")).toBeInTheDocument();
    expect(calls()).toHaveLength(before);
    expect(within(dialog()).getByRole("searchbox")).toHaveAttribute("maxlength", "50");
  });

  it("ignores an answer that arrives after a newer search", async () => {
    const answers: Record<string, (p: FollowListPage) => void> = {};
    await opened((path) => {
      const q = new URL(path, "http://x").searchParams.get("q");
      if (!q) return listPage();
      return new Promise<FollowListPage>((done) => (answers[q] = done));
    });
    type("sa");
    await wait(400);
    type("ril");
    await wait(400);
    await act(async () => answers.ril!(listPage({ mutual: [], people: [riley] })));
    await act(async () => answers.sa!(listPage({ mutual: [], people: [person("old", "Old Answer")] })));
    expect(within(dialog()).getByText("Riley Chen")).toBeInTheDocument();
    expect(within(dialog()).queryByText("Old Answer")).toBeNull();
  });

  it.each([
    [50, true],
    [49, false],
  ])("with %i results, says whether only the first 50 are shown", async (count, said) => {
    const found = Array.from({ length: count }, (_, i) => person(`s${i}`, `Sam ${i}`));
    await opened((path) => (path.includes("q=") ? listPage({ mutual: [], mutualCount: 0, people: found }) : listPage()));
    expect(within(dialog()).queryByText(/Showing the first/)).toBeNull();
    type("sam");
    await wait(400);
    expect(within(dialog()).queryByText("Showing the first 50. Type more to narrow it.") !== null).toBe(said);
  });

  it("says when nobody matches", async () => {
    await opened((path) => (path.includes("q=") ? listPage({ mutual: [], mutualCount: 0, people: [] }) : listPage()));
    type("zz");
    await wait(400);
    expect(within(dialog()).getByText("No one matches “zz”.")).toBeInTheDocument();
  });
});

describe("pages", () => {
  beforeEach(() => {
    pathname = "/players/maya/followers";
  });

  it("loads more after `next`, adds nobody twice, and keeps the first page's group", async () => {
    api((path) => {
      if (path.endsWith("followed-by")) return { people: [], count: 0 };
      if (path.includes("after=devnair")) return listPage({ mutual: [], mutualCount: 0, people: [dev, sam, person("lenab", "Lena Brandt")], next: null });
      return listPage({ next: "devnair" });
    });
    view();
    fireEvent.click(await within(dialog()).findByRole("button", { name: "Show more" }));
    await row("Lena Brandt");
    expect(within(dialog()).getAllByText("Dev Nair")).toHaveLength(1);
    expect(within(dialog()).getAllByText("Sam Ortiz")).toHaveLength(1);
    expect(within(dialog()).getByRole("heading", { name: "People you follow 8" })).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it.each([null, "devnair"])("an empty last page is the end, not an error (its cursor: %s)", async (cursor) => {
    api((path) => {
      if (path.includes("after=")) return listPage({ mutual: [], mutualCount: 0, people: [], next: cursor });
      return path.endsWith("followed-by") ? { people: [], count: 0 } : listPage({ next: "devnair" });
    });
    view();
    fireEvent.click(await within(dialog()).findByRole("button", { name: "Show more" }));
    await waitFor(() => expect(within(dialog()).queryByRole("button", { name: "Show more" })).toBeNull());
    expect(within(dialog()).queryByRole("alert")).toBeNull();
    expect(within(dialog()).getByText("Riley Chen")).toBeInTheDocument();
    expect(calls().filter((c) => c.includes("after="))).toHaveLength(1);
  });

  it("a failed Show more says so and can be tried again, keeping what was there", async () => {
    let broken = true;
    api((path) => {
      if (path.includes("after=")) return broken ? fail(500, "internal", "Try later.") : listPage({ mutual: [], people: [person("lenab", "Lena Brandt")], next: null });
      return path.endsWith("followed-by") ? { people: [], count: 0 } : listPage({ next: "devnair" });
    });
    view();
    fireEvent.click(await within(dialog()).findByRole("button", { name: "Show more" }));
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Couldn't load more. Try later.");
    expect(within(dialog()).getByText("Riley Chen")).toBeInTheDocument();
    broken = false;
    fireEvent.click(within(dialog()).getByRole("button", { name: "Show more" }));
    await row("Lena Brandt");
    expect(within(dialog()).queryByRole("alert")).toBeNull();
  });
});

describe("row buttons", () => {
  beforeEach(() => {
    pathname = "/players/maya/followers";
  });
  const button = async (name: string, who: string) => within(await row(who)).getByRole("button", { name: `${name} ${who}` });
  const confirmUnfollow = (label: string) => fireEvent.click(within(screen.getByRole("dialog", { name: "Unfollow Sam Ortiz?" })).getByRole("button", { name: label }));

  it("Follow shows Following at once; a private person becomes Requested", async () => {
    let answer!: (v: unknown) => void;
    api(
      lists(listPage({ people: [riley, person("hugov", "Hugo Vance", { private: true })] }), (_path, init) =>
        (init?.body as { targetId: string }).targetId === "rileyc" ? new Promise((done) => (answer = done)) : { key: "user_hugov", status: "requested" },
      ),
    );
    view();
    fireEvent.click(await button("Follow", "Riley Chen"));
    await button("Following", "Riley Chen");
    await act(async () => answer({ key: "user_rileyc", status: "following" }));
    await button("Following", "Riley Chen");
    expect(callApi).toHaveBeenCalledWith(expect.anything(), "/v1/follows", { method: "PUT", body: { type: "user", targetId: "rileyc" } });
    fireEvent.click(await button("Follow", "Hugo Vance"));
    await button("Requested", "Hugo Vance");
  });

  it("a failed follow puts the button back and says so", async () => {
    api(lists(listPage(), () => fail(429, "resource_exhausted", "Slow down.")));
    view();
    fireEvent.click(await button("Follow", "Riley Chen"));
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Couldn't follow Riley Chen. Slow down.");
    await button("Follow", "Riley Chen");
  });

  it("unfollow asks first: Cancel keeps it, Unfollow sends the delete and rolls back on failure", async () => {
    let broken = false;
    api(lists(listPage(), () => (broken ? fail(500, "internal", "Nope.") : undefined)));
    view();
    fireEvent.click(await button("Following", "Sam Ortiz"));
    confirmUnfollow("Cancel");
    await act(async () => undefined);
    expect(calls().filter((c) => c.startsWith("DELETE"))).toEqual([]);
    broken = true;
    fireEvent.click(await button("Following", "Sam Ortiz"));
    confirmUnfollow("Unfollow");
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Couldn't unfollow Sam Ortiz. Nope.");
    await button("Following", "Sam Ortiz");
    broken = false;
    fireEvent.click(await button("Following", "Sam Ortiz"));
    confirmUnfollow("Unfollow");
    await button("Follow", "Sam Ortiz");
    expect(calls()).toContain("DELETE /v1/follows/user_samortiz");
  });

  it("Requested takes the request back", async () => {
    view();
    fireEvent.click(await button("Requested", "Dev Nair"));
    await button("Follow", "Dev Nair");
    expect(calls()).toContain("DELETE /v1/follows/requests/devnair");
  });
});

describe("your own followers", () => {
  const jo = person("jopark", "Jo Park", { relation: "following" });
  const hugo = person("hugov", "Hugo Vance");
  const mine = () => listPage({ mutual: [sam, jo], mutualCount: 31, people: [riley, hugo] });
  beforeEach(() => {
    pathname = "/players/me/followers";
    api(lists(mine()));
  });
  const open = () => view({ uid: "me", profile: { name: "Me Myself" } });

  it("has its own title, search and groups: Remove on those you follow, a menu on the others", async () => {
    open();
    expect(within(dialog()).getByRole("heading", { level: 2, name: "Your followers" })).toBeInTheDocument();
    expect(within(dialog()).getByRole("searchbox", { name: "Search your followers" })).toBeInTheDocument();
    expect(await within(dialog()).findByRole("heading", { name: "You follow each other 31" })).toBeInTheDocument();
    expect(within(dialog()).getByRole("heading", { name: "You don't follow them yet 2" })).toBeInTheDocument();
    expect(within(await row("Sam Ortiz")).getByRole("button", { name: "Remove Sam Ortiz" })).toBeInTheDocument();
    const rileyRow = await row("Riley Chen");
    expect(within(rileyRow).getByRole("button", { name: "Follow Riley Chen" })).toBeInTheDocument();
    expect(within(rileyRow).getByRole("button", { name: "More options for Riley Chen" })).toBeInTheDocument();
    const following = within(dialog()).getByRole("link", { name: "61 Following" });
    expect(following).toHaveAttribute("href", "/settings/following");
    expect(following).toHaveAttribute("data-replace", "false");
  });

  it("does not count the second group while there is more of it", async () => {
    api(lists(listPage({ mutual: [sam], people: [riley], next: "rileyc" })));
    open();
    expect(await within(dialog()).findByRole("heading", { name: "You don't follow them yet" })).toBeInTheDocument();
  });

  it("removes from the first group after a confirmation, through /v1/me/followers", async () => {
    open();
    const ask = async (label: string) => {
      fireEvent.click(within(await row("Sam Ortiz")).getByRole("button", { name: "Remove Sam Ortiz" }));
      fireEvent.click(within(screen.getByRole("dialog", { name: "Remove Sam Ortiz?" })).getByRole("button", { name: label }));
    };
    await ask("Cancel");
    await act(async () => undefined);
    expect(calls().filter((c) => c.startsWith("DELETE"))).toEqual([]);
    await ask("Remove");
    await waitFor(() => expect(within(dialog()).queryByText("Sam Ortiz")).toBeNull());
    expect(calls()).toContain("DELETE /v1/me/followers/samortiz");
    expect(within(dialog()).getByRole("heading", { name: "You follow each other 30" })).toBeInTheDocument();
    await waitFor(() => expect(within(dialog()).getByRole("searchbox")).toHaveFocus());
  });

  it("removes one of the others from the row menu, and puts them back when it fails", async () => {
    let broken = true;
    api(lists(mine(), () => (broken ? fail(500, "internal", "Nope.") : undefined)));
    open();
    const removeRiley = async () => {
      fireEvent.click(within(await row("Riley Chen")).getByRole("button", { name: "More options for Riley Chen" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Remove follower" }));
      fireEvent.click(within(screen.getByRole("dialog", { name: "Remove Riley Chen?" })).getByRole("button", { name: "Remove" }));
    };
    await removeRiley();
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Couldn't remove Riley Chen. Nope.");
    await row("Riley Chen");
    broken = false;
    await removeRiley();
    await waitFor(() => expect(within(dialog()).queryByText("Riley Chen")).toBeNull());
    expect(calls()).toContain("DELETE /v1/me/followers/rileyc");
  });

  it("following someone back keeps their row and its menu", async () => {
    api(lists(mine(), () => ({ key: "user_rileyc", status: "following" })));
    open();
    fireEvent.click(within(await row("Riley Chen")).getByRole("button", { name: "Follow Riley Chen" }));
    await within(await row("Riley Chen")).findByRole("button", { name: "Following Riley Chen" });
    expect(within(await row("Riley Chen")).getByRole("button", { name: "More options for Riley Chen" })).toBeInTheDocument();
  });

  it("in a search, the server's relation decides between Remove and the menu", async () => {
    api((path) => (path.includes("q=") ? listPage({ mutual: [], mutualCount: 0, people: [jo, hugo] }) : mine()));
    open();
    await row("Sam Ortiz");
    fireEvent.change(within(dialog()).getByRole("searchbox"), { target: { value: "ou" } });
    await waitFor(() => expect(within(dialog()).queryByText("Sam Ortiz")).toBeNull(), { timeout: 2000 });
    expect(within(await row("Jo Park")).getByRole("button", { name: "Remove Jo Park" })).toBeInTheDocument();
    expect(within(await row("Hugo Vance")).getByRole("button", { name: "More options for Hugo Vance" })).toBeInTheDocument();
  });

  it("says when you have none", async () => {
    api(lists(listPage({ mutual: [], mutualCount: 0, people: [] })));
    open();
    expect(await within(dialog()).findByText("People who follow you show here.")).toBeInTheDocument();
  });

  it("your own Following address goes to the settings list", () => {
    pathname = "/players/me/following";
    open();
    expect(router.replace).toHaveBeenCalledWith("/settings/following");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("closing", () => {
  beforeEach(() => {
    pathname = "/players/maya/followers";
  });

  it("goes back when the list was opened from the profile, only once", () => {
    noteListOpened("maya");
    view();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    fireEvent(dialog(), new Event("cancel"));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("goes to the profile after a reload or a shared link (Esc and the phone's back arrow too)", () => {
    view();
    expect(within(dialog()).getByRole("button", { name: "Back" })).toBeInTheDocument();
    fireEvent(dialog(), new Event("cancel"));
    expect(router.replace).toHaveBeenCalledWith("/players/maya", { scroll: false });
    expect(router.back).not.toHaveBeenCalled();
  });
});

describe("list pages are not for search engines", () => {
  it.each(["followers", "following"])("%s is noindex", async (kind) => {
    const page = (kind === "followers" ? await import("@/app/players/[uid]/followers/page") : await import("@/app/players/[uid]/following/page")) as { metadata: { robots: unknown } };
    expect(page.metadata.robots).toEqual({ index: false, follow: false });
  });
});
