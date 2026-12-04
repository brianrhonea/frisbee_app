import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { coverPresetIds, listingView, profileView } from "../../src/browse/model.js";

// The functions package can't import packages/shared (CI installs only this
// package), so the list is copied and checked against the shared fixture.
const shared = JSON.parse(
  readFileSync(join(__dirname, "../../../../packages/shared/fixtures/cover_presets/cases.json"), "utf8"),
) as { cases: Array<{ presets: Array<{ id: string }> }> };

describe("ready-made covers in the browse model", () => {
  it("allows exactly the shared designs, in order", () => {
    expect([...coverPresetIds]).toEqual(shared.cases[0]!.presets.map((p) => p.id));
  });

  it("a profile card carries a known design and drops an unknown one", () => {
    expect(profileView({ name: "Pat", coverPreset: "beach" })).toMatchObject({ coverPreset: "beach" });
    expect(profileView({ name: "Sam", private: true, coverPreset: "park" })).toMatchObject({ coverPreset: "park", private: true });
    expect(profileView({ name: "Pat", coverPreset: "nope" })).not.toHaveProperty("coverPreset");
    expect(profileView({ name: "Pat", coverPreset: 3 })).not.toHaveProperty("coverPreset");
  });

  it("a listing carries a known design and drops an unknown one", () => {
    expect(listingView({ name: "T", coverPreset: "solid-zinc" })).toEqual({ name: "T", coverPreset: "solid-zinc" });
    expect(listingView({ name: "T", coverPreset: "https://evil.test/x" })).toEqual({ name: "T" });
  });
});
