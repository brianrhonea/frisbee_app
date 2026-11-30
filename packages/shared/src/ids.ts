import { z } from "zod";

/**
 * A client-chosen document id on a create route. A replay (a double tap, a
 * retry after a lost response, an outbox replay) names the same id, so the
 * API creates the document once: the second request is 409 `already_exists`
 * and changes nothing. The same rule as the older copies in hub.ts,
 * calendar.ts, chat_extras.ts and stats.ts.
 */
export const clientIdSchema = z.string().regex(/^[A-Za-z0-9]{1,40}$/, "Invalid id.");
