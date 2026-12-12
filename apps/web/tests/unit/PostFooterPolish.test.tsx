import type { PublicPost, ReactionResult, ReactionSummary, ReactionType } from "@stall10/shared";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { User } from "firebase/auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Footer polish: the same-size icon on every action at every width, icon-only all together, and a bounded wait on a hung API.

let user: { uid: string; getIdToken: () => Promise<string> } | null = { uid: "me", getIdToken: async () => "t" };
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/lib/firebase", () => ({ appCheckToken: async () => null }));
// The icons describe answers the post state (Repost shows only once it is known); everything else uses the real reader.
let stateOverride: (() => Promise<unknown>) | null = null;
vi.mock("@/lib/postState", async () => {
  const actual = await vi.importActual<typeof import("@/lib/postState")>("@/lib/postState");
  return { ...actual, postState: (...a: Parameters<typeof actual.postState>) => (stateOverride ? stateOverride() : actual.postState(...a)) };
});

import { PostActions } from "@/components/PostActions";
import { PostFooter } from "@/components/reactions/PostFooter";
import { useReaction } from "@/components/reactions/useReaction";
import { ApiError, callApi } from "@/lib/client";

const none: ReactionSummary = { counts: {}, total: 0, top: [] };
const post = { id: "p1", authorId: "a", likeCount: 0, repostCount: 0, commentCount: 0 } as PublicPost;

/** Every card measures this wide (jsdom has no layout). */
function cardWidth(px: number) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: px, height: 100, top: 0, left: 0, right: px, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
}

const actionButtons = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>(".post-footer-row .post-action:not(.repost-sizer)")];

function expectOneIconSize(buttons: HTMLElement[], count = 4) {
  expect(buttons).toHaveLength(count);
  const sizes = buttons.map((b) => {
    const svg = b.querySelector("svg");
    expect(svg, b.getAttribute("aria-label") ?? b.textContent ?? "").not.toBeNull();
    return `${svg!.getAttribute("width")}x${svg!.getAttribute("height")}`;
  });
  expect(new Set(sizes)).toEqual(new Set(["20x20"]));
}

