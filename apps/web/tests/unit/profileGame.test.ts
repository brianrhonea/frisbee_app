import { describe, expect, it } from "vitest";
import { gameLine } from "@/lib/profileGame";

describe("gameLine", () => {
  it("lists goals, assists and blocks in that order", () => {
    expect(gameLine({ blocks: 2, assists: 1, goals: 4 })).toBe("4 goals, 1 assist, 2 blocks");
  });
  it("uses the singular for one", () => {
    expect(gameLine({ goals: 1, assists: 1, blocks: 1 })).toBe("1 goal, 1 assist, 1 block");
  });
  it("skips zeros and other stats", () => {
    expect(gameLine({ goals: 0, assists: 3, blocks: 0, points: 9, throwaways: 2 })).toBe("3 assists");
    expect(gameLine({ goals: 0, assists: 0, blocks: 0 })).toBe("");
    expect(gameLine({})).toBe("");
  });
  it("ignores negative, NaN and non-numeric values", () => {
    expect(gameLine({ goals: -1, assists: Number.NaN, blocks: 2.9 })).toBe("2 blocks");
    expect(gameLine({ goals: "4" as unknown as number })).toBe("");
  });
  it("shows nothing for a string or a missing line, never [object Object]", () => {
    expect(gameLine("3 goals")).toBe("");
    expect(gameLine(undefined)).toBe("");
    expect(gameLine({ goals: 2 })).not.toContain("[object");
  });
});
