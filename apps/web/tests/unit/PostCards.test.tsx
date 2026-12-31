import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Post card redesign, slices 3 and 4 (website; the app mirrors these): the floating player card and the team card.

const auth = { user: null as { uid: string } | null };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/lib/firebase", () => ({ firebaseStorage: () => null }));
vi.mock("firebase/storage", () => ({ getDownloadURL: vi.fn(), ref: vi.fn() }));
vi.mock("@/lib/moderation", () => ({ useBlocks: () => ({ hides: () => false }) }));
vi.mock("@/components/PostActions", () => ({ PostActions: () => <button type="button">Like post</button> }));
vi.mock("@/components/Comments", () => ({ Comments: () => null }));
vi.mock("@/components/Composer", () => ({ Composer: () => null }));
vi.mock("@/components/Report", () => ({ BlockButton: () => null, ReportDialog: () => null }));
vi.mock("@/components/ui/ConfirmDialog", () => ({ useNotify: () => () => undefined, useConfirm: () => vi.fn() }));
vi.mock("@/components/reactions/TeamPostReactions", () => ({ TeamPostReactions: () => <button type="button">Like team post</button> }));
vi.mock("@/components/team/TeamPostComments", () => ({ TeamPostComments: () => null }));

import { PostCard } from "@/components/PostCard";
import { TeamPostCard } from "@/components/team/TeamPostCard";

// jsdom has no layout: the text's cut-off is whatever these say.
let scrollHeight = 0;
let clientHeight = 0;
beforeEach(() => {
  scrollHeight = 0;
  clientHeight = 0;
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => scrollHeight });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => clientHeight });
});
afterEach(() => {
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollHeight;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
});

const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ path: `p/${i}.jpg`, name: `${i}.jpg`, contentType: "image/jpeg", size: 1, url: `https://example.test/${i}.jpg` }));
const player = (over: Record<string, unknown> = {}) =>
  ({ id: "p1", authorId: "a1", authorName: "Ada", body: "Great game today", createdAt: "2026-12-01T10:00:00Z", ...over }) as never;
const team = (over: Record<string, unknown> = {}) =>
  ({ id: "t1", body: "Practice moves to the north field", authorName: "Coach", createdAt: "2026-12-01T10:00:00Z", ...over }) as never;
const readCss = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("player card: the floating card", () => {
  it("wraps the post in the floating card, keeping .post for the shared rules", () => {
    const { container } = render(<PostCard post={player()} />);
    const article = container.querySelector("article")!;
    expect(article).toHaveClass("post", "post-float");
  });

  it("short text shows no '…more'", () => {
    scrollHeight = 72;
    clientHeight = 72;
    render(<PostCard post={player()} />);
    expect(screen.queryByText("…more")).toBeNull();
  });

  it("text that overflows 3 lines ends with '…more' to the post's own page", () => {
    scrollHeight = 120;
    clientHeight = 72;
    render(<PostCard post={player({ body: "long ".repeat(200) })} />);
    const more = screen.getByRole("link", { name: "More of Ada's post" });
    expect(more).toHaveTextContent("…more");
    expect(more).toHaveAttribute("href", "/posts/p1");
  });

  it("the post page shows the whole text: no cut-off and no '…more', even when it is long", () => {
    scrollHeight = 500;
    clientHeight = 72;
    const { container } = render(<PostCard post={player({ body: "long ".repeat(200) })} standalone />);
    expect(screen.queryByText("…more")).toBeNull();
    expect(container.querySelector(".post-float-clamp")).toBeNull();
  });

  it("a text-only post uses the larger body text; a post with photos does not", () => {
    const plain = render(<PostCard post={player()} />);
    expect(plain.container.querySelector(".post-body")).toHaveClass("post-float-text-large");
    plain.unmount();
    const withPhotos = render(<PostCard post={player({ images: photos(1) })} />);
    expect(withPhotos.container.querySelector(".post-body")).not.toHaveClass("post-float-text-large");
  });

  it("the post quoted in a repost is compact with no shadow of its own", () => {
    const { container } = render(
      <PostCard post={player({ repostOf: { id: "o1", authorName: "Bo" }, original: { id: "o1", authorId: "b1", authorName: "Bo", body: "Original", createdAt: "2026-11-30T10:00:00Z" } })} />,
    );
    const quote = container.querySelector(".post-float-quote")!;
    expect(quote).not.toBeNull();
    expect(quote).not.toHaveClass("post-float"); // the shadow lives on .post-float only
    expect(container.querySelectorAll(".post-float")).toHaveLength(1);
    expect(readCss("../../components/PostFloat.css")).toMatch(/\.post-float-quote\s*\{[^}]*box-shadow:\s*none/);
  });

  it("uses tokens for the card's surface, corners and shadow, and leaves .post alone", () => {
    const css = readCss("../../components/PostFloat.css");
    expect(css).toMatch(/background:\s*var\(--card-raised\)/);
    expect(css).toMatch(/border-radius:\s*var\(--radius-card\)/);
    expect(css).toMatch(/box-shadow:\s*var\(--shadow-card\)/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/^\.post\s*\{/m);
  });

  it("focus order is header, text, photos, footer", () => {
    scrollHeight = 120;
    clientHeight = 72;
    const { container } = render(<PostCard post={player({ images: photos(2) })} />);
    const header = container.querySelector("header")!;
    const time = within(header).getAllByRole("link").at(-1)!;
    const more = screen.getByRole("link", { name: "More of Ada's post" });
    const photo = screen.getByRole("button", { name: "Photo 1 of 2 from Ada's post" });
    const footer = screen.getByRole("button", { name: "Like post" });
    const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(time, more)).toBe(true);
    expect(before(more, photo)).toBe(true);
    expect(before(photo, footer)).toBe(true);
  });

  it("has no axe violations", async () => {
    scrollHeight = 120;
    clientHeight = 72;
    render(<PostCard post={player({ images: photos(3) })} />);
    expect(await axeViolations()).toEqual([]);
  });
});

