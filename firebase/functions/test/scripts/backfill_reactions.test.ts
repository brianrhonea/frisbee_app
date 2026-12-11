// The pure parts of scripts/backfill-reactions.ts (the emulator run is test/server/backfill_reactions.server.test.ts).
import { describe, expect, it } from "vitest";

import { assertAllowedProject, devProject } from "../../scripts/backfill-fid-owners";
import { cleanCounts, dateOf, likers, planParent, projectArg } from "../../scripts/backfill-reactions";

const none = new Map<string, string>();

describe("likers", () => {
  it("keeps strings once each and drops the rest", () => {
    expect(likers(["a", "b", "a", 3, "", null, "x/y"])).toEqual(["a", "b"]);
    expect(likers(undefined)).toEqual([]);
    expect(likers("a")).toEqual([]);
  });
  it("stops at the cap", () => {
    expect(likers(Array.from({ length: 20005 }, (_, i) => `u${i}`))).toHaveLength(20000);
  });
});

describe("cleanCounts", () => {
  it("keeps positive whole numbers of known types", () => {
    expect(cleanCounts({ like: 2, love: 0, fire: -1, clap: 1.5, haha: "3", nope: 4, wow: 1 })).toEqual({ like: 2, wow: 1 });
    expect(cleanCounts(null)).toEqual({});
  });
});

describe("planParent", () => {
  it("makes a like for every liker without a reaction", () => {
    const p = planParent({ likedBy: ["a", "b", "c"], existing: none, storedCounts: undefined, storedTotal: undefined });
    expect(p.toCreate).toEqual(["a", "b", "c"]);
    expect(p.counts).toEqual({ like: 3 });
    expect(p.total).toBe(3);
    expect(p.current).toBe(false);
  });
  it("keeps the reactions people already have, whatever their type", () => {
    const p = planParent({ likedBy: ["a", "b", "c"], existing: new Map([["a", "fire"], ["b", "like"]]), storedCounts: undefined, storedTotal: undefined });
    expect(p.toCreate).toEqual(["c"]);
    expect(p.counts).toEqual({ like: 2, fire: 1 });
    expect(p.total).toBe(3);
  });
  it("is current once the documents and totals agree (a rerun changes nothing)", () => {
    const existing = new Map([["a", "fire"], ["b", "like"]]);
    const p = planParent({ likedBy: ["a", "b"], existing, storedCounts: { like: 1, fire: 1 }, storedTotal: 2 });
    expect(p.current).toBe(true);
    expect(planParent({ likedBy: ["a", "b"], existing, storedCounts: { like: 1, fire: 1 }, storedTotal: 3 }).current).toBe(false);
    expect(planParent({ likedBy: ["a", "b"], existing, storedCounts: { like: 2 }, storedTotal: 2 }).current).toBe(false);
  });
  it("ignores documents of a type that doesn't exist, and counts nothing for no likers", () => {
    const p = planParent({ likedBy: [], existing: new Map([["a", "weird"]]), storedCounts: undefined, storedTotal: undefined });
    expect(p.counts).toEqual({});
    expect(p.total).toBe(0);
    expect(p.toCreate).toEqual([]);
  });
});

describe("arguments and projects", () => {
  it("reads --project", () => {
    expect(projectArg(["--apply", "--project", "x"])).toBe("x");
    expect(projectArg(["--project", "--apply"])).toBeUndefined();
    expect(projectArg([])).toBeUndefined();
  });
  it("dates", () => {
    expect(dateOf(new Date("2026-01-02T00:00:00Z"))?.toISOString()).toBe("2026-01-02T00:00:00.000Z");
    expect(dateOf({ toMillis: () => 0 })?.getTime()).toBe(0);
    expect(dateOf("nope")).toBeNull();
    expect(dateOf(undefined)).toBeNull();
  });
  it("only the dev project, or a demo project on an emulator, is allowed", () => {
    expect(() => assertAllowedProject(devProject, undefined)).not.toThrow();
    expect(() => assertAllowedProject("demo-frisbee", "127.0.0.1:8080")).not.toThrow();
    expect(() => assertAllowedProject("demo-frisbee", undefined)).toThrow();
    expect(() => assertAllowedProject("some-prod-project", "127.0.0.1:8080")).toThrow();
    expect(() => assertAllowedProject(undefined, undefined)).toThrow();
  });
});
