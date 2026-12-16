// The `browse` callables answer visitors, and a post can carry a copy of a team's event
// (`event`, with its location and team name) that may belong to a youth, private,
// page-off, hidden or league-drafted team. The functions package has no copy of the host
// checks the API uses (apps/api/src/browse/event_hosts.ts), so these callables fail
// closed: no post they return carries an `event`, nor does a repost's embedded original
// (`repostOf`). Nothing in the app or website calls them (the API serves both).

type Data = Record<string, unknown>;

/** [view] (a postView answer) without `event`, and without `event` inside `repostOf`. The input is not changed. */
export function withoutEvents(view: Data): Data {
  const { event: _event, ...rest } = view;
  const original = rest.repostOf;
  if (original && typeof original === "object" && !Array.isArray(original) && "event" in original) {
    const { event: _inner, ...kept } = original as Data;
    return { ...rest, repostOf: kept };
  }
  return rest;
}
