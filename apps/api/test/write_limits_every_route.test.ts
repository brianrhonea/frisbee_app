// QA: every per-route write limit in limits/writes.ts (routeWriteLimits), exercised on its own route.
//
// write_limits.test.ts names about a dozen routes by hand. This walks the whole table, so a limit added or changed
// later is checked without a new test, and one that never fires (a wrong key or a route that moved) fails here.
// The per-minute count only: the number allowed pass, the next one is 429, and a different member is not affected.
// Also the catch-all (anyWriteLimit, 120 a minute) on a route with no limit of its own.
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { anyWriteLimit, routeWriteLimits } from "../src/limits/writes.js";
import type { CalendarRepository } from "../src/calendar/repository.js";
import { FakeCipher, FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

function app() {
  const now = Date.UTC(2026, 10, 14, 12);
  const a = buildApp({
    verifier: new FakeVerifier(),
    users: new FakeUsers(),
    teams: new FakeTeamRepository(),
    store: new FakeStore(() => now),
    media: new FakeMediaStorage(),
    personal: new FakeCipher(), // the /v1/me/personal routes exist only with a cipher
    // The calendar routes register only with a repository; the limit answers before any handler, so a stub does.
    calendar: {} as CalendarRepository,
    now: () => now,
  });
  const send = async (method: string, url: string, uid: string) =>
    (await a.inject({ method: method as "POST", url, payload: method === "DELETE" ? undefined : {}, headers: { authorization: `Bearer token:${uid}` } })).statusCode;
  return { send };
}

const urlOf = (route: string) => route.replace(/:(\w+)/g, (_m, k: string) => (k === "teamId" ? "t1" : "x1"));

describe("per-route write limits, every route in the table", () => {
  for (const [key, limits] of Object.entries(routeWriteLimits)) {
    const [method, route] = key.split(" ") as [string, string];
    const perMinute = limits.find((l) => l.windowMs === 60_000)!.max;
    it(`${key}: ${perMinute} a minute, then 429, per caller`, async () => {
      const { send } = app();
      const url = urlOf(route);
      const codes: number[] = [];
      for (let i = 0; i < perMinute + 1; i++) codes.push(await send(method, url, "amy"));
      expect(codes.slice(0, perMinute), `first ${perMinute}`).not.toContain(429);
      expect(codes[perMinute], "the next one").toBe(429);
      expect(await send(method, url, "ben"), "someone else").not.toBe(429);
    });
  }

  it(`any other write: ${anyWriteLimit.max} a minute across routes, then 429`, async () => {
    const { send } = app();
    const codes: number[] = [];
    // Different routes with no limit of their own: the catch-all counts them together.
    for (let i = 0; i < anyWriteLimit.max + 1; i++) codes.push(await send("PUT", i % 2 ? "/v1/me/read-receipts" : "/v1/me/message-policy", "amy"));
    expect(codes.slice(0, anyWriteLimit.max)).not.toContain(429);
    expect(codes[anyWriteLimit.max]).toBe(429);
    expect(await send("PUT", "/v1/me/read-receipts", "ben")).not.toBe(429);
  });

  it("a read is never counted by the write limit", async () => {
    const { send } = app();
    for (let i = 0; i < anyWriteLimit.max + 5; i++) expect(await send("GET", "/v1/me/home", "amy")).not.toBe(429);
  });
});
