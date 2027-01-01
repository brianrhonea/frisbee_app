import type { FastifyInstance, FastifyRequest } from "fastify";
import { type Caller, requireCaller } from "../auth.js";
import { limited, type MemoryRateLimiter } from "../limits/memory.js";
import type { MeService } from "./service.js";
import type { SuggestedService } from "./suggested.js";

/**
 * Per member, per instance: the home feed fans out to many queries (up to
 * 300 follows of each kind), so its reads are capped like writes are.
 */
export const meReadLimits = {
  home: { max: 60, windowMs: 60_000 },
  page: { max: 120, windowMs: 60_000 },
  // Two candidate queries of 300 and batched checks: the same cap as the home feed.
  suggested: { max: 60, windowMs: 60_000 },
  // "Near you" (nearby/routes.ts): search is asked as the member types; a position at most every 10 minutes.
  places: { max: 60, windowMs: 60_000 },
  nearest: { max: 30, windowMs: 60_000 },
  // Each answer reads up to a few hundred documents, so a day is capped too.
  nearby: { max: 20, windowMs: 60_000 },
  nearbyDay: { max: 300, windowMs: 24 * 60 * 60_000 },
};

export function meRoutes(app: FastifyInstance, me: MeService, limiter?: MemoryRateLimiter, suggested?: SuggestedService) {
  const caller = (req: FastifyRequest, bucket: keyof typeof meReadLimits): Caller => {
    const c = requireCaller(req);
    limited(limiter, `me-${bucket}:${c.uid}`, meReadLimits[bucket]);
    return c;
  };
  app.get<{ Querystring: { before?: string } }>("/v1/me/home", async (req, reply) => {
    const c = caller(req, "home");
    const before = req.query.before === undefined ? undefined : Number(req.query.before);
    // Per person: never stored by a shared cache.
    return reply.header("cache-control", "private, no-store").send(await me.home(c, before));
  });
  // Popular public posts from outside the member's follows, for the single Home feed to mix in.
  if (suggested) {
    app.get("/v1/me/suggested", async (req, reply) => {
      const c = caller(req, "suggested");
      return reply.header("cache-control", "private, no-store").send(await suggested.suggested(c));
    });
  }
  // Others' pages as this member sees them (a private profile they follow
  // in full); the website reads these live, so never cached.
  app.get<{ Params: { uid: string }; Querystring: { before?: string } }>("/v1/players/:uid", async (req, reply) => {
    const c = caller(req, "page");
    const before = req.query.before === undefined ? undefined : Number(req.query.before);
    return reply.header("cache-control", "private, no-store").send(await me.player(c, req.params.uid, before));
  });
  app.get<{ Params: { id: string } }>("/v1/posts/:id", async (req, reply) => {
    const c = caller(req, "page");
    return reply.header("cache-control", "private, no-store").send(await me.onePost(c, req.params.id));
  });
}
