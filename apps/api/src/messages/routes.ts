import type { FastifyInstance, FastifyRequest } from "fastify";
import { type Caller, requireCaller } from "../auth.js";
import { hubLimits } from "../hub/routes.js";
import { ApiError } from "../errors.js";
import { limited, type MemoryRateLimiter, tooFast } from "../limits/memory.js";
import type { Limit } from "../limits/model.js";
import { countFailedWrite } from "../limits/writes.js";
import type { ConversationService } from "./service.js";

type Conv = { Params: { id: string } };
type Msg = { Params: { id: string; messageId: string } };
type Member = { Params: { id: string; uid: string } };

/**
 * `/received`, per caller, per instance. Apps call it for each new message, so
 * it has its own count and skips the any-write one (ownBucket in
 * limits/writes.ts): typing and sending can't use it up, nor it theirs. A call
 * that fails (not in the conversation) still counts against the any-write one.
 */
export const receivedLimit: Limit = { max: 240, windowMs: 60_000 };

/** Direct and group messages, as the signed-in caller. */
export function conversationRoutes(app: FastifyInstance, convs: ConversationService, limiter: MemoryRateLimiter) {
  const caller = (req: FastifyRequest, bucket: keyof typeof hubLimits): Caller => {
    const c = requireCaller(req);
    limited(limiter, `dm-${bucket}:${c.uid}`, hubLimits[bucket]);
    return c;
  };
  const done = <T>(reply: { code(n: number): { send(b?: unknown): T } }) => reply.code(204).send();

  app.post("/v1/conversations", async (req) => convs.open(caller(req, "write"), req.body));
  app.post("/v1/conversations/groups", async (req, reply) => reply.code(201).send(await convs.createGroup(caller(req, "write"), req.body)));
  app.patch<Conv>("/v1/conversations/:id", async (req, reply) => {
    await convs.rename(caller(req, "write"), req.params.id, req.body);
    return done(reply);
  });
  app.post<Conv>("/v1/conversations/:id/members", async (req) => convs.addMembers(caller(req, "write"), req.params.id, req.body));
  app.delete<Member>("/v1/conversations/:id/members/:uid", async (req, reply) => {
    await convs.removeMember(caller(req, "write"), req.params.id, req.params.uid);
    return done(reply);
  });
  app.post<Conv>("/v1/conversations/:id/messages", async (req, reply) =>
    reply.code(201).send(await convs.send(caller(req, "chat"), req.params.id, req.body)),
  );
  app.put<Msg>("/v1/conversations/:id/messages/:messageId/reaction", async (req, reply) => {
    await convs.react(caller(req, "respond"), req.params.id, req.params.messageId, req.body);
    return done(reply);
  });
  app.delete<Msg>("/v1/conversations/:id/messages/:messageId", async (req, reply) => {
    await convs.deleteMessage(caller(req, "chat"), req.params.id, req.params.messageId);
    return done(reply);
  });
  app.post<Conv>("/v1/conversations/:id/read", async (req, reply) => {
    await convs.markRead(caller(req, "respond"), req.params.id);
    return done(reply);
  });
  app.post<Conv>("/v1/conversations/:id/received", async (req, reply) => {
    const c = requireCaller(req);
    limited(limiter, `dm-received:${c.uid}`, receivedLimit);
    try {
      await convs.received(c, req.params.id);
    } catch (e) {
      if (e instanceof ApiError && !countFailedWrite(limiter, c.uid)) throw tooFast();
      throw e;
    }
    return done(reply);
  });
  app.put<Conv>("/v1/conversations/:id/read-receipts", async (req, reply) => {
    await convs.setReadReceipts(caller(req, "respond"), req.params.id, req.body);
    return done(reply);
  });
  app.put<Conv>("/v1/conversations/:id/request", async (req, reply) => {
    await convs.answer(caller(req, "respond"), req.params.id, req.body);
    return done(reply);
  });
  app.put<Conv>("/v1/conversations/:id/typing", async (req, reply) => {
    await convs.setTyping(caller(req, "respond"), req.params.id, req.body);
    return done(reply);
  });
  app.put<Conv>("/v1/conversations/:id/archive", async (req, reply) => {
    await convs.archive(caller(req, "respond"), req.params.id, req.body);
    return done(reply);
  });
  app.post<Conv>("/v1/conversations/:id/clear", async (req, reply) => {
    await convs.clear(caller(req, "respond"), req.params.id);
    return done(reply);
  });
}
