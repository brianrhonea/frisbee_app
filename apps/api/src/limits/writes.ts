import type { FastifyInstance } from "fastify";
import { type MemoryRateLimiter, tooFast } from "./memory.js";
import type { Limit } from "./model.js";

const minute = 60_000;
const day = 24 * 60 * minute;

/** Every signed-in write, whatever the route (security review S9). */
export const anyWriteLimit: Limit = { max: 120, windowMs: minute };

/**
 * Tighter limits on writes that reach other people or can be guessed at:
 * joining by code, invites, new teams, uploads and new conversations.
 * Keys are "METHOD route".
 */
export const routeWriteLimits: Record<string, Limit[]> = {
  "POST /v1/teams/join": [{ max: 10, windowMs: minute }],
  "POST /v1/teams": [{ max: 5, windowMs: minute }, { max: 30, windowMs: day }],
  "POST /v1/invite-codes": [{ max: 20, windowMs: minute }],
  "POST /v1/teams/:teamId/invites": [{ max: 20, windowMs: minute }],
  "POST /v1/teams/:teamId/join-requests": [{ max: 10, windowMs: minute }],
  "POST /v1/uploads": [{ max: 30, windowMs: minute }],
  // Each complete decodes an image (CPU and memory), so it is bounded like the create (P1-1).
  "POST /v1/uploads/:id/complete": [{ max: 30, windowMs: minute }],
  "POST /v1/calendars/:id/invites": [{ max: 20, windowMs: minute }, { max: 200, windowMs: day }],
  "PUT /v1/me/identity": [{ max: 10, windowMs: minute }],
  // Opting in or out of being suggested to players nearby.
  "PUT /v1/me/suggest-nearby": [{ max: 10, windowMs: minute }],
  // Each full save is a KMS encrypt and decrypt (the locked-birth-date check), and a
  // refused under-18 date writes a refusal record (F3).
  "PUT /v1/me/personal": [{ max: 5, windowMs: minute }, { max: 20, windowMs: day }],
  // Once per sign-up; each one is a KMS encrypt.
  "PUT /v1/me/personal/birth-date": [{ max: 5, windowMs: minute }, { max: 20, windowMs: day }],
  "DELETE /v1/teams/:teamId": [{ max: 3, windowMs: minute }],
  // Team details; a switch to club decrypts every member's birth date (KMS) and answers how many fail.
  "PATCH /v1/teams/:teamId": [{ max: 5, windowMs: minute }, { max: 30, windowMs: day }],
  // Cover-only edit: each one rewrites the team doc and its directory listing (security review B-1).
  "PUT /v1/teams/:teamId/cover": [{ max: 10, windowMs: minute }, { max: 60, windowMs: day }],
  "POST /v1/conversations": [{ max: 10, windowMs: minute }, { max: 100, windowMs: day }],
  "POST /v1/conversations/groups": [{ max: 5, windowMs: minute }, { max: 30, windowMs: day }],
  // Phase-1 writes moved to the API (docs/specifications/contracts/phase1-writes.md A4): the social routes the
  // flood mute and the any-write limit alone were bounding. Tune with the beta's numbers.
  "POST /v1/posts": [{ max: 10, windowMs: minute }, { max: 200, windowMs: day }],
  "POST /v1/posts/:id/comments": [{ max: 30, windowMs: minute }],
  "PUT /v1/posts/:id/repost": [{ max: 20, windowMs: minute }],
  // Reactions (contract reactions-and-home-feed section 8b): each new one can notify the author, and
  // each is a transaction on a hot document. Taking one back (DELETE) stays under the any-write count only.
  "PUT /v1/posts/:id/reaction": [{ max: 30, windowMs: minute }],
  "PUT /v1/posts/:id/like": [{ max: 30, windowMs: minute }],
  "PUT /v1/posts/:id/comments/:commentId/reaction": [{ max: 30, windowMs: minute }],
  "PUT /v1/posts/:id/comments/:commentId/like": [{ max: 30, windowMs: minute }],
  "PUT /v1/teams/:teamId/posts/:postId/reaction": [{ max: 30, windowMs: minute }],
  "PUT /v1/teams/:teamId/posts/:postId/comments/:commentId/reaction": [{ max: 30, windowMs: minute }],
  "PUT /v1/follows": [{ max: 30, windowMs: minute }, { max: 300, windowMs: day }],
  // New events notify a whole team (and a repeat makes a series) and new roster spots
  // are the stats keeper's: their own buckets (hub "write" 30 a minute and stats 90 a minute) are shared with
  // other writes, so these route limits bound just the creates.
  "POST /v1/teams/:teamId/events": [{ max: 10, windowMs: minute }, { max: 200, windowMs: day }],
  "POST /v1/teams/:teamId/roster-players": [{ max: 30, windowMs: minute }, { max: 500, windowMs: day }],
  // Publishing a schedule rewrites up to thousands of games.
  "POST /v1/teams/:teamId/group-tournaments/:tournamentId/schedule": [{ max: 5, windowMs: minute }, { max: 50, windowMs: day }],
  "PUT /v1/tournaments/:id/divisions/:divisionId/schedule": [{ max: 5, windowMs: minute }, { max: 50, windowMs: day }],
  // The host's open page asks after each change (debounced); each reads every game and entry.
  "POST /v1/tournaments/:id/divisions/:divisionId/reconcile": [{ max: 20, windowMs: minute }],
};

