import { describe, expect, it } from "vitest";

import { withoutEvents } from "../../src/browse/no_events";

describe("withoutEvents", () => {
  it("drops the event and the original's event, keeps the rest, and leaves the input alone", () => {
    const view = { body: "hi", event: { teamId: "t", location: "Home" }, repostOf: { authorId: "a", event: { location: "X" }, body: "o" } };
    const out = withoutEvents(view);
    expect(out).toEqual({ body: "hi", repostOf: { authorId: "a", body: "o" } });
    expect(view.event.location).toBe("Home");
    expect(withoutEvents({ body: "x" })).toEqual({ body: "x" });
  });
});
