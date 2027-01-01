import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type Caller, requireCaller } from "../auth.js";
import { limited, type MemoryRateLimiter } from "../limits/memory.js";
import type { FollowList, FollowListService } from "./lists.js";

/** Per member, per instance (contract follow-lists.md). A search reads up to 500 follows, so it has the lowest. */
export const followListLimits = {
  list: { max: 60, windowMs: 60_000 },
  search: { max: 20, windowMs: 60_000 },
  followedBy: { max: 120, windowMs: 60_000 },
};

/** Who follows whom is for complete accounts only (verified email, age, Terms), unlike most reads. */
const gated = { config: { accountGate: "reads" as const } };

/** A player's followers, the people they follow, and "Followed by". */
export function followListRoutes(app: FastifyInstance, lists: FollowListService, limiter?: MemoryRateLimiter) {
  /** The caller, counted against [bucket]; the answer (an error too) is theirs alone, so never stored. */
  const caller = (req: FastifyRequest, reply: FastifyReply, bucket: keyof typeof followListLimits): Caller => {
    const c = requireCaller(req);
    reply.header("cache-control", "private, no-store");
    limited(limiter, `follow-${bucket}:${c.uid}`, followListLimits[bucket]);
    return c;
  };
  for (const kind of ["followers", "following"] satisfies FollowList[]) {
    app.get<{ Params: { uid: string }; Querystring: Record<string, unknown> }>(`/v1/players/:uid/${kind}`, gated, async (req, reply) => {
      const c = caller(req, reply, req.query.q === undefined ? "list" : "search");
      return lists.list(c, req.params.uid, kind, req.query);
    });
  }
  app.get<{ Params: { uid: string } }>("/v1/players/:uid/followed-by", gated, async (req, reply) => {
    const c = caller(req, reply, "followedBy");
    return lists.followedBy(c, req.params.uid);
  });
}
