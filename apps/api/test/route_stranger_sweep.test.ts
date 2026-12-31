// QA sweep: a complete, signed-in account that is NOT on a team asks every team-scoped route of a real team.
//
// owner makes a team; "stranger" has a verified, adult account with the current Terms but no tie to it. Every
// /v1/teams/:teamId/** and /v1/tournaments|conversations route is asked with that team's id (other params made up) and an empty
// body. The stranger must never be answered with a success or a server error. Routes that are open to any member on purpose
// are named in [openToAnyMember] with the reason. 400 (the body failed its schema before the handler looked at who asked)
// is allowed here and counted, so the report can say how many routes were really refused for lack of permission.
import { writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const registered: Array<{ method: string; url: string; config: Record<string, unknown> | undefined }> = [];

vi.mock("fastify", async (importOriginal) => {
  const mod = await importOriginal<typeof import("fastify")>();
  const wrapped = ((opts?: object) => {
    const app = mod.default(opts);
    app.addHook("onRoute", (r) => {
      for (const m of Array.isArray(r.method) ? r.method : [r.method]) registered.push({ method: m, url: r.url, config: r.config as Record<string, unknown> | undefined });
    });
    return app;
  }) as typeof mod.default;
  return { ...mod, default: wrapped };
});

import { buildApp } from "../src/app.js";
import { FakeCipher, FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier, seedBirthDate } from "./fakes.js";

const now = Date.UTC(2026, 10, 14, 12);

/**
 * Routes that answer a stranger with a success on purpose: asking to join; and deleting a meeting message that does not
 * exist, which is a 204 no-op (an existing message by someone else is refused 403: meetings/service.ts deleteMessage).
 */
const openToAnyMember = new Set<string>(["POST /v1/teams/:teamId/join-requests", "DELETE /v1/teams/:teamId/meetings/:meetingId/messages/:messageId"]);

describe("a stranger on every team-scoped route", () => {
  it("is never answered with a success or a server error", async () => {
    const store = new FakeStore(() => now);
    const cipher = new FakeCipher();
    const app = buildApp({
      verifier: new FakeVerifier(),
      users: new FakeUsers(),
      teams: new FakeTeamRepository(),
      store,
      media: new FakeMediaStorage(),
      personal: cipher,
      now: () => now,
    });
    await seedBirthDate(store, cipher, "owner", "1990-01-01");
    const made = await app.inject({
      method: "POST",
      url: "/v1/teams",
      payload: { name: "Private Team", division: "open", level: "pickup", city: "Austin" },
      headers: { authorization: "Bearer token:owner:Owen" },
    });
    expect(made.statusCode, made.body).toBeLessThan(300);
    const teamId = (made.json().id ?? made.json().teamId ?? made.json().team?.id) as string;
    expect(teamId).toBeTruthy();
    await app.ready();

    const routes = registered.filter((r) => r.method !== "HEAD" && r.method !== "OPTIONS" && /^\/v1\/(teams\/:teamId|tournaments|conversations)/.test(r.url) && r.config?.public !== true);
    expect(routes.length).toBeGreaterThan(120);
    const tally: Record<string, number> = {};
    const bad: string[] = [];
    const inventory: Array<{ route: string; status: number }> = [];
    let n = 0;
    for (const r of routes) {
      const url = r.url.replace(":teamId", teamId).replace(/:(\w+)/g, "x");
      const res = await app.inject({
        method: r.method as "GET",
        url,
        payload: r.method === "GET" || r.method === "DELETE" ? undefined : {},
        // A new stranger for every route: the per-caller limits (any-write, hub write 30 a minute) would answer 429 to the later ones.
        headers: { authorization: `Bearer token:stranger${n++}:Sam` },
      });
      const key = `${r.method} ${r.url}`;
      inventory.push({ route: key, status: res.statusCode });
      tally[res.statusCode] = (tally[res.statusCode] ?? 0) + 1;
      if (openToAnyMember.has(key)) continue;
      if (res.statusCode < 300 || res.statusCode >= 500) bad.push(`${key} -> ${res.statusCode} ${res.body.slice(0, 120)}`);
    }
    if (process.env.ROUTE_STRANGER_OUT) writeFileSync(process.env.ROUTE_STRANGER_OUT, JSON.stringify({ tally, inventory }, null, 1));
    expect(bad).toEqual([]);
  });
});
