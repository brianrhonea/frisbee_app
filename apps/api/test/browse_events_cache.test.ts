// BrowseService.events(): the public answer is kept for eventsCacheMs per
// instance (one key: it never depends on who asks), shared while loading,
// reloaded after expiry and never kept after a failure.
import { describe, expect, it } from "vitest";
import { BrowseService, eventsCacheMs } from "../src/browse/service.js";
import type { BrowseRepository, Data, Doc } from "../src/browse/repository.js";

class Repo {
  calls = 0;
  fail = false;
  events: Array<Doc & { teamId: string }> = [{ id: "e1", teamId: "t1", data: { title: "Game" } }];
  async upcomingEvents() {
    this.calls++;
    if (this.fail) throw new Error("firestore down");
    return this.events;
  }
  async upcomingTournaments(): Promise<Doc[]> {
    return [];
  }
  async listings(ids: string[]) {
    return new Map<string, Data>(ids.map((id) => [id, { name: "Club" }]));
  }
  async teams(ids: string[]) {
    return new Map<string, Data>(ids.map((id) => [id, { kind: "team" }]));
  }
}

function setup() {
  const repo = new Repo();
  const clock = { t: Date.parse("2026-12-04T12:00:00Z") };
  const service = new BrowseService(repo as unknown as BrowseRepository, (p) => p, () => clock.t);
  return { repo, clock, service };
}

describe("BrowseService.events cache", () => {
  it("answers from memory within the TTL and returns the same shape", async () => {
    const { repo, clock, service } = setup();
    const first = await service.events();
    expect(first).toEqual({ events: [{ title: "Game", id: "e1", teamId: "t1", teamName: "Club" }], tournaments: [] });
    repo.events = [];
    clock.t += eventsCacheMs - 1;
    expect(await service.events()).toEqual(first);
    expect(repo.calls).toBe(1);
  });

  it("reloads once the TTL has passed", async () => {
    const { repo, clock, service } = setup();
    await service.events();
    repo.events = [];
    clock.t += eventsCacheMs;
    expect((await service.events()).events).toEqual([]);
    expect(repo.calls).toBe(2);
  });

  it("shares one load between simultaneous callers", async () => {
    const { repo, service } = setup();
    const [a, b] = await Promise.all([service.events(), service.events()]);
    expect(a).toEqual(b);
    expect(repo.calls).toBe(1);
  });

  it("does not keep a failure: the next call tries again", async () => {
    const { repo, service } = setup();
    repo.fail = true;
    await expect(service.events()).rejects.toThrow("firestore down");
    repo.fail = false;
    expect((await service.events()).events).toHaveLength(1);
    expect(repo.calls).toBe(2);
  });
});
