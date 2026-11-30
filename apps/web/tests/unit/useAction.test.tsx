import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const callApi = vi.fn();
const user = { uid: "me" };
vi.mock("@/lib/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/client")>("@/lib/client");
  return { ...actual, callApi: (...a: unknown[]) => callApi(...a) };
});
vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user }) }));

import { ApiError } from "@/lib/client";
import { useAction } from "@/components/tournaments/useTournament";

beforeEach(() => callApi.mockReset());

describe("useAction: one call at a time", () => {
  it("ignores a re-entrant run while one is in flight (two clicks in one frame make one request)", async () => {
    let finish!: (v: unknown) => void;
    callApi.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const { result } = renderHook(() => useAction());
    let first!: Promise<unknown>;
    let second: unknown;
    await act(async () => {
      first = result.current.run("/v1/x", "POST", { a: 1 });
      second = await result.current.run("/v1/x", "POST", { a: 1 });
    });
    expect(second).toEqual({ ok: false });
    expect(callApi).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ id: "1" });
      await first;
    });
    expect(result.current.busy).toBe(false);
    callApi.mockResolvedValueOnce({});
    await act(async () => void (await result.current.run("/v1/x", "POST")));
    expect(callApi).toHaveBeenCalledTimes(2);
  });

  it("stays busy after a success that navigates (keepBusy), and ignores more calls until released", async () => {
    callApi.mockResolvedValue({ id: "1" });
    const { result } = renderHook(() => useAction());
    await act(async () => void (await result.current.run("/v1/x", "POST", {}, { keepBusy: true })));
    expect(result.current.busy).toBe(true);
    await act(async () => void (await result.current.run("/v1/x", "POST", {})));
    expect(callApi).toHaveBeenCalledTimes(1);
    act(() => result.current.release());
    expect(result.current.busy).toBe(false);
  });

  it("clears busy after a failure even with keepBusy, so the person can try again", async () => {
    callApi.mockRejectedValueOnce(new ApiError("Nope.", 400));
    const { result } = renderHook(() => useAction());
    await act(async () => void (await result.current.run("/v1/x", "POST", {}, { keepBusy: true })));
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBe("Nope.");
  });

  it("treats a replayed client id (409 already_exists) as done when replayAs is given", async () => {
    callApi.mockRejectedValueOnce(new ApiError("exists", 409, "already_exists"));
    const { result } = renderHook(() => useAction());
    let r: unknown;
    await act(async () => void (r = await result.current.run("/v1/x", "POST", {}, { replayAs: { id: "abc" } })));
    expect(r).toEqual({ ok: true, value: { id: "abc" } });
    expect(result.current.error).toBeNull();
  });
});
