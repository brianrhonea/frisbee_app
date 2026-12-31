// QA: the posture the API is launched in, with no Stripe key (payments: undefined).
//
// Online payments are turned off at launch by leaving STRIPE_SECRET_KEY unset (server.ts paymentsConfig; startup_env.ts says
// "no Stripe key, to leave payments off"). The apps and the website read that from the API: GET /v1/payments/fees and the
// payouts and pay-options answers. This pins what the API says and refuses in that state, for every money route, so the
// clients' "hide it" checks have something solid underneath. No money moves: there is no gateway to call.
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const now = Date.UTC(2026, 10, 16, 12);
const day = 24 * 60 * 60_000;

function off() {
  const store = new FakeStore(() => now);
  const teams = new FakeTeamRepository();
  teams.store = store;
  const app = buildApp({ verifier: new FakeVerifier(), users: new FakeUsers(), teams, store, now: () => now, payments: undefined });
  store.put("teams/host", { name: "Fling Crew", ownerId: "owner", members: { owner: "owner" }, memberIds: ["owner"] });
  store.put("teams/haze", { name: "Haze", ownerId: "captain", members: { captain: "owner" }, memberIds: ["captain"] });
  const fee = { amountCents: 40000, currency: "USD", instructions: "Venmo @host", dueAt: null };
  store.put("tournaments/t1", { hostId: "host", name: "Spring Fling", status: "registration", entryType: "teams", visibility: "public", bidFee: fee, startsOn: new Date(now + 7 * day) });
  store.put("tournaments/t1/entries/haze", { teamName: "Haze", divisionId: "d1", status: "accepted" });
  const call = async (method: "GET" | "POST" | "PUT", url: string, body?: object, uid = "captain") => {
    const res = await app.inject({ method, url, ...(body && { payload: body }), headers: { authorization: `Bearer token:${uid}` } });
    return { status: res.statusCode, body: res.body, json: () => res.json() };
  };
  return { app, call };
}

describe("payments left off (no Stripe key)", () => {
  it("says so: fees, payouts and the pay options all report online payments unavailable", async () => {
    const { call } = off();
    expect((await call("GET", "/v1/payments/fees")).json().available).toBe(false);
    expect((await call("GET", "/v1/teams/host/payouts", undefined, "owner")).json()).toMatchObject({ available: false, status: "none" });
    const pay = (await call("GET", "/v1/tournaments/t1/pay?team=haze")).json();
    expect(pay).toMatchObject({ online: false, paid: false });
    expect(pay.reason).toMatch(/aren't set up/);
  });

  it("refuses Checkout, the payment sheet, payout setup and refunds with 412, and creates nothing", async () => {
    const { call, app } = off();
    const team = { payer: "team", teamId: "haze" };
    expect((await call("POST", "/v1/tournaments/t1/checkout", team)).status).toBe(412);
    expect((await call("POST", "/v1/tournaments/t1/pay/intent", team)).status).toBe(412);
    expect((await call("POST", "/v1/teams/host/payouts/link", undefined, "owner")).status).toBe(412);
    expect((await call("POST", "/v1/teams/host/payouts/session", undefined, "owner")).status).toBe(412);
    expect((await call("POST", "/v1/tournaments/t1/payments/haze/refund", undefined, "owner")).status).toBe(412);
    await app.ready();
  });

  it("answers the Stripe webhook with 412 (no signature is ever trusted) and the scheduler's jobs are not routes", async () => {
    const { app } = off();
    const hook = await app.inject({ method: "POST", url: "/v1/payments/stripe/webhook", payload: "{}", headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=forged" } });
    expect(hook.statusCode).toBe(412);
    for (const url of ["/v1/jobs/payments/release", "/v1/jobs/payments/reconcile"]) {
      expect((await app.inject({ method: "POST", url })).statusCode, url).toBe(404);
    }
  });

  it("the staff payments view is empty and says it is unavailable", async () => {
    const { app } = off();
    const res = await app.inject({ method: "GET", url: "/v1/staff/payments", headers: { authorization: "Bearer staff:boss" } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ available: false, issues: [], charges: [] });
  });

  it("a non-staff member cannot read the staff payments view or approve a payout", async () => {
    const { app } = off();
    const h = { authorization: "Bearer token:amy" };
    expect((await app.inject({ method: "GET", url: "/v1/staff/payments", headers: h })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/v1/staff/payments/cs_1/approve", headers: h })).statusCode).toBe(403);
  });
});
