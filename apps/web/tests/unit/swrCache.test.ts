import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMemberCaches, maxAgeMs, publicScope, readCache, writeCache } from "@/lib/swrCache";

const key = (scope: string, name: string) => `hylite.swr.v1:${scope}:${name}`;

beforeEach(() => localStorage.clear());

describe("swrCache", () => {
  it("misses when nothing is saved, hits after a write", () => {
    expect(readCache("u1", "home")).toBeNull();
    writeCache("u1", "home", { a: 1 });
    expect(readCache("u1", "home")).toEqual({ a: 1 });
  });

  it("keeps each member's answers apart", () => {
    writeCache("u1", "home", "one");
    writeCache("u2", "home", "two");
    expect(readCache("u1", "home")).toBe("one");
    expect(readCache("u2", "home")).toBe("two");
    expect(readCache("u3", "home")).toBeNull();
  });

  it("discards an entry older than 7 days and removes it", () => {
    writeCache("u1", "home", "x", 1_000);
    expect(readCache("u1", "home", 1_000 + maxAgeMs)).toBe("x");
    expect(readCache("u1", "home", 1_000 + maxAgeMs + 1)).toBeNull();
    expect(localStorage.getItem(key("u1", "home"))).toBeNull();
  });

  it("ignores corrupt JSON, an unknown format version and a wrong shape", () => {
    for (const raw of ["{not json", JSON.stringify({ v: 2, at: Date.now(), data: 1 }), JSON.stringify({ v: 1, data: 1 }), JSON.stringify({ v: 1, at: Date.now() }), "null", "7"]) {
      localStorage.setItem(key("u1", "home"), raw);
      expect(readCache("u1", "home")).toBeNull();
      expect(localStorage.getItem(key("u1", "home"))).toBeNull();
    }
  });

  it("clearMemberCaches removes every member's entries but keeps public ones, and keeps the named member", () => {
    writeCache(publicScope, "events", [1]);
    writeCache("u1", "home", "a");
    writeCache("u2", "home", "b");
    localStorage.setItem("other", "keep");
    clearMemberCaches("u2");
    expect(readCache("u1", "home")).toBeNull();
    expect(readCache("u2", "home")).toBe("b");
    expect(readCache(publicScope, "events")).toEqual([1]);
    clearMemberCaches(null);
    expect(readCache("u2", "home")).toBeNull();
    expect(readCache(publicScope, "events")).toEqual([1]);
    expect(localStorage.getItem("other")).toBe("keep");
  });

  it("never throws when storage is blocked or full", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => writeCache("u1", "home", 1)).not.toThrow();
    spy.mockRestore();
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readCache("u1", "home")).toBeNull();
    get.mockRestore();
  });
});

describe("warmApi", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  beforeEach(() => sessionStorage.clear());

  it("fires one anonymous /health GET, then not again within 5 minutes, then again after", async () => {
    const f = vi.fn(() => Promise.resolve(new Response("ok")));
    vi.stubGlobal("fetch", f);
    const { warmApi } = await import("@/lib/warmApi");
    warmApi(1_000_000);
    warmApi(1_000_000 + 4 * 60_000);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toBe("/health");
    expect(init.credentials).toBe("omit");
    expect(init.headers).toBeUndefined();
    warmApi(1_000_000 + 5 * 60_000 + 1);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("swallows a failing or throwing fetch", async () => {
    const { warmApi } = await import("@/lib/warmApi");
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    expect(() => warmApi(5_000_000)).not.toThrow();
    vi.stubGlobal("fetch", () => {
      throw new Error("sync");
    });
    expect(() => warmApi(9_000_000)).not.toThrow();
    await Promise.resolve();
  });
});