beforeEach(() => {
  user = { uid: "me", getIdToken: async () => "t" };
});
afterEach(() => {
  stateOverride = null;
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderFull() {
  return render(
    <div className="post">
      <PostActions post={post} onComment={() => {}} />
    </div>,
  );
}

describe("post footer icons", () => {
  // The post state is known (Repost shows only once it is): the footer renders its four actions.
  beforeEach(() => {
    stateOverride = () => Promise.resolve({ liked: false, reposted: false, canRepost: true, likeCount: 0, repostCount: 0, myReaction: null, reactions: none });
  });
  const four = () => screen.findByRole("button", { name: "Repost" });

  it.each([375, 1440])("all four actions show the same 20 px icon and their word at %i px", async (w) => {
    cardWidth(w);
    const { container } = renderFull();
    await four();
    const buttons = actionButtons(container);
    expectOneIconSize(buttons);
    expect(buttons.map((b) => b.textContent)).toEqual(["Like", "Comment", "Repost", "Send"]);
    // No icon can be squeezed to a dot: the CSS keeps them from shrinking.
    expect(container.querySelector(".post-footer.icon-only")).toBeNull();
  });

  it("no stacked variant: four words show side by side at a 343 px card (375 px phone) and at 1440 px", async () => {
    for (const w of [343, 1440]) {
      cardWidth(w);
      const { container, unmount } = renderFull();
      await four();
      expect(container.querySelector(".post-footer.stacked")).toBeNull();
      expect(container.querySelector(".post-footer.icon-only")).toBeNull();
      expect(actionButtons(container).map((b) => b.textContent)).toEqual(["Like", "Comment", "Repost", "Send"]);
      unmount();
    }
  });

  it("when the content-sized buttons do not fit the row, all four drop their words together, and come back once there is room", async () => {
    const need = 360;
    let rowWidth = 311;
    cardWidth(343);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => rowWidth);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("post-footer-row") && this.querySelector(".post-action-label") ? need : 0;
    });
    const { container, rerender } = renderFull();
    await four();
    expect(container.querySelector(".post-footer.icon-only")).not.toBeNull();
    expect(container.querySelectorAll(".post-action-label")).toHaveLength(0);
    expectOneIconSize(actionButtons(container));
    // Same card, same row: still icons (no flicker back to words that did not fit).
    rerender(
      <div className="post">
        <PostActions post={post} onComment={() => {}} />
      </div>,
    );
    expect(container.querySelector(".post-footer.icon-only")).not.toBeNull();
    // A wider card: the words return.
    cardWidth(600);
    rowWidth = 560;
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(container.querySelector(".post-footer.icon-only")).toBeNull();
    expect(actionButtons(container).map((b) => b.textContent)).toEqual(["Like", "Comment", "Repost", "Send"]);
  });

  it("icon-only drops every word together and keeps every name and icon", async () => {
    cardWidth(300);
    const { container } = renderFull();
    await four();
    const buttons = actionButtons(container);
    expectOneIconSize(buttons);
    expect(container.querySelector(".post-footer.icon-only")).not.toBeNull();
    expect(container.querySelectorAll(".post-action-label")).toHaveLength(0);
    expect(buttons.map((b) => b.textContent)).toEqual(["", "", "", ""]);
    for (const name of ["Like", "Comment", "Repost", "Send"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
  });

  it("the post page's Comment button has the same full-size icon", () => {
    cardWidth(343);
    const { container } = render(
      <div className="post-page post">
        <PostFooter summary={none} like={{ value: null, ready: true, onChange: () => {} }} onComment={() => {}} />
      </div>,
    );
    const icon = screen.getByRole("button", { name: "Comment" }).querySelector("svg");
    expect(icon).toHaveAttribute("width", "20");
    expect(icon).toHaveAttribute("height", "20");
    expectOneIconSize(actionButtons(container), 2);
  });
});

describe("a hung reaction write", () => {
  function Harness({ send }: { send: (n: ReactionType | null) => Promise<ReactionResult> }) {
    const r = useReaction(send);
    return (
      <div>
        <button onClick={() => r.set(r.mine ? null : "like")}>toggle</button>
        <output aria-label="mine">{r.mine ?? "none"}</output>
        {r.error && <p role="alert">{r.error}</p>}
      </div>
    );
  }

  it("rolls back after 10 s, shows the error and lets the next click go through", async () => {
    vi.useFakeTimers();
    const sent: Array<ReactionType | null> = [];
    let hang = true;
    const send = (n: ReactionType | null) => {
      sent.push(n);
      return hang ? new Promise<ReactionResult>(() => {}) : Promise.resolve({ reaction: n, counts: n ? { like: 1 } : {}, total: n ? 1 : 0, top: n ? ["like"] : [] } as ReactionResult);
    };
    render(<Harness send={send} />);
    fireEvent.click(screen.getByText("toggle"));
    expect(screen.getByLabelText("mine")).toHaveTextContent("like");
    await act(async () => void (await vi.advanceTimersByTimeAsync(9_000)));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("mine")).toHaveTextContent("like");
    await act(async () => void (await vi.advanceTimersByTimeAsync(1_500)));
    expect(screen.getByRole("alert")).toHaveTextContent(/took too long|Couldn't save/);
    expect(screen.getByLabelText("mine")).toHaveTextContent("none");
    // The queue is free: the next click is sent and confirmed.
    hang = false;
    fireEvent.click(screen.getByText("toggle"));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    expect(sent).toEqual(["like", "like"]);
    expect(screen.getByLabelText("mine")).toHaveTextContent("like");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a second change queued behind a hung one is not stuck forever", async () => {
    vi.useFakeTimers();
    const sent: Array<ReactionType | null> = [];
    const send = (n: ReactionType | null) => {
      sent.push(n);
      return sent.length === 1 ? new Promise<ReactionResult>(() => {}) : Promise.resolve({ reaction: n, counts: {}, total: 0, top: [] } as ReactionResult);
    };
    render(<Harness send={send} />);
    fireEvent.click(screen.getByText("toggle"));
    fireEvent.click(screen.getByText("toggle"));
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_500)));
    expect(sent).toEqual(["like", null]);
  });

  it("callApi aborts the request and throws a timeout error, even if fetch ignores the abort", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", (_u: unknown, init: { signal?: AbortSignal }) => {
      signal = init.signal;
      return new Promise(() => {});
    });
    const result = callApi(user as unknown as User, "/v1/posts/p1/reaction", { method: "DELETE", timeoutMs: 10_000 }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(10_000);
    const e = await result;
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 0, code: "timeout" });
    expect(signal?.aborted).toBe(true);
  });

  it("callApi without a timeout is unchanged (no signal, no limit)", async () => {
    let signal: AbortSignal | undefined | null = null;
    vi.stubGlobal("fetch", async (_u: unknown, init: { signal?: AbortSignal }) => {
      signal = init.signal;
      return new Response(JSON.stringify({ ok: 1 }), { status: 200 });
    });
    await expect(callApi(user as unknown as User, "/v1/x")).resolves.toEqual({ ok: 1 });
    expect(signal).toBeUndefined();
  });
});

describe("a hung read", () => {
  it("the state read gives up after 10 s and shows Retry instead of spinning", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_u: unknown, init: { signal?: AbortSignal }) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))));
    vi.stubGlobal("fetch", fetchMock);
    cardWidth(343);
    render(<PostActions post={post} onComment={() => {}} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.getByRole("button", { name: "Like" })).toBeDisabled();
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_500)));
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    // Retry asks again.
    const asked = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
    expect(fetchMock.mock.calls.length).toBeGreaterThan(asked);
  });
});

