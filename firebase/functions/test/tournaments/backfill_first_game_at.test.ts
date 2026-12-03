import { Timestamp } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";

import { assertAllowedProject, computeFirstGameAt, dateOf, devProject, isCurrent, projectArg } from "../../scripts/backfill-first-game-at";

describe("computeFirstGameAt", () => {
  const at = (iso: string) => ({ startsAt: Timestamp.fromDate(new Date(iso)) });
  it("is the earliest game start", () => {
    expect(computeFirstGameAt([at("2027-03-01T17:00:00Z"), at("2027-03-01T15:00:00Z"), { startsAt: null }], "2027-03-01T00:00:00Z")?.toISOString()).toBe("2027-03-01T15:00:00.000Z");
  });
  it("falls back to the start date when no game is timed", () => {
    expect(computeFirstGameAt([{ startsAt: null }, {}], Timestamp.fromDate(new Date("2027-03-01T05:00:00Z")))?.toISOString()).toBe("2027-03-01T05:00:00.000Z");
  });
  it("is null with no games", () => {
    expect(computeFirstGameAt([], "2027-03-01T00:00:00Z")).toBeNull();
  });
  it("reads Timestamps, Dates and ISO strings, and ignores junk", () => {
    expect(dateOf("nope")).toBeNull();
    expect(dateOf(7)).toBeNull();
    expect(dateOf(new Date("2027-01-01T00:00:00Z"))?.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("isCurrent", () => {
  const d = new Date("2027-03-01T15:00:00Z");
  it("is current only when the field exists and equals the computed time", () => {
    expect(isCurrent(true, d, new Date(d))).toBe(true);
    expect(isCurrent(true, d, new Date("2027-03-02T00:00:00Z"))).toBe(false);
    expect(isCurrent(true, null, null)).toBe(true);
    expect(isCurrent(false, null, null)).toBe(false);
  });
});

describe("project guard", () => {
  it("needs --project with a value", () => {
    expect(projectArg([])).toBeUndefined();
    expect(projectArg(["--apply"])).toBeUndefined();
    expect(projectArg(["--project", "--apply"])).toBeUndefined();
    expect(projectArg(["--project", devProject, "--apply"])).toBe(devProject);
  });
  it("allows only the dev project, or a demo project on an emulator", () => {
    expect(() => assertAllowedProject(devProject, undefined)).not.toThrow();
    expect(() => assertAllowedProject("demo-frisbee", "127.0.0.1:8080")).not.toThrow();
    expect(() => assertAllowedProject("frisbee-app-prod", undefined)).toThrow(/Refusing/);
    expect(() => assertAllowedProject("frisbee-app-prod", "127.0.0.1:8080")).toThrow(/Refusing/);
    expect(() => assertAllowedProject(undefined, undefined)).toThrow(/Refusing/);
  });
});
