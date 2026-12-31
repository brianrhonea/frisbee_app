import { readFileSync } from "node:fs";
import { StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// HF1 web design fixes (docs/reviews/2026-12-15-hf1-ui-review.md): S3 tokens, S7 offline wording, S8 targets, S9 outline token, FX4 R1.

const callApi = vi.fn();
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "ada" } }) }));
let online = true;
vi.mock("@/lib/online", async () => {
  const actual = await vi.importActual<typeof import("@/lib/online")>("@/lib/online");
  return { ...actual, useOnline: () => online };
});

import { FeedPager } from "@/components/home/useInfiniteFeed";
import { ReactionSummary } from "@/components/reactions/ReactionSummary";
import { TeamHistory } from "@/components/TeamHistory";
import { offlineRetryText } from "@/lib/online";

const css = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const reactions = css("../../components/reactions/reactions.css");
const float = css("../../components/PostFloat.css");
const teamPost = css("../../components/team/team-post.css");
const site = css("../../app/site.css");

beforeEach(() => {
  online = true;
  callApi.mockReset();
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
afterEach(() => vi.useRealTimers());

describe("S7 offline wording", () => {
  it("is the app's exact string", () => {
    expect(offlineRetryText).toBe("You're offline. Check your connection and try again.");
  });

  it("Home's feed pager says it offline, and the usual text online", () => {
    const r = render(<FeedPager hasMore busy={false} error count={5} loadMore={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load more posts.");
    r.unmount();
    online = false;
    render(<FeedPager hasMore busy={false} error count={5} loadMore={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent(offlineRetryText);
  });

  it("the reactors dialog says it offline", async () => {
    online = false;
    callApi.mockRejectedValue(new Error("Failed to fetch"));
    render(<ReactionSummary summary={{ counts: { like: 2 }, total: 2, top: ["like"] }} listPath="/v1/posts/p1" />);
    fireEvent.click(screen.getByRole("button", { name: /See who reacted/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(offlineRetryText);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("the reactors dialog's own error shows while online", async () => {
    callApi.mockRejectedValue(new Error("boom"));
    render(<ReactionSummary summary={{ counts: { like: 2 }, total: 2, top: ["like"] }} listPath="/v1/posts/p1" />);
    fireEvent.click(screen.getByRole("button", { name: /See who reacted/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load who reacted. Try again.");
  });
});

describe("FX4 R1: Team history under Strict Mode", () => {
  it("the discarded first mount sends nothing: one request, not two", async () => {
    callApi.mockResolvedValue({ teams: [] });
    render(
      <StrictMode>
        <TeamHistory uid="ada" isMe />
      </StrictMode>,
    );
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(callApi).toHaveBeenCalledTimes(1);
  });

  it("leaving before the tick sends nothing", async () => {
    vi.useFakeTimers();
    callApi.mockResolvedValue({ teams: [] });
    const r = render(<TeamHistory uid="ada" isMe />);
    r.unmount();
    await vi.advanceTimersByTimeAsync(50);
    expect(callApi).not.toHaveBeenCalled();
  });

  it("Retry still asks again", async () => {
    callApi.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce({ teams: [] });
    render(<TeamHistory uid="ada" isMe />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(2));
  });
});

describe("S8 targets are 48 px (--target-min)", () => {
  it("defines the token at 48", () => {
    expect(site).toMatch(/--target-min:\s*48px/);
  });

  it("no 44 px target is left in the reaction, post-float or team-post styles", () => {
    for (const [name, text] of [["reactions.css", reactions], ["PostFloat.css", float], ["team-post.css", teamPost]] as const) {
      expect(text.replace(/\/\*[\s\S]*?\*\//g, ""), name).not.toMatch(/\b44px\b/);
    }
  });

  it("every footer, picker, count and menu target takes --target-min", () => {
    expect(reactions).toMatch(/\.post-footer \.post-action\s*\{[^}]*min-height:\s*var\(--target-min\)/);
    expect(reactions).toMatch(/\.reaction-choice\s*\{[^}]*min-width:\s*var\(--target-min\);\s*min-height:\s*var\(--target-min\)/);
    expect(reactions).toMatch(/\.post-count-link\s*\{[^}]*min-height:\s*var\(--target-min\)/);
    expect(reactions).toMatch(/\.reaction-summary-button\s*\{[^}]*min-height:\s*var\(--target-min\)/);
    expect(reactions).toMatch(/\.post-footer \.post-join\s*\{[^}]*min-height:\s*var\(--target-min\)/);
    expect(reactions).toMatch(/\.reactors-person\s*\{[^}]*min-height:\s*var\(--target-min\)/);
    expect(float).toMatch(/\.post-menu summary\s*\{[^}]*min-height:\s*var\(--target-min\)/);
    expect(float).toMatch(/\.post-float-more\s*\{[^}]*min-height:\s*var\(--target-min\)/);
    expect(teamPost).toMatch(/\.post-menu summary\s*\{[^}]*min-height:\s*var\(--target-min\)/);
  });

  it("the picker still fits a 320 px window with six 48 px choices", () => {
    // 6 x 48 + 2 x 4 padding = 296, inside 320 - 16 (the menu's max-width).
    expect(reactions).toMatch(/\.reaction-menu\s*\{[^}]*gap:\s*0;[^}]*padding:\s*var\(--space-xs\)/);
  });

  it("the signed-out sign-up link is a full-height target", () => {
    expect(reactions).toMatch(/\.post-footer \.post-join\s*\{[^}]*display:\s*inline-flex;[^}]*min-height:\s*var\(--target-min\)/);
  });
});

describe("S8 small buttons in the reaction surfaces use the normal size", () => {
  it("PostActions' repost note and the reactors dialog no longer use btn-small", () => {
    expect(css("../../components/PostActions.tsx")).not.toMatch(/btn-small/);
    expect(css("../../components/reactions/ReactorsDialog.tsx")).not.toMatch(/size="small"/);
  });
});

describe("S9 outline token", () => {
  it("--line-strong exists in light and both dark blocks, and --line is unchanged", () => {
    expect((site.match(/--line-strong:/g) ?? []).length).toBe(3);
    expect(site).toMatch(/--line:\s*#D4D4D8/);
    expect(site).toMatch(/--line:\s*#3F3F46/);
  });

  it("the picker and the comment pill borders use it", () => {
    expect(reactions).toMatch(/\.reaction-menu\s*\{[^}]*border:\s*1px solid var\(--line-strong\)/);
    expect(reactions).toMatch(/\.reaction-pill\s*\{[^}]*border:\s*1px solid var\(--line-strong\)/);
  });
});

describe("S3 tokens only", () => {
  it("no raw rem font size and no raw px padding/gap in the HF1 styles (outside comments)", () => {
    for (const [name, text] of [["reactions.css", reactions], ["PostFloat.css", float], ["team-post.css", teamPost]] as const) {
      const body = text.replace(/\/\*[\s\S]*?\*\//g, "");
      expect(body, `${name} font-size`).not.toMatch(/font-size:\s*[\d.]+(rem|px)/);
      expect(body, `${name} padding`).not.toMatch(/padding(-\w+)?:[^;}]*\b\d+px/);
      expect(body, `${name} gap`).not.toMatch(/\bgap:\s*\d+px/);
    }
  });

  it("the card padding is the card token, not 14px", () => {
    expect(float).toMatch(/padding:\s*var\(--space-card\)/);
    expect(teamPost).toMatch(/padding:\s*var\(--space-card\)/);
  });

  it("the emoji size is a token", () => {
    expect(site).toMatch(/--emoji-size:\s*24px/);
    expect(reactions).toMatch(/\.reaction-choice\s*\{[^}]*font-size:\s*var\(--emoji-size\)/);
  });
});

describe("N3 comments are not stale", () => {
  it("no 'equal-width' left in the footer", () => {
    expect(css("../../components/reactions/PostFooter.tsx")).not.toMatch(/Equal-width/);
    expect(reactions).not.toMatch(/equal-width/);
  });
});

describe("M2 no read of likedBy", () => {
  it("no web source reads likedBy", () => {
    for (const f of ["../../components/Comments.tsx", "../../components/reactions/CommentReactions.tsx"]) {
      expect(css(f)).not.toMatch(/likedBy/);
    }
  });
});
