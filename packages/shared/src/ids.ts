import { z } from "zod";

/**
 * A client-chosen document id on a create route. A replay (a double tap, a
 * retry after a lost response, an outbox replay) names the same id, so the
 * API creates the document once: the second request is 409 `already_exists`
 * and changes nothing. The same rule as the older copies in hub.ts,
 * calendar.ts, chat_extras.ts and stats.ts.
 */
/**
 * A client-chosen calendar id: exactly 20 letters and digits, the shape of a
 * Firestore auto id. Auth uids are 28 characters, and "My calendar" is
 * `calendars/{uid}`, so no client id may be shaped like one.
 */
export const calendarClientIdSchema = z.string().regex(/^[A-Za-z0-9]{20}$/, "Invalid id.");

export const clientIdSchema = z.string().regex(/^[A-Za-z0-9]{1,40}$/, "Invalid id.");
