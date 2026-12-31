// FX4: the per-account status limit (POST /v1/posts, 10 a minute) can be switched off for website world e2e
// runs, but only when the Firestore emulator is in use. Anywhere else the switch is ignored.
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { MemoryRateLimiter } from "../src/limits/memory.js";
import { registerWriteLimits, statusLimitDisabled, statusLimitSwitch } from "../src/limits/writes.js";
import { personalRoutes } from "../src/personal/routes.js";
import type { PersonalService } from "../src/personal/service.js";

async function posts(env: Record<string, string | undefined>, route: string, n: number) {
  const app = Fastify();
  app.decorateRequest("caller", null);
  app.addHook("onRequest", async (req) => {
    (req as unknown as { caller: unknown }).caller = { uid: "me" };
  });
  registerWriteLimits(app, new MemoryRateLimiter(), env);
  app.post("/v1/posts", async () => ({ ok: true }));
  app.post("/v1/posts/:id/comments", async () => ({ ok: true }));
  const codes: number[] = [];
  for (let i = 0; i < n; i++) codes.push((await app.inject({ method: "POST", url: route })).statusCode);
  return codes;
}

describe("the status limit switch", () => {
  it("is on by default: the 11th status in a minute is a 429", async () => {
    const codes = await posts({}, "/v1/posts", 11);
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes[10]).toBe(429);
  });

  it("with the switch AND the emulator, statuses are no longer limited per account", async () => {
    const codes = await posts({ [statusLimitSwitch]: "1", FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" }, "/v1/posts", 30);
    expect(codes.every((c) => c === 200)).toBe(true);
  });

  it("the switch alone, without the emulator, is ignored (also with an empty host)", async () => {
    for (const env of [{ [statusLimitSwitch]: "1" }, { [statusLimitSwitch]: "1", FIRESTORE_EMULATOR_HOST: "  " }, { [statusLimitSwitch]: "true", FIRESTORE_EMULATOR_HOST: "h:1" }]) {
      expect(statusLimitDisabled(env)).toBe(false);
      const codes = await posts(env, "/v1/posts", 11);
      expect(codes[10]).toBe(429);
    }
    // The emulator alone does nothing either.
    expect(statusLimitDisabled({ FIRESTORE_EMULATOR_HOST: "h:1" })).toBe(false);
  });

  it("only that limiter: other writes keep their own limits and the any-write count", async () => {
    const env = { [statusLimitSwitch]: "1", FIRESTORE_EMULATOR_HOST: "h:1" };
    const comments = await posts(env, "/v1/posts/p/comments", 31);
    expect(comments[30]).toBe(429); // 30 a minute
    const many = await posts(env, "/v1/posts", 121);
    expect(many[120]).toBe(429); // the any-write 120 a minute still applies
  });
});

// FX4 follow-up (QA 2026-12-16): the world run also exhausted the daily cap on status checks
// (GET /v1/me/personal/status, 200 a day per account). The same switch lifts that daily cap only.
describe("the status limit switch and status checks", () => {
  async function checks(env: Record<string, string | undefined>, n: number, stepMs: number) {
    let now = 0;
    const app = Fastify();
    app.decorateRequest("caller", null);
    app.addHook("onRequest", async (req) => {
      (req as unknown as { caller: unknown }).caller = { uid: "me" };
    });
    const personal = { status: async () => ({ complete: true }) } as unknown as PersonalService;
    personalRoutes(app, personal, undefined, new MemoryRateLimiter(() => now), env);
    const codes: number[] = [];
    for (let i = 0; i < n; i++) {
      codes.push((await app.inject({ method: "GET", url: "/v1/me/personal/status" })).statusCode);
      now += stepMs;
    }
    return codes;
  }
  const spaced = 7_000; // under 10 a minute, so only the daily cap can trip

  it("is on by default: the 201st check in a day is a 429", async () => {
    const codes = await checks({}, 201, spaced);
    expect(codes.slice(0, 200).every((c) => c === 200)).toBe(true);
    expect(codes[200]).toBe(429);
  });

  it("with the switch AND the emulator, the daily cap is lifted", async () => {
    const codes = await checks({ [statusLimitSwitch]: "1", FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" }, 260, spaced);
    expect(codes.every((c) => c === 200)).toBe(true);
  });

  it("the switch without the emulator is ignored", async () => {
    const codes = await checks({ [statusLimitSwitch]: "1" }, 201, spaced);
    expect(codes[200]).toBe(429);
  });

  it("the per-minute cap still applies with the switch on", async () => {
    const codes = await checks({ [statusLimitSwitch]: "1", FIRESTORE_EMULATOR_HOST: "h:1" }, 11, 0);
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes[10]).toBe(429);
  });
});
