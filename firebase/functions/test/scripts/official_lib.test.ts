import { describe, expect, it } from "vitest";

// The pure parts of firebase/scripts/set-official.mjs and set-staff.mjs.
// @ts-expect-error plain ES module without types
import * as lib from "../../../scripts/official_lib.mjs";

const spec = { "--project": "value", "--remove": "bool", "--yes": "bool" };

describe("parseArgs", () => {
  it("reads flags, values and one positional", () => {
    expect(lib.parseArgs(["abc", "--remove", "--project", "prod"], spec)).toEqual({
      flags: { "--remove": true, "--project": "prod" },
      positional: ["abc"],
    });
  });
  it("refuses unknown flags, a missing value, a repeated flag and an extra positional", () => {
    expect(() => lib.parseArgs(["--hiden"], spec)).toThrow(/Unknown flag --hiden/);
    expect(() => lib.parseArgs(["--project"], spec)).toThrow(/needs a value/);
    expect(() => lib.parseArgs(["--project", "--remove"], spec)).toThrow(/needs a value/);
    expect(() => lib.parseArgs(["--remove", "--remove"], spec)).toThrow(/twice/);
    expect(() => lib.parseArgs(["a", "b"], spec)).toThrow(/Unexpected argument b/);
    expect(() => lib.parseArgs(["--constructor"], spec)).toThrow(/Unknown flag/);
  });
});

describe("ids and projects", () => {
  it("accepts document ids and rejects paths and odd characters", () => {
    for (const ok of ["abc", "A_b-9", "x".repeat(128)]) expect(lib.isValidId(ok)).toBe(true);
    for (const bad of ["", "a/b", "a b", "..", "x".repeat(129), "a.b", undefined, 5]) expect(lib.isValidId(bad)).toBe(false);
  });
  it("accepts project aliases and ids only", () => {
    for (const ok of ["dev", "prod", "frisbee-app-brianrhonea-dev"]) expect(lib.isValidProject(ok)).toBe(true);
    for (const bad of ["", "--x", "Prod Env", "a/b", "ab"]) expect(lib.isValidProject(bad)).toBe(false);
  });
});

describe("needsConfirmation", () => {
  it("only prod without --yes", () => {
    expect(lib.needsConfirmation("p", "p", undefined)).toBe(true);
    expect(lib.needsConfirmation("p", "p", true)).toBe(false);
    expect(lib.needsConfirmation("d", "p", undefined)).toBe(false);
  });
});

const team = () => ({
  ownerId: "owner",
  members: { owner: "owner", s1: "player", s2: "coach" },
  memberIds: ["owner", "s1", "s2"],
  memberNames: { owner: "O", s1: "S1", s2: "S2" },
  memberRoles: { s1: ["r1"] },
  memberPerms: { s1: ["manageEvents"], s2: ["manageEvents"] },
  memberGrants: { s1: ["manageEvents"] },
  statKeepers: ["s1"],
  orgMembers: ["s1"],
});

describe("memberRemoval", () => {
  it("clears the person from every per-member field, and names the fields", () => {
    const { update, removed } = lib.memberRemoval(team(), "s1");
    expect(update).toEqual({
      members: { owner: "owner", s2: "coach" },
      memberIds: ["owner", "s2"],
      memberNames: { owner: "O", s2: "S2" },
      memberRoles: {},
      memberPerms: { s2: ["manageEvents"] },
      memberGrants: {},
      statKeepers: [],
      orgMembers: [],
    });
    expect(removed.sort()).toEqual(["memberGrants", "memberIds", "memberNames", "memberPerms", "memberRoles", "members", "orgMembers", "statKeepers"]);
  });
  it("leaves other members alone and writes only the fields the team has", () => {
    const t = { members: { a: "owner", b: "player" }, memberIds: ["a", "b"] };
    const { update, removed } = lib.memberRemoval(t, "b");
    expect(update).toEqual({ members: { a: "owner" }, memberIds: ["a"] });
    expect(removed).toEqual(["members", "memberIds"]);
    expect(lib.memberRemoval(t, "zzz").removed).toEqual([]);
  });
  it("a uid like constructor is an ordinary key", () => {
    const t = { members: { constructor: "player", a: "owner" }, memberIds: ["constructor", "a"] };
    expect(lib.memberRemoval(t, "constructor").update.members).toEqual({ a: "owner" });
  });
});

describe("hostGrant", () => {
  it("adds a PLAYER with the manageEvents grant and perm, never a coach", () => {
    const u = lib.hostGrant({ members: { owner: "owner" }, memberIds: ["owner"] }, "s1", "Sam");
    expect(u.members).toEqual({ owner: "owner", s1: "player" });
    expect(u.memberIds).toEqual(["owner", "s1"]);
    expect(u.memberGrants).toEqual({ s1: ["manageEvents"] });
    expect(u.memberPerms).toEqual({ s1: ["manageEvents"] });
    expect(u.memberNames).toEqual({ s1: "Sam" });
  });
  it("turns an old coach into a player, keeps other grants and people, and is repeatable", () => {
    const t = { members: { owner: "owner", s2: "coach" }, memberIds: ["owner", "s2"], memberGrants: { s2: ["keepStats"], x: ["manageEvents"] }, memberPerms: { s2: ["keepStats"] } };
    const u = lib.hostGrant(t, "s2", "");
    expect(u.members.s2).toBe("player");
    expect(u.memberGrants).toEqual({ s2: ["keepStats", "manageEvents"], x: ["manageEvents"] });
    expect(u.memberPerms.s2).toEqual(["keepStats", "manageEvents"]);
    expect(u.memberIds).toEqual(["owner", "s2"]);
    expect(lib.hostGrant({ ...t, ...u }, "s2", "x").memberGrants.s2).toEqual(["keepStats", "manageEvents"]);
  });
});

describe("profileWithoutTeam", () => {
  it("drops the team from teams and teamStats, or says there's nothing to write", () => {
    const p = { teams: [{ id: "hy1" }, { id: "t1" }], teamStats: { hy1: { a: 1 }, t1: { a: 2 } }, name: "x" };
    expect(lib.profileWithoutTeam(p, "hy1")).toEqual({ teams: [{ id: "t1" }], teamStats: { t1: { a: 2 } } });
    expect(lib.profileWithoutTeam(p, "other")).toBeNull();
    expect(lib.profileWithoutTeam({ name: "x" }, "hy1")).toBeNull();
    expect(lib.profileWithoutTeam(undefined, "hy1")).toBeNull();
  });
});
