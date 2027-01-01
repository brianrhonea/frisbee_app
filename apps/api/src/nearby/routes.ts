// The "Near you" reads (docs/specifications/contracts/near-you.md). A device's position arrives only in the
// body of `POST /v1/places/nearest` and is used once: never logged, stored, cached or sent back.
import { nearestPlaceRequestSchema, type NearestPlace, placesQuerySchema, type PlacesPage, unknownPlaceCode } from "@stall10/shared";
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type Caller, requireCaller } from "../auth.js";
import { ApiError, parseBody } from "../errors.js";
import { limited, type MemoryRateLimiter } from "../limits/memory.js";
import { meReadLimits } from "../me/routes.js";
import { type PlaceIndex, places } from "../places/places.js";
import { type NearbyService, UnknownPlace } from "./service.js";

const noStore = (reply: FastifyReply) => reply.header("cache-control", "private, no-store");

/**
 * The position route's own error handler. The usual one logs the error object and repeats parser messages,
 * and either can quote the request body, so here answers are fixed and a failure logs only its kind.
 */
function positionErrors(err: FastifyError | Error, req: FastifyRequest, reply: FastifyReply) {
  let api: ApiError;
  if (err instanceof ApiError && err.code !== "invalid_argument") {
    api = err;
  } else if (err instanceof ApiError || ("statusCode" in err && typeof err.statusCode === "number" && err.statusCode < 500)) {
    api = new ApiError("invalid_argument", "Send a position as lat and lng.");
  } else {
    req.log.error({ event: "nearest_place_failed", kind: err.constructor.name }, "nearest place failed");
    api = new ApiError("internal", "Something went wrong. Try again.");
  }
  return noStore(reply).status(api.status).send(api.toBody());
}

export function nearbyRoutes(app: FastifyInstance, nearby: NearbyService, limiter?: MemoryRateLimiter, index: () => PlaceIndex = places) {
  const caller = (req: FastifyRequest, bucket: "places" | "nearest" | "nearby"): Caller => {
    const c = requireCaller(req);
    limited(limiter, `me-${bucket}:${c.uid}`, meReadLimits[bucket]);
    return c;
  };

  app.get("/v1/places", async (req, reply) => {
    caller(req, "places");
    const { q } = parseBody(placesQuerySchema, req.query);
    return noStore(reply).send({ places: index().search(q) } satisfies PlacesPage);
  });

  // A POST only to keep the position out of URLs, so it is open to the accounts reads are (the account gate).
  app.post("/v1/places/nearest", { config: { accountGate: "open" }, errorHandler: positionErrors }, async (req, reply) => {
    caller(req, "nearest");
    const { lat, lng } = parseBody(nearestPlaceRequestSchema, req.body);
    const found = index().nearest(lat, lng);
    return noStore(reply).send({ place: found && { id: found.id, label: found.label } } satisfies NearestPlace);
  });

  // Names and towns of other members: complete (so age-checked) accounts only, as follow lists are.
  app.get("/v1/me/nearby", { config: { accountGate: "reads" } }, async (req, reply) => {
    const c = caller(req, "nearby");
    try {
      return noStore(reply).send(await nearby.nearby(c, req.query));
    } catch (err) {
      if (!(err instanceof UnknownPlace)) throw err;
      // Its own code (nearby.ts), not one of ApiErrorCode's: clients forget the saved place.
      return noStore(reply).status(400).send({ error: { code: unknownPlaceCode, message: "Choose a place again." } });
    }
  });
}
