import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

// postState batches the asks of one tick into one API call, for player posts (ids) and team posts (refs).

const calls: string[] = [];
let respond: (path: string) => Promise<unknown>;
vi.mock("@/lib/client", () => ({
  callApi: (_u: unknown, path: string) => {
    calls.push(path);
    return respond(path);
  },
}));

import { postState, teamPostState } from "@/lib/postState";

const me = { uid: "me" } as User;
const other = { uid: "other" } as User;
const state = (reaction: string | null) => ({ myReaction: reaction, reactions: { counts: {}, total: 0, top: [] } });

beforeEach(() => {
  calls.length = 0;
  respond = () => Promise.resolve({});
});

describe("teamPostState batching", () => {
  it("asks about the team posts of one tick in one call, by team/post ref", async () => {
    respond = () => Promise.resolve({ "t1/p1": state("fire"), "t1/p2": state(null), "t2/p9": state("like") });
    const [a, b, c] = await Promise.all([teamPostState(me, "t1", "p1"), teamPostState(me, "t1", "p2"), teamPostState(me, "t2", "p9")]);
    expect(calls).toEqual([`/v1/teams/posts/state?refs=${encodeURIComponent("t1/p1")},${encodeURIComponent("t1/p2")},${encodeURIComponent("t2/p9")}`]);
    expect(a?.myReaction).toBe("fire");
    expect(b?.myReaction).toBeNull();
    expect(c?.myReaction).toBe("like");
  });

  it("leaves a post the API left out undefined", async () => {
    respond = () => Promise.resolve({ "t1/p1": state("love") });
    const [a, b] = await Promise.all([teamPostState(me, "t1", "p1"), teamPostState(me, "t1", "hidden")]);
    expect(a?.myReaction).toBe("love");
    expect(b).toBeUndefined();
  });

  it("two cards for one post share one ref and both get the answer", async () => {
    respond = () => Promise.resolve({ "t1/p1": state("clap") });
    const [a, b] = await Promise.all([teamPostState(me, "t1", "p1"), teamPostState(me, "t1", "p1")]);
    expect(calls).toHaveLength(1);
    expect(a?.myReaction).toBe("clap");
    expect(b?.myReaction).toBe("clap");
  });

  it("splits more than 50 refs into calls of 50", async () => {
    respond = (path) => {
      const refs = decodeURIComponent(path.split("refs=")[1]!).split(",");
      return Promise.resolve(Object.fromEntries(refs.map((r) => [r, state(null)])));
    };
    const asks = Array.from({ length: 120 }, (_v, i) => teamPostState(me, "t1", `p${i}`));
    const got = await Promise.all(asks);
    expect(calls).toHaveLength(3);
    const sizes = calls.map((c) => decodeURIComponent(c.split("refs=")[1]!).split(",").length);
    expect(sizes).toEqual([50, 50, 20]);
    expect(got.every((g) => g !== undefined)).toBe(true);
  });

  it("a failed call rejects every ask in it", async () => {
    respond = () => Promise.reject(new Error("down"));
    const results = await Promise.allSettled([teamPostState(me, "t1", "p1"), teamPostState(me, "t1", "p2")]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
  });

  it("asks of another member go in their own call", async () => {
    respond = () => Promise.resolve({});
    await Promise.all([teamPostState(me, "t1", "p1"), teamPostState(other, "t1", "p2")]);
    expect(calls).toHaveLength(2);
  });

  it("asks made in a later tick are a new call", async () => {
    await teamPostState(me, "t1", "p1");
    await teamPostState(me, "t1", "p2");
    expect(calls).toHaveLength(2);
  });
});

describe("postState (player posts) and team refs are separate batches", () => {
  it("one tick with both kinds makes one call to each route", async () => {
    respond = (path) => Promise.resolve(path.startsWith("/v1/posts/state") ? { a: { liked: false } } : { "t1/p1": state("wow") });
    const [p, t] = await Promise.all([postState(me, "a"), teamPostState(me, "t1", "p1")]);
    expect(calls.sort()).toEqual([`/v1/posts/state?ids=a`, `/v1/teams/posts/state?refs=${encodeURIComponent("t1/p1")}`].sort());
    expect(p).toEqual({ liked: false });
    expect(t?.myReaction).toBe("wow");
  });
});
