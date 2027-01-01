import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Conversation } from "@/components/conversations";
import { ApiError } from "@/lib/client";

// POST /v1/conversations/:id/received: once per newest message, from a visible tab, silently.
const callApi = vi.fn();
vi.mock("@/lib/client", async () => ({ ...(await vi.importActual<object>("@/lib/client")), callApi: (...a: unknown[]) => callApi(...a) }));
vi.mock("@/lib/firebase", () => ({ firebaseAuth: () => ({ currentUser: { uid: "me" } }) }));

import { receiptOwed, receivedDelayMs, useReceived } from "@/lib/received";

let visibility = "visible";
const show = (state: string) =>
  act(() => {
    visibility = state;
    document.dispatchEvent(new Event("visibilitychange"));
  });
const at = (s: number) => `2026-12-01T10:00:0${s}.000Z`;
let n = 0;
const conv = (patch: Partial<Conversation> = {}) => ({ id: `c${++n}`, participants: ["me", "ben"], lastSenderId: "ben", lastMessageAt: at(1), status: "accepted" as const, ...patch });
const wait = () => act(() => vi.advanceTimersByTimeAsync(receivedDelayMs + 10));
const paths = () => callApi.mock.calls.map((c) => c[1]);
const use = (list: ReturnType<typeof conv>[]) => renderHook((l) => useReceived("me", l), { initialProps: list });

beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  callApi.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());

describe("what is owed a receipt", () => {
  it("is someone else's newest message not yet reported", () => {
    expect(receiptOwed(conv(), "me")).toBe(Date.parse(at(1)));
    expect(receiptOwed(conv({ deliveredAt: { me: at(0) } }), "me")).toBe(Date.parse(at(1)));
    expect(receiptOwed(conv({ deliveredAt: { me: at(1) } }), "me")).toBeNull();
    expect(receiptOwed(conv({ lastSenderId: "me" }), "me")).toBeNull();
    expect(receiptOwed(conv({ lastSenderId: undefined }), "me")).toBeNull();
    expect(receiptOwed(conv({ lastMessageAt: null }), "me")).toBeNull();
    expect(receiptOwed(conv({ status: "request", requestedOf: "me" }), "me")).toBeNull();
    expect(receiptOwed(conv({ status: "declined", requestedOf: "me" }), "me")).toBeNull();
    expect(receiptOwed(conv({ status: "request", requestedOf: "ben" }), "me")).not.toBeNull();
  });

  it("is never for a group or a tournament's chat, which show no Delivered", () => {
    expect(receiptOwed(conv({ kind: "group" }), "me")).toBeNull();
    expect(receiptOwed(conv({ kind: "tournament" }), "me")).toBeNull();
    expect(receiptOwed({ ...conv(), id: "g-1" }, "me")).toBeNull();
  });
});

describe("reporting", () => {
  it("makes no call for a group or a tournament's chat", async () => {
    use([conv({ kind: "group" }), conv({ kind: "tournament" })]);
    await wait();
    expect(paths()).toEqual([]);
  });

  it("reports once per newest message, however often the list changes", async () => {
    const c = conv();
    const hook = use([c]);
    hook.rerender([{ ...c }]);
    await wait();
    hook.rerender([{ ...c }]);
    await wait();
    expect(paths()).toEqual([`/v1/conversations/${c.id}/received`]);
    expect(callApi.mock.calls[0][2]).toEqual({ method: "POST" });
    hook.rerender([{ ...c, lastMessageAt: at(2) }]);
    await wait();
    expect(paths()).toHaveLength(2);
  });

  it("makes one call for a burst of messages", async () => {
    const c = conv();
    const hook = use([c]);
    for (const s of [2, 3, 4]) hook.rerender([{ ...c, lastMessageAt: at(s) }]);
    await wait();
    expect(paths()).toHaveLength(1);
  });

  it("waits for the tab to be visible", async () => {
    show("hidden");
    use([conv()]);
    await wait();
    expect(callApi).not.toHaveBeenCalled();
    show("visible");
    await wait();
    expect(paths()).toHaveLength(1);
  });

  it("sends nothing if the tab is hidden before the moment is up", async () => {
    use([conv()]);
    show("hidden");
    await wait();
    expect(callApi).not.toHaveBeenCalled();
    show("visible");
    await wait();
    expect(paths()).toHaveLength(1);
  });

  it("fails silently (an API without the route) and tries again on the next change", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Not found.", 404, "not_found"));
    const c = conv();
    const hook = use([c]);
    await wait();
    hook.rerender([{ ...c }]);
    await wait();
    expect(paths()).toHaveLength(2);
  });
});

describe("unread", () => {
  it("never counts the member's own message, even with no read time of theirs", async () => {
    const { describe: about } = await import("@/components/conversations");
    expect(about({ ...conv({ lastSenderId: "me" }), readAt: {} }, undefined, "me").unread).toBe(false);
  });
});
