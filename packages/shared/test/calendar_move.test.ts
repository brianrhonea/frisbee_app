import { describe, expect, it } from "vitest";
import { calendarEventScopeSchema, calendarEventSchema } from "../src/calendar.js";

const base = { title: "Track", startsAt: "2026-11-15T17:00:00.000Z" };

describe("calendarEventSchema calendarId (a move's destination)", () => {
  it("is optional, and a string of 1 to 128 characters", () => {
    expect(calendarEventSchema.parse(base).calendarId).toBeUndefined();
    expect(calendarEventSchema.parse({ ...base, calendarId: "abc" }).calendarId).toBe("abc");
    expect(calendarEventSchema.safeParse({ ...base, calendarId: "x".repeat(128) }).success).toBe(true);
  });
  it("refuses non-strings, empty and too long", () => {
    for (const bad of [5, "", "x".repeat(129), null, {}, ["a"]]) {
      expect(calendarEventSchema.safeParse({ ...base, calendarId: bad }).success).toBe(false);
    }
  });
});

describe("calendarEventScopeSchema", () => {
  it("takes one, following and all, defaulting to one", () => {
    expect(calendarEventScopeSchema.parse({}).scope).toBe("one");
    for (const scope of ["one", "following", "all"]) expect(calendarEventScopeSchema.parse({ scope }).scope).toBe(scope);
    expect(calendarEventScopeSchema.safeParse({ scope: "every" }).success).toBe(false);
  });
});
