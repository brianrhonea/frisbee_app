// Staff and money routes check that the ID token is still live in Auth (not disabled or signed out).
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { needsFreshToken } from "../src/auth.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.UTC(2026, 10, 20, 12);
const app = () => buildApp({ verifier: new FakeVerifier(), users: new FakeUsers(), teams: new FakeTeamRepository(), store: new FakeStore(() => now), now: () => now });
const call = (a: ReturnType<typeof app>, method: "GET" | "POST", url: string, token: string, body?: object) =>
  a.inject({ method, url, ...(body && { payload: body }), headers: { authorization: `Bearer ${token}` } });

describe("revoked tokens", () => {
  it("a revoked staff token gets 401 on a staff route; a live one is let through", async () => {
    const a = app();
    expect((await call(a, "GET", "/v1/staff/reports", "revokedstaff:boss")).statusCode).toBe(401);
    expect((await call(a, "GET", "/v1/staff/reports", "staff:boss")).statusCode).toBe(200);
  });

  it("a revoked token still works on ordinary routes (no extra Auth call there)", async () => {
    const a = app();
    expect((await call(a, "GET", "/v1/me/moderation", "revokedstaff:boss")).statusCode).toBe(200);
  });

  it("money routes ask for the revocation check; ordinary ones don't", () => {
    for (const url of [
      "/v1/staff/payments",
      "/v1/staff/payments/:session/approve",
      "/v1/payments/release",
      "/v1/payments/reconcile",
      "/v1/teams/:teamId/payouts/link",
      "/v1/teams/:teamId/payouts/session",
      "/v1/tournaments/:id/payments/:payerId",
      "/v1/tournaments/:id/payments/:payerId/refund",
    ]) expect(needsFreshToken(url), url).toBe(true);
    for (const url of ["/v1/teams/:teamId/payouts", "/v1/teams/:teamId/earnings", "/v1/tournaments/:id/checkout", "/v1/me/moderation", undefined]) {
      expect(needsFreshToken(url), String(url)).toBe(false);
    }
  });
});