describe("team card", () => {
  // S5: reading order is the headline, then the photo (CSS lays the headline over the photo's foot).
  it("the hero headline comes before its photo in the DOM", () => {
    render(<TeamPostCard post={team({ title: "Practice moves", images: photos(2) })} teamName="Gulls" />);
    const headline = screen.getByRole("heading", { name: "Practice moves" });
    const photo = screen.getByRole("button", { name: "Photo 1 of 2 from Coach's post" });
    expect(headline.compareDocumentPosition(photo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(readCss("../../components/team/team-post.css")).toMatch(/\.team-hero-caption\s*\{[^}]*position:\s*absolute;\s*z-index:\s*1/);
  });

  it("shows the hero only when the post has a photo", () => {
    const none = render(<TeamPostCard post={team({ title: "Practice moves" })} teamName="Gulls" />);
    expect(screen.queryByTestId("team-hero")).toBeNull();
    expect(screen.queryByText("Team update")).toBeNull();
    none.unmount();
    render(<TeamPostCard post={team({ title: "Practice moves", images: photos(1) })} teamName="Gulls" />);
    const hero = screen.getByTestId("team-hero");
    expect(within(hero).getByText("Team update")).toBeInTheDocument();
    expect(within(hero).getByText("Practice moves")).toBeInTheDocument();
    expect(within(hero).getByRole("button", { name: "Photo 1 of 1 from Coach's post" })).toBeInTheDocument();
  });

  it("puts the first photo in the hero and the others in the grid below", () => {
    render(<TeamPostCard post={team({ images: photos(4) })} teamName="Gulls" />);
    const hero = screen.getByTestId("team-hero");
    expect(within(hero).getAllByTestId("post-photo-tile")).toHaveLength(1);
    const grids = screen.getAllByTestId("post-photo-grid");
    expect(grids).toHaveLength(2);
    const rest = grids[1];
    expect(rest).toHaveClass("n3");
    expect(within(rest).getByRole("button", { name: "Photo 2 of 4 from Coach's post" })).toBeInTheDocument();
    expect(within(rest).getByRole("button", { name: "Photo 4 of 4 from Coach's post" })).toBeInTheDocument();
    expect(hero.compareDocumentPosition(rest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a single photo leaves no second grid", () => {
    render(<TeamPostCard post={team({ images: photos(1) })} teamName="Gulls" />);
    expect(screen.getAllByTestId("post-photo-grid")).toHaveLength(1);
  });

  it("'Members only' is a chip with a lock, only where it showed before", () => {
    const shown = render(<TeamPostCard post={team({ public: false })} teamName="Gulls" showAudience />);
    const chip = screen.getByText("Members only");
    expect(chip).toHaveClass("team-post-chip");
    expect(chip.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    // It sits in the name block under author and time, never beside the name, so admin
    // buttons on a narrow header can't squeeze the name or overlap it (seen at 375 px).
    expect(chip.parentElement).toHaveClass("team-post-who");
    shown.unmount();
    for (const [post, audience] of [
      [team({ public: false }), false],
      [team({ public: false }), undefined],
      [team({ public: true }), true],
    ] as const) {
      const r = render(<TeamPostCard post={post} teamName="Gulls" showAudience={audience} />);
      expect(screen.queryByText("Members only")).toBeNull();
      r.unmount();
    }
  });

  it("the headline is capitalised by CSS only: its text, and so its accessible name, is as typed", () => {
    const { container } = render(<TeamPostCard post={team({ title: "Practice moves to the north field", body: "Bring water" })} teamName="Gulls" />);
    const headline = container.querySelector(".team-headline")!;
    expect(headline.textContent).toBe("Practice moves to the north field");
    expect(screen.getByText("Practice moves to the north field")).toBe(headline);
    const css = readCss("../../components/team/team-post.css");
    expect(css).toMatch(/\.team-headline\s*\{[^}]*text-transform:\s*uppercase/);
    expect(css).toMatch(/font-family:\s*var\(--font-score\)/);
  });

  it("the headline is an h3 with the full text in the DOM, in the hero and without a photo", () => {
    const long = "One two three four five six seven eight nine ten eleven twelve";
    const hero = render(<TeamPostCard post={team({ title: long, images: photos(1) })} teamName="Gulls" />);
    expect(screen.getByRole("heading", { level: 3, name: long })).toHaveClass("team-headline");
    hero.unmount();
    render(<TeamPostCard post={team({ title: long })} teamName="Gulls" />);
    expect(screen.getByRole("heading", { level: 3, name: long })).toHaveClass("team-headline", "team-headline-plain");
  });

  it("the team name is a link inside the card only when teamHref is given (Home)", () => {
    const plain = render(<TeamPostCard post={team()} teamName="Gulls" />);
    expect(screen.queryByRole("link", { name: "Gulls" })).toBeNull();
    plain.unmount();
    render(<TeamPostCard post={team()} teamName="Gulls" teamHref="/teams/g1" />);
    expect(screen.getAllByText("Gulls")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Gulls" })).toHaveAttribute("href", "/teams/g1");
    const css = readCss("../../components/team/team-post.css");
    expect(css).toMatch(/\.team-post-name-link\s*\{[^}]*min-height:\s*var\(--target-min\)/);
    expect(css).toMatch(/\.team-post-name-link:focus-visible/);
  });

  it("the badge, name and author line, with the pinned label and footer kept", () => {
    const { container } = render(<TeamPostCard post={team()} teamName="Gulls" teamId="g1" pinned actions={<button type="button">Admin menu</button>} />);
    expect(container.querySelector("article")).toHaveClass("post", "post-team", "post-pinned");
    expect(container.querySelector(".ui-logo")).toHaveTextContent("GU");
    expect(screen.getByText("Gulls")).toBeInTheDocument();
    expect(screen.getByText(/Coach ·/)).toBeInTheDocument();
    expect(screen.getByText(/Pinned/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Admin menu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Like team post" })).toBeInTheDocument();
  });

  it("keeps white text on a dark fade strong enough for a white photo, from tokens", () => {
    const css = readCss("../../components/team/team-post.css");
    expect(css).toMatch(/color:\s*var\(--on-media\)/);
    // The lightest fade behind any text is 0.72 black: white-ish text on 28% grey is above 4.5:1.
    // A fixed-height fade, then a solid 0.8 black scrim behind the text (as the app), and the headline cut at 4 lines.
    expect(css).toMatch(/\.team-hero-fade\s*\{[^}]*height:\s*var\(--space-xxxl\)/);
    expect(css).toMatch(/\.team-hero-text\s*\{[^}]*background:\s*rgb\(var\(--team-hero-scrim\) \/ 0\.8\)/);
    expect(css).toMatch(/-webkit-line-clamp:\s*4/);
    expect(css).toMatch(/background:\s*var\(--card-raised\)/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("focus order is header, text, photos, footer", () => {
    const { container } = render(<TeamPostCard post={team({ images: photos(3) })} teamName="Gulls" teamId="g1" actions={<button type="button">Admin menu</button>} />);
    const admin = screen.getByRole("button", { name: "Admin menu" });
    const hero = screen.getByRole("button", { name: "Photo 1 of 3 from Coach's post" });
    const rest = screen.getByRole("button", { name: "Photo 3 of 3 from Coach's post" });
    const footer = screen.getByRole("button", { name: "Like team post" });
    expect(container.querySelector("header")).toContainElement(admin);
    const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(admin, hero)).toBe(true);
    expect(before(hero, rest)).toBe(true);
    expect(before(rest, footer)).toBe(true);
  });

  it("has no axe violations", async () => {
    render(<TeamPostCard post={team({ title: "Practice moves", images: photos(3), public: false })} teamName="Gulls" teamId="g1" showAudience />);
    expect(await axeViolations()).toEqual([]);
  });
});

async function axeViolations(): Promise<string[]> {
  type Violation = { id: string; nodes: { target: unknown[] }[] };
  type AxeLike = { run: (ctx: Element, opts: object) => Promise<{ violations: Violation[] }> };
  const require = createRequire(import.meta.url);
  const axe = require(require.resolve("axe-core", { paths: [dirname(require.resolve("@axe-core/playwright"))] })) as AxeLike; // axe-core is reached through @axe-core/playwright (no new dependency)
  let results!: { violations: Violation[] };
  await act(async () => {
    results = await axe.run(document.body, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  });
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}
