// The pure parts of the reactions core (src/reactions/core.ts).
import { postReactionMax } from "@stall10/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../src/errors.js";
import { countsOf, currentReaction, inLine, retryContention, storedType } from "../src/reactions/core.js";

describe("storedType", () => {
  it("is the type of a known reaction, else null", () => {
    expect(storedType({ type: "fire" })).toBe("fire");
    expect(storedType({ type: "angry" })).toBeNull();
    expect(storedType({})).toBeNull();
    expect(storedType(null)).toBeNull();
  });
});

describe("countsOf", () => {
  it("uses reactionCounts, cleaned", () => {
    expect(countsOf({ reactionCounts: { like: 2, fire: -1, nope: 3 }, likedBy: ["a"] }, true)).toEqual({ like: 2 });
    expect(countsOf({ reactionCounts: {}, likedBy: ["a"] }, true)).toEqual({});
  });
  it("reads likedBy as likes only where it's kept and reactionCounts is missing", () => {
    expect(countsOf({ likedBy: ["a", "b"] }, true)).toEqual({ like: 2 });
    expect(countsOf({ likedBy: ["a", "b"] }, false)).toEqual({});
    expect(countsOf({}, true)).toEqual({});
  });
});

describe("currentReaction", () => {
  it("is the document's type, else a like in likedBy where it's kept", () => {
    expect(currentReaction({ type: "wow" }, { likedBy: ["me"] }, "me", true)).toBe("wow");
    expect(currentReaction(null, { likedBy: ["me"] }, "me", true)).toBe("like");
    expect(currentReaction(null, { likedBy: ["me"] }, "me", false)).toBeNull();
    expect(currentReaction(null, { likedBy: ["x"] }, "me", true)).toBeNull();
  });
});

describe("inLine", () => {
  it("runs the same key one at a time, in order, and different keys together", async () => {
    const log: string[] = [];
    let running = 0;
    let maxRunning = 0;
    const job = (name: string, ms: number) => async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      log.push(`start ${name}`);
      await new Promise((r) => setTimeout(r, ms));
      log.push(`end ${name}`);
      running--;
      return name;
    };
    const same = await Promise.all([inLine("k", job("a", 20)), inLine("k", job("b", 5)), inLine("k", job("c", 1))]);
    expect(same).toEqual(["a", "b", "c"]);
    expect(log).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
    expect(maxRunning).toBe(1);
    maxRunning = 0;
    await Promise.all([inLine("x", job("x", 20)), inLine("y", job("y", 20))]);
    expect(maxRunning).toBe(2);
  });

  it("a failure doesn't block or poison the ones behind it", async () => {
    const first = inLine("e", async () => {
      throw new Error("boom");
    });
    const second = inLine("e", async () => "fine");
    await expect(first).rejects.toThrow("boom");
    await expect(second).resolves.toBe("fine");
    await expect(inLine("e", async () => "again")).resolves.toBe("again");
  });
});

describe("retryContention", () => {
  const aborted = () => Object.assign(new Error("10 ABORTED: Transaction lock timeout."), { code: 10 });
  const noWait = async () => undefined;

  it("retries an aborted transaction until it goes through", async () => {
    let calls = 0;
    const result = await retryContention(
      async () => {
        if (++calls < 3) throw aborted();
        return "ok";
      },
      6,
      noWait,
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
  });

  it("gives up after the attempts, with the original error", async () => {
    let calls = 0;
    await expect(
      retryContention(
        async () => {
          calls++;
          throw aborted();
        },
        4,
        noWait,
      ),
    ).rejects.toThrow(/ABORTED/);
    expect(calls).toBe(4);
  });

  it("never retries anything else (a refusal, or a cap) and waits longer each time", async () => {
    let calls = 0;
    await expect(
      retryContention(async () => {
        calls++;
        throw new ApiError("failed_precondition", "This post can't take more reactions.");
      }, 6, noWait),
    ).rejects.toThrow(/more reactions/);
    expect(calls).toBe(1);
    const waits: number[] = [];
    let n = 0;
    await retryContention(
      async () => {
        if (++n < 4) throw aborted();
      },
      6,
      async (ms) => void waits.push(ms),
    );
    expect(waits).toHaveLength(3);
    expect(waits[1]!).toBeGreaterThanOrEqual(200);
    expect(waits[2]!).toBeGreaterThanOrEqual(300);
  });

  it("the cap is the shared postReactionMax", () => {
    expect(postReactionMax).toBe(20000);
  });
});
