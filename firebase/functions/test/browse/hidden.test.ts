import { describe, expect, it, vi } from "vitest";

import { becameHidden, hiddenAmong, isHiddenTeam, removeListingIfBecameHidden } from "../../src/browse/hidden";

describe("isHiddenTeam", () => {
  it("needs official and hidden together", () => {
    expect(isHiddenTeam({ official: true, hidden: true })).toBe(true);
    expect(isHiddenTeam({ hidden: true })).toBe(false);
    expect(isHiddenTeam({ official: true })).toBe(false);
    expect(isHiddenTeam({ official: true, hidden: "true" })).toBe(false);
    expect(isHiddenTeam({ official: 1, hidden: true })).toBe(false);
    expect(isHiddenTeam({})).toBe(false);
    expect(isHiddenTeam(undefined)).toBe(false);
    expect(isHiddenTeam(null)).toBe(false);
  });
});

describe("becameHidden", () => {
  it("is true only on the update that makes it hidden", () => {
    expect(becameHidden({ official: true }, { official: true, hidden: true })).toBe(true);
    expect(becameHidden(undefined, { official: true, hidden: true })).toBe(true);
    expect(becameHidden({ official: true, hidden: true }, { official: true, hidden: true })).toBe(false);
    expect(becameHidden({ official: true, hidden: true }, { official: true })).toBe(false);
    expect(becameHidden({}, { hidden: true })).toBe(false);
    expect(becameHidden({}, { name: "x" })).toBe(false);
  });
});

describe("removeListingIfBecameHidden", () => {
  /** [now]: the team doc as it is when the trigger re-reads it. */
  const fakeDb = (now: Record<string, unknown> | null = { official: true, hidden: true }) => {
    const del = vi.fn(async () => undefined);
    const doc = vi.fn((path: string) => ({ path, delete: del }));
    const getAll = vi.fn(async (...args: unknown[]) =>
      args
        .filter((a): a is { path: string } => typeof (a as { path?: string }).path === "string")
        .map((r) => ({ id: r.path.split("/")[1]!, exists: now !== null, data: () => now ?? undefined })),
    );
    return { db: { doc, getAll } as never, doc, del, getAll };
  };

  it("deletes teamDirectory/{id} when it becomes hidden", async () => {
    const { db, doc, del } = fakeDb();
    expect(await removeListingIfBecameHidden(db, "t1", { official: true }, { official: true, hidden: true })).toBe(true);
    expect(doc).toHaveBeenCalledWith("teamDirectory/t1");
    expect(del).toHaveBeenCalledTimes(1);
  });

  it("writes nothing otherwise", async () => {
    const { db, del } = fakeDb();
    expect(await removeListingIfBecameHidden(db, "t1", { name: "a" }, { name: "b" })).toBe(false);
    expect(await removeListingIfBecameHidden(db, "t1", { official: true, hidden: true }, { official: true, hidden: true })).toBe(false);
    expect(del).not.toHaveBeenCalled();
  });

  it("a late delivery after an unhide leaves the listing alone", async () => {
    // The event says it became hidden, but the team has been unhidden (and its listing re-published) since.
    const { db, del, getAll } = fakeDb({ official: true });
    expect(await removeListingIfBecameHidden(db, "t1", { official: true }, { official: true, hidden: true })).toBe(false);
    expect(getAll).toHaveBeenCalledTimes(1);
    expect(del).not.toHaveBeenCalled();
    // And one for a team that no longer exists writes nothing either.
    const gone = fakeDb(null);
    expect(await removeListingIfBecameHidden(gone.db, "t1", { official: true }, { official: true, hidden: true })).toBe(false);
    expect(gone.del).not.toHaveBeenCalled();
  });
});

describe("hiddenAmong", () => {
  it("reads the team docs once, masked, and returns the hidden ones", async () => {
    const getAll = vi.fn(async (...args: unknown[]) => {
      const refs = args.filter((a): a is { path: string } => typeof (a as { path?: string }).path === "string");
      return refs.map((r) => ({
        id: r.path.split("/")[1]!,
        exists: r.path !== "teams/gone",
        data: () => (r.path === "teams/h" ? { official: true, hidden: true } : { official: true }),
      }));
    });
    const db = { getAll, doc: (path: string) => ({ path }) } as never;
    expect([...(await hiddenAmong(db, ["h", "o", "gone", "h"]))]).toEqual(["h"]);
    expect(getAll).toHaveBeenCalledTimes(1);
    expect(getAll.mock.calls[0]!.at(-1)).toEqual({ fieldMask: ["official", "hidden"] });
    expect((await hiddenAmong(db, [])).size).toBe(0);
    expect(getAll).toHaveBeenCalledTimes(1);
  });
});
