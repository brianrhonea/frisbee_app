// QA sweep: every route the API registers, asked with no sign-in at all.
//
// A route that forgets `requireCaller` would answer a stranger; per-route tests only catch that for the routes they
// name. This registers the whole API with stand-in dependencies (a stranger never reaches them), asks each
// non-public route with no token, and requires a refusal: 401 (or 400/404/415 when Fastify's schema or router answers
// before the handler). It also checks that every per-route write limit in limits/writes.ts names a route that exists
// (a mistyped key would silently never limit anything).
//
// Set ROUTE_INVENTORY_OUT=<file> to write the route list (method, path, public, write-limit keys) as JSON.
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
import { ownBucket, routeWriteLimits } from "../src/limits/writes.js";
import { FakeCipher, FakeMediaStorage, FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const stub = {} as never;
const now = Date.UTC(2026, 10, 14, 12);

function build() {
  return buildApp({
    verifier: new FakeVerifier(),
    users: new FakeUsers(),
    teams: new FakeTeamRepository(),
    store: new FakeStore(() => now),
    media: new FakeMediaStorage(),
    personal: new FakeCipher(),
    me: { repo: stub, imageUrl: (p: string) => p, followers: stub },
    exports: stub,
    browse: { repo: stub, limiter: { admit: async () => true }, imageUrl: (p: string) => p },
    publicTournaments: stub,
    publicRankings: stub,
    calendar: stub,
    payments: undefined,
    jobs: stub,
    now: () => now,
  });
}

describe("every route refuses a stranger", () => {
  const app = build();
  const routes = () => registered.filter((r) => r.method !== "HEAD" && r.method !== "OPTIONS");

  it("registers the whole API (guards the sweep itself)", async () => {
    await app.ready();
    expect(routes().length).toBeGreaterThan(250);
    if (process.env.ROUTE_INVENTORY_OUT) {
      const out = routes().map((r) => {
        const key = `${r.method} ${r.url}`;
        return {
          method: r.method,
          url: r.url,
          public: r.config?.public === true,
          accountGate: r.config?.accountGate ?? null,
          writeLimits: routeWriteLimits[key] ?? null,
          ownBucket: ownBucket.has(key),
        };
      });
      writeFileSync(process.env.ROUTE_INVENTORY_OUT, JSON.stringify(out, null, 1));
    }
  });

  it("answers no non-public route to someone with no token", async () => {
    await app.ready();
    const bad: string[] = [];
    let asked = 0;
    for (const r of routes()) {
      if (r.config?.public === true) continue;
      if (r.url === "/health" || r.url === "/ready") continue;
      const url = r.url.replace(/:(\w+)/g, "x").replace(/\*/g, "x");
      const res = await app.inject({ method: r.method as "GET", url, payload: r.method === "GET" || r.method === "DELETE" ? undefined : {} });
      asked++;
      // 401 is the answer; 400/404/415 mean Fastify (schema, router, content type) refused before the handler looked at who asked.
      // Payment-job routes answer by their own scheduler check (401/403/503 when it's off).
      if (![401, 400, 404, 415].includes(res.statusCode)) bad.push(`${r.method} ${r.url} -> ${res.statusCode}`);
    }
    expect(asked).toBeGreaterThan(200);
    expect(bad).toEqual([]);
  });

  it("answers 401 (not just a schema 400) for every non-public GET", async () => {
    await app.ready();
    const notFourOhOne: string[] = [];
    for (const r of routes().filter((x) => x.method === "GET" && x.config?.public !== true && x.url !== "/health" && x.url !== "/ready")) {
      const url = r.url.replace(/:(\w+)/g, "x").replace(/\*/g, "x");
      const res = await app.inject({ method: "GET", url });
      if (res.statusCode !== 401) notFourOhOne.push(`GET ${r.url} -> ${res.statusCode}`);
    }
    expect(notFourOhOne).toEqual([]);
  });

  it("every per-route write limit and own-bucket entry names a route that exists", async () => {
    await app.ready();
    const have = new Set(routes().map((r) => `${r.method} ${r.url}`));
    const missing = [...Object.keys(routeWriteLimits), ...ownBucket].filter((k) => !have.has(k));
    expect(missing).toEqual([]);
  });
});
