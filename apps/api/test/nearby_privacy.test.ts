// Contract section 3: a device's position, sent to POST /v1/places/nearest, reaches no log line (success,
// validation error, bad JSON or crash) and no answer. Logs are captured at the most talkative level.
import { Writable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { cloudLoggingOptions } from "../src/logging.js";
import { places } from "../src/places/places.js";
import { FakeStore, FakeTeamRepository, FakeUsers, FakeVerifier } from "./fakes.js";

const lat = 39.7392;
const lng = -104.9849;
/** Any trace of either number. */
const position = /39\.73|104\.98|3973|10498/;

function setup() {
  let logged = "";
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logged += String(chunk);
      done();
    },
  });
  const console_: unknown[] = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, level).mockImplementation((...a) => void console_.push(a));
  const store = new FakeStore();
  const app = buildApp({ verifier: new FakeVerifier(), users: new FakeUsers(), teams: new FakeTeamRepository(), store, logger: { ...cloudLoggingOptions("trace"), stream } });
  const send = (payload: string, headers: Record<string, string> = {}) =>
    app.inject({ method: "POST", url: "/v1/places/nearest", payload, headers: { authorization: "Bearer token:me", "content-type": "application/json", ...headers } });
  const everything = () => logged + JSON.stringify(console_);
  return { send, everything, store };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a position stays out of the logs and the answers", () => {
  it("on success", async () => {
    const s = setup();
    const res = await s.send(JSON.stringify({ lat, lng }));
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toMatch(position);
    // The request is logged (so the capture works), without the position.
    expect(s.everything()).toContain("/v1/places/nearest");
    expect(s.everything()).not.toMatch(position);
  });

  it.each([
    ["out of range", JSON.stringify({ lat: 3973.92, lng })],
    ["as text", JSON.stringify({ lat: String(lat), lng: String(lng) })],
    ["an extra field", JSON.stringify({ lat, lng, [`${lat},${lng}`]: 1 })],
    ["cut off", `{"lat":${lat},"lng":${lng}`],
    ["not JSON", `lat=${lat}&lng=${lng}`],
    ["too big", JSON.stringify({ lat, lng, pad: "x".repeat(70_000) })],
  ])("on a body that is %s", async (_what, payload) => {
    const s = setup();
    const res = await s.send(payload);
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toMatch(position);
    expect(s.everything()).not.toMatch(position);
  });

  it("with a content type it doesn't take", async () => {
    const s = setup();
    const res = await s.send(`${lat},${lng}`, { "content-type": `text/x-${lat}` });
    expect(res.statusCode).toBe(400);
    expect(s.everything()).not.toMatch(/104\.98/);
  });

  it("when signed out or over the limit", async () => {
    const s = setup();
    expect((await s.send(JSON.stringify({ lat, lng }), { authorization: "Bearer nonsense" })).statusCode).toBe(401);
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await s.send(JSON.stringify({ lat, lng }))).statusCode;
    expect(last).toBe(429);
    expect(s.everything()).not.toMatch(position);
  });

  it("when the lookup crashes with the position in its message", async () => {
    const s = setup();
    const crash = vi.spyOn(places(), "nearest").mockImplementation((a, b) => {
      throw new RangeError(`no cell for ${a},${b}`);
    });
    const res = await s.send(JSON.stringify({ lat, lng }));
    expect(crash).toHaveBeenCalledWith(lat, lng);
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: { code: "internal", message: "Something went wrong. Try again." } });
    // The failure is logged, by its kind only.
    expect(s.everything()).toContain("nearest_place_failed");
    expect(s.everything()).toContain("RangeError");
    expect(s.everything()).not.toMatch(position);
  });

  it("and is kept nowhere", async () => {
    const s = setup();
    await s.send(JSON.stringify({ lat, lng }));
    expect(s.store.docs.size).toBe(0);
  });
});
