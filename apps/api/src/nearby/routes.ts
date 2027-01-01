// The "Near you" reads (docs/specifications/contracts/near-you.md). They are POSTs so that what is asked
// (a name, a place, a position) is in the body and never in a URL, which the platform logs. A device's
// position is rounded on arrival, used once, and never logged, stored, cached or sent back.
import {
  nearbyRequestSchema,
  nearestPlaceRequestSchema,
  type NearestPlace,
  type PlacesPage,
  placesSearchRequestSchema,
  unknownPlaceCode,
} from "@stall10/shared";
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type Caller, requireCaller, requireCompleteAccount } from "../auth.js";
import { ApiError, parseBody } from "../errors.js";
import { limited, type MemoryRateLimiter } from "../limits/memory.js";
import { meReadLimits } from "../me/routes.js";
import { type PlaceIndex, places } from "../places/places.js";
import { type NearbyService, UnknownPlace } from "./service.js";

/** Every "Near you" route: no answer of theirs, a refusal included, is ever cached (app.ts). */
export const nearbyPaths: ReadonlySet<string> = new Set(["/v1/places/search", "/v1/places/nearest", "/v1/me/nearby", "/v1/me/suggest-nearby"]);

/**
 * These routes' own error handler. The usual one logs the error object and repeats parser messages, and
 * either can quote the request body, so here a bad request gets a fixed answer and a failure logs only its kind.
 */
const quiet = (event: string, badRequest: string) => (err: FastifyError | Error, req: FastifyRequest, reply: FastifyReply) => {
  let api: ApiError;
  if (err instanceof ApiError && err.code !== "invalid_argument") {
    api = err;
  } else if (err instanceof ApiError || ("statusCode" in err && typeof err.statusCode === "number" && err.statusCode < 500)) {
    api = new ApiError("invalid_argument", badRequest);
  } else {
    req.log.error({ event, kind: err?.constructor?.name }, event);
    api = new ApiError("internal", "Something went wrong. Try again.");
  }
  return reply.status(api.status).send(api.toBody());
};

/** A read asked with POST: any signed-in account, whatever the account gate says of writes. */
const read = (event: string, badRequest: string) => ({ config: { accountGate: "open" as const }, errorHandler: quiet(event, badRequest) });

export function nearbyRoutes(app: FastifyInstance, nearby: NearbyService, limiter?: MemoryRateLimiter, index: () => PlaceIndex = places) {
  const counted = (c: Caller, ...buckets: Array<keyof typeof meReadLimits>) => {
    for (const bucket of buckets) limited(limiter, `me-${bucket}:${c.uid}`, meReadLimits[bucket]);
  };

  app.post("/v1/places/search", read("place_search_failed", "Type 2 to 60 letters of a city, or a ZIP code."), async (req, reply) => {
    counted(requireCaller(req), "places");
    const { q } = parseBody(placesSearchRequestSchema, req.body);
    return reply.send({ places: index().search(q) } satisfies PlacesPage);
  });

  app.post("/v1/places/nearest", read("nearest_place_failed", "Send a position as lat and lng."), async (req, reply) => {
    counted(requireCaller(req), "nearest");
    const position = parseBody(nearestPlaceRequestSchema, req.body);
    // About a kilometre, as clients are asked to send it: nothing finer is used even if one doesn't.
    const [lat, lng] = [position.lat, position.lng].map((v) => Math.round(v * 100) / 100) as [number, number];
    const found = index().nearest(lat, lng);
    return reply.send({ place: found && { id: found.id, label: found.label } } satisfies NearestPlace);
  });

  // Names and towns of other members: complete (so age-checked) accounts only, in every mode of the account gate.
  app.post("/v1/me/nearby", read("nearby_failed", "Choose a place, and 10, 25, 50 or 100 miles."), async (req, reply) => {
    const c = requireCaller(req);
    requireCompleteAccount(c);
    counted(c, "nearby", "nearbyDay");
    const request = parseBody(nearbyRequestSchema, req.body);
    try {
      return reply.send(await nearby.nearby(c, request));
    } catch (err) {
      if (!(err instanceof UnknownPlace)) throw err;
      // Its own code (nearby.ts), not one of ApiErrorCode's: clients forget the saved place.
      return reply.status(400).send({ error: { code: unknownPlaceCode, message: "Choose a place again." } });
    }
  });
}
