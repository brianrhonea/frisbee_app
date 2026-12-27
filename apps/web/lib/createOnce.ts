import { type CalendarColor, type CalendarInfo, type CalendarsResponse, occurrenceId } from "@stall10/shared";
import type { User } from "firebase/auth";
import { ApiError, callApi } from "./client";
import { newId } from "./upload";

/** A client-made id for a new event: `^[A-Za-z0-9]{1,40}$`, the API's rule (20 characters here). */
export const newEventId = newId;

/** The API's answer to a replayed client id: 409 `already_exists` (the first try did land). */
export const isReplay = (e: unknown): boolean => e instanceof ApiError && e.status === 409 && e.code === "already_exists";

/**
 * POSTs a create with its client-made [id] in the body (the API's optional `id`, `^[A-Za-z0-9]{1,40}$`). The same
 * id is sent on every try, so a retry or double-click after a lost answer can't make a second copy.
 *
 * [conflictIsSuccess] says what a 409 `already_exists` means. For the routes that refuse a replayed id with it,
 * pass true: the first try did land, so it is a success with the id it has. For `POST /v1/teams` and
 * `/linked-teams` pass false: a same-caller replay answers 201 with the same id, and a 409 there is a real name
 * clash that must reach the person. Any other failure is thrown as it is. [replayId] is the id a replay stands for
 * when it isn't [id] itself (a repeating series' first event).
 */
export async function postWithId(
  user: User,
  path: string,
  body: Record<string, unknown>,
  id: string,
  { conflictIsSuccess, replayId = id }: { conflictIsSuccess: boolean; replayId?: string },
): Promise<{ id: string; replayed?: true }> {
  try {
    const res = await callApi<{ id?: string }>(user, path, { method: "POST", body: { ...body, id } });
    return { id: res?.id ?? id };
  } catch (e) {
    // `replayed`: the stored body is an earlier try's, which the caller may need to know (a 409 hides which).
    if (conflictIsSuccess && isReplay(e)) return { id: replayId, replayed: true };
    throw e;
  }
}

/**
 * POSTs a new event with its client-made [id]. A replay is a 409 `already_exists`: a success, with the id the
 * event already has (a repeating series' first event is `${id}_0`, so that is what a replayed series returns).
 */
export async function postNewEvent(user: User, path: string, body: Record<string, unknown>, id: string): Promise<{ id: string }> {
  return postWithId(user, path, body, id, { conflictIsSuccess: true, replayId: body.repeat ? occurrenceId(id, 0) : id });
}

/**
 * Makes a calendar under its client-made [id] and returns it. A replay (409: the first try did land) answers with
 * no calendar, so it is read back from the person's calendars by that id.
 */
export async function postNewCalendar(user: User, name: string, color: CalendarColor, id: string): Promise<CalendarInfo> {
  try {
    return await callApi<CalendarInfo>(user, "/v1/me/calendars", { method: "POST", body: { id, name, color } });
  } catch (e) {
    if (!isReplay(e)) throw e;
    const mine = await callApi<CalendarsResponse>(user, "/v1/me/calendars");
    const found = mine.calendars.find((c) => c.id === id);
    if (found) return found;
    throw e;
  }
}
