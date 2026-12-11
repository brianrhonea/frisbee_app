import { act, render } from "@testing-library/react";
import type { ReactionResult, ReactionType } from "@stall10/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A reaction change reaches the server when the person leaves right after tapping: keepalive on reaction writes only,
// the waiting writes collapse to the last wanted state and go out at once on pagehide / hidden, and a route change keeps the queue.

vi.mock("@/lib/firebase", () => ({ appCheckToken: async () => null }));

import { callApi } from "@/lib/client";
import { useReaction } from "@/components/reactions/useReaction";

const user = { getIdToken: async () => "tok" } as never;
const result = (r: ReactionType | null): ReactionResult => ({ reaction: r, counts: r ? { [r]: 1 } : {}, total: r ? 1 : 0, top: r ? [r] : [] }) as never;

describe("callApi keepalive", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sets keepalive only when asked, with the timeout still applied", async () => {
    await callApi(user, "/v1/posts/p/reaction", { method: "PUT", body: { type: "like" }, keepalive: true, timeoutMs: 1000 });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "PUT", keepalive: true });
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    await callApi(user, "/v1/posts/p", { method: "GET" });
    expect(fetchMock.mock.calls[1][1]).not.toHaveProperty("keepalive");
  });
});

type Hook = ReturnType<typeof useReaction>;
let hook: Hook;
const sent: Array<{ next: ReactionType | null; resolve: () => void }> = [];
const send = (next: ReactionType | null) =>
  new Promise<ReactionResult>((resolve) => {
    sent.push({ next, resolve: () => resolve(result(next)) });
  });
function Probe() {
  hook = useReaction(send);
  return null;
}
const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};
const hide = () => {
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};
const pagehide = () => window.dispatchEvent(new Event("pagehide"));

describe("useReaction on leave", () => {
  beforeEach(() => {
    sent.length = 0;
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  });

  afterEach(async () => {
    // Let every queue finish, so the module-level registry is empty for the next test.
    for (let i = 0; i < 4; i++) {
      await act(async () => sent.forEach((s) => s.resolve()));
      await settle();
    }
  });

  it("normal path: writes go one after another", async () => {
    render(<Probe />);
    act(() => hook.set("like"));
    act(() => hook.set(null));
    await settle();
    expect(sent.map((s) => s.next)).toEqual(["like"]);
    await act(async () => sent[0].resolve());
    await settle();
    expect(sent.map((s) => s.next)).toEqual(["like", null]);
    await act(async () => sent[1].resolve());
  });

  it("pagehide sends the final state at once, collapsed (PUT then DELETE becomes one DELETE)", async () => {
    render(<Probe />);
    act(() => hook.set("like"));
    act(() => hook.set("fire"));
    act(() => hook.set(null));
    await settle();
    expect(sent.map((s) => s.next)).toEqual(["like"]); // the first is in flight, the rest wait
    act(() => pagehide());
    expect(sent.map((s) => s.next)).toEqual(["like", null]);
    await act(async () => {
      sent.forEach((s) => s.resolve());
    });
    await settle();
    expect(sent.map((s) => s.next)).toEqual(["like", null]); // the collapsed ones are not sent again
    expect(hook.mine).toBeNull();
  });

  it("visibilitychange to hidden flushes too, and nothing is sent when nothing waits", async () => {
    render(<Probe />);
    act(() => hook.set("like"));
    await settle();
    act(() => hide());
    expect(sent.map((s) => s.next)).toEqual(["like"]);
    act(() => hook.set("fire"));
    act(() => hook.set("laugh" as ReactionType));
    act(() => hide());
    expect(sent.map((s) => s.next)).toEqual(["like", "laugh"]);
  });

  it("an unmount (route change) during a queued write still sends it, and pagehide still flushes it", async () => {
    const first = render(<Probe />);
    act(() => hook.set("like"));
    act(() => hook.set("fire"));
    await settle();
    first.unmount();
    await act(async () => sent[0].resolve());
    await settle();
    expect(sent.map((s) => s.next)).toEqual(["like", "fire"]);
    await act(async () => sent[1].resolve());

    const again = render(<Probe />);
    act(() => hook.set("like"));
    act(() => hook.set(null));
    await settle();
    again.unmount();
    act(() => pagehide());
    expect(sent.slice(2).map((s) => s.next)).toEqual(["like", null]);
  });
});
