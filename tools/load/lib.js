// Shared pieces of the Hylite k6 load tests. See README.md.
// Dev only: the scripts refuse a base URL that looks like production.
import http from "k6/http";
import { check, fail, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

// 429s are the rate limiter doing its job, so they are expected (not
// "failed") and counted on their own. Every other 4xx/5xx is a failure.
export const limited = new Rate("limited_429");
export const limited429 = new Counter("limited_429_count");
export const okDuration = new Trend("ok_duration", true); // non-429 responses only
export const scenarioErrors = new Counter("scenario_errors");

export function initHttp() {
  http.setResponseCallback(http.expectedStatuses({ min: 200, max: 399 }, 429));
}

const PROD_MARKERS = ["api.stall10.app", "//stall10.app", "//www.stall10.app", "frisbee-app-brianrhonea.", "/frisbee-app-brianrhonea/"];

export function baseUrl() {
  const raw = (__ENV.BASE_URL || "").replace(/\/+$/, "");
  if (!raw) fail("BASE_URL is required: the DEV API base URL, e.g. https://api-xxxx-uc.a.run.app (never production).");
  if (__ENV.I_CONFIRM_THIS_IS_DEV !== "yes") fail("Set I_CONFIRM_THIS_IS_DEV=yes to confirm BASE_URL is the DEV API.");
  for (const m of PROD_MARKERS) if (raw.includes(m)) fail(`BASE_URL looks like production (${m}). Refusing.`);
  if (!raw.startsWith("https://") && !raw.startsWith("http://localhost") && !raw.startsWith("http://127.0.0.1")) fail("BASE_URL must be https.");
  return raw;
}

function idToolkit(path, body) {
  const key = __ENV.FIREBASE_API_KEY; // the dev project's public web API key
  return http.post(`https://identitytoolkit.googleapis.com/v1/${path}?key=${key}`, JSON.stringify({ ...body, returnSecureToken: true }), {
    headers: { "content-type": "application/json" },
    tags: { name: "auth" },
  });
}

/**
 * ID tokens for synthetic users. Either:
 *  - LOADTEST_EMAIL + LOADTEST_PASSWORD (+ FIREBASE_API_KEY): sign in one dev test account, or
 *  - SIGNUP=1 + FIREBASE_API_KEY: create loadtest+<run>-N@example.com through the public sign-up path
 * Without either, returns [] and only the unauthenticated scenarios run.
 */
export function getTokens() {
  if (!__ENV.FIREBASE_API_KEY) return [];
  const tokens = [];
  if (__ENV.LOADTEST_EMAIL && __ENV.LOADTEST_PASSWORD) {
    const r = idToolkit("accounts:signInWithPassword", { email: __ENV.LOADTEST_EMAIL, password: __ENV.LOADTEST_PASSWORD });
    if (r.status === 200) tokens.push(r.json("idToken"));
    return tokens;
  }
  if (__ENV.SIGNUP === "1") {
    const n = Number(__ENV.LOAD_USERS || 5);
    const run = Date.now().toString(36);
    for (let i = 0; i < n; i++) {
      const r = idToolkit("accounts:signUp", { email: `loadtest+${run}-${i}@example.com`, password: `Lt-${run}-${i}-Xy9!` });
      if (r.status === 200) tokens.push(r.json("idToken"));
      sleep(0.5);
    }
  }
  return tokens;
}

/** A synthetic team with one event, owned by the first token's user, for the write scenario. */
export function createWriteFixture(base, token) {
  const h = { headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, tags: { name: "setup" } };
  const t = http.post(`${base}/v1/teams`, JSON.stringify({ name: `LoadTest ${Date.now().toString(36)}`, kind: "community" }), h);
  if (t.status !== 201) return null;
  const teamId = t.json("id");
  const startsAt = new Date(Date.now() + 7 * 864e5).toISOString();
  const e = http.post(`${base}/v1/teams/${teamId}/events`, JSON.stringify({ title: "Load test event", type: "practice", startsAt }), h);
  if (e.status !== 201) return null;
  return { teamId, eventId: e.json("id"), token };
}

function firstId(body) {
  let list = Array.isArray(body) ? body : null;
  if (!list && body && typeof body === "object") for (const v of Object.values(body)) if (Array.isArray(v)) { list = v; break; }
  if (!list || list.length === 0) return null;
  const it = list[Math.floor(Math.random() * Math.min(list.length, 10))];
  return it && (it.id || it.teamId || it.uid) ? String(it.id || it.teamId || it.uid) : null;
}

function get(base, path, name, token) {
  const params = { tags: { name }, headers: { accept: "application/json" } };
  if (token) params.headers.authorization = `Bearer ${token}`;
  const res = http.get(`${base}${path}`, params);
  record(res);
  return res;
}

function record(res) {
  const is429 = res.status === 429;
  limited.add(is429);
  if (is429) limited429.add(1);
  else okDuration.add(res.timings.duration);
}

function ok(res, label) {
  const good = check(res, { [`${label} 2xx or 429`]: (r) => (r.status >= 200 && r.status < 400) || r.status === 429 });
  if (!good) scenarioErrors.add(1);
  return good;
}

// ---- scenarios (mostly reads) -------------------------------------------
const pub = {
  health: (b) => ok(get(b, "/health", "health"), "health"),
  feed: (b) => ok(get(b, "/v1/public/feed", "public_feed"), "feed"),
  events: (b) => ok(get(b, "/v1/public/events", "public_events"), "events"),
  rankings: (b) => ok(get(b, "/v1/public/rankings", "public_rankings"), "rankings"),
  teams: (b) => {
    const l = get(b, "/v1/public/teams", "public_teams");
    if (!ok(l, "teams list") || l.status !== 200) return;
    const id = firstId(l.json());
    if (id) ok(get(b, `/v1/public/teams/${encodeURIComponent(id)}`, "public_team"), "team page");
  },
  tournaments: (b) => {
    const l = get(b, "/v1/public/tournaments", "public_tournaments");
    if (!ok(l, "tournaments list") || l.status !== 200) return;
    const id = firstId(l.json());
    // The tournament page carries the live schedule and scores.
    if (id) ok(get(b, `/v1/public/tournaments/${encodeURIComponent(id)}`, "public_tournament_live"), "tournament page");
  },
};
const member = {
  home: (b, t) => ok(get(b, "/v1/me/home", "me_home", t), "home"),
  search: (b, t) => ok(get(b, "/v1/public/search?q=ultimate", "search", t), "search"),
  calendars: (b, t) => {
    ok(get(b, "/v1/me/calendars", "me_calendars", t), "calendars");
    ok(get(b, "/v1/me/calendar-events", "me_calendar_events", t), "calendar events");
  },
  memberFeed: (b, t) => ok(get(b, "/v1/feed", "member_feed", t), "member feed"),
};

// [name, weight, member?]
const mix = [
  ["health", 5, false], ["feed", 18, false], ["events", 5, false], ["rankings", 4, false],
  ["teams", 14, false], ["tournaments", 14, false],
  ["home", 10, true], ["search", 10, true], ["calendars", 10, true], ["memberFeed", 10, true],
];

/** One iteration of a visitor/member: picks a scenario by weight, then thinks for 1-3 s. */
export function visit(base, tokens) {
  const have = tokens.length > 0;
  const pool = mix.filter(([, , m]) => have || !m);
  const total = pool.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  let pick = pool[0];
  for (const p of pool) { r -= p[1]; if (r <= 0) { pick = p; break; } }
  const [name, , isMember] = pick;
  if (isMember) member[name](base, tokens[(__VU - 1) % tokens.length]);
  else pub[name](base);
  sleep(1 + Math.random() * 2);
}

/** Light write: toggle one RSVP on the synthetic event. Only ever the fixture's team. */
export function writeRsvp(base, fx) {
  if (!fx) return;
  const status = Math.random() < 0.5 ? "going" : "notGoing";
  const res = http.put(`${base}/v1/teams/${fx.teamId}/events/${fx.eventId}/rsvp`, JSON.stringify({ status, note: "" }), {
    headers: { authorization: `Bearer ${fx.token}`, "content-type": "application/json" },
    tags: { name: "write_rsvp" },
  });
  record(res);
  check(res, { "rsvp 204 or 429": (r) => r.status === 204 || r.status === 429 }) || scenarioErrors.add(1);
  sleep(3);
}

export function setupAll() {
  const base = baseUrl();
  const tokens = getTokens();
  let fixture = null;
  if (tokens.length > 0 && __ENV.WRITES !== "0") fixture = createWriteFixture(base, tokens[0]);
  console.log(`setup: base=${base} tokens=${tokens.length} writeFixture=${fixture ? "yes" : "no"}`);
  return { base, tokens, fixture };
}

export function iteration(data) {
  // VU 1 is the single light writer (when a fixture exists); everyone else reads.
  if (__VU === 1 && data.fixture) writeRsvp(data.base, data.fixture);
  else visit(data.base, data.tokens);
}

export const sharedThresholds = {
  // Expected-429 excluded by initHttp(); so this is real errors only.
  http_req_failed: [{ threshold: "rate<0.10", abortOnFail: true, delayAbortEval: "60s" }],
  ok_duration: [{ threshold: "p(95)<3000", abortOnFail: true, delayAbortEval: "60s" }],
};