const reads = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Reads asked with POST only so that places and positions stay out of URLs (the platform logs those): not
 * writes, and each has its own limit (nearby/routes.ts).
 */
export const readPosts = new Set(["POST /v1/places/search", "POST /v1/places/nearest", "POST /v1/me/nearby"]);

/**
 * Live draft picks and the host's controls skip the any-write count up
 * front: a host auto-picking a 200-player draft would pass 120 a minute.
 * Their own bucket (draftLimits in drafts/routes.ts) bounds them, and every
 * call that fails (a stranger, or someone off the clock) is counted
 * against the any-write bucket after all (countFailedWrite). A message
 * delivery mark works the same way (receivedLimit in messages/routes.ts).
 */
export const ownBucket = new Set([
  "POST /v1/tournaments/:tournamentId/divisions/:divisionId/draft/picks",
  "POST /v1/tournaments/:tournamentId/divisions/:divisionId/draft/control",
  "POST /v1/conversations/:id/received",
]);

/** Counts a failed exempt write against [uid]'s any-write bucket; false once it's over. */
export function countFailedWrite(limiter: MemoryRateLimiter, uid: string): boolean {
  return limiter.admit(`any:${uid}`, anyWriteLimit);
}

/**
 * Test-only switch (website world e2e runs): turns off the per-account status limit (`POST /v1/posts`, 10/min and 200/day)
 * and the daily cap on status checks (`GET /v1/me/personal/status`, 200/day; its 10/min cap stays).
 */
export const statusLimitSwitch = "HYLITE_E2E_DISABLE_STATUS_LIMIT";
const statusRoute = "POST /v1/posts";

/**
 * Whether the status limit is off: only with the switch set to "1" AND the Firestore emulator in use
 * (FIRESTORE_EMULATOR_HOST). Anywhere else the switch is ignored. The any-write count (120 a minute) still applies.
 */
export function statusLimitDisabled(env: Record<string, string | undefined> = process.env): boolean {
  return env[statusLimitSwitch] === "1" && Boolean(env.FIRESTORE_EMULATOR_HOST?.trim());
}

/**
 * Counts each signed-in caller's writes in memory (per instance, so the
 * real ceiling is the limit times the instances), after the auth hook has
 * read the caller. Visitors' writes fail their own sign-in check.
 */
export function registerWriteLimits(app: FastifyInstance, limiter: MemoryRateLimiter, env: Record<string, string | undefined> = process.env) {
  const noStatusLimit = statusLimitDisabled(env);
  app.addHook("preHandler", async (req) => {
    if (reads.has(req.method) || !req.caller) return;
    const uid = req.caller.uid;
    const route = `${req.method} ${req.routeOptions.url ?? ""}`;
    if (readPosts.has(route)) return;
    const limits = noStatusLimit && route === statusRoute ? [] : (routeWriteLimits[route] ?? []);
    const ok = (ownBucket.has(route) || limiter.admit(`any:${uid}`, anyWriteLimit)) && limits.every((limit, i) => limiter.admit(`${route}#${i}:${uid}`, limit));
    if (!ok) throw tooFast();
  });
}
