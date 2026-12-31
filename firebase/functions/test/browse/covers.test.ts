import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { coverPresetIds, listingView, profileView, searchProfileView } from "../../src/browse/model.js";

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

  // COV-7 (owner-approved 2026-12-10): search cards carry the cover.
  it("search cards carry a known design and drop an unknown one", () => {
    expect(searchProfileView({ name: "Pat", coverPreset: "beach" })).toEqual({ name: "Pat", coverPreset: "beach" });
    expect(searchProfileView({ name: "Pat", coverPreset: "nope" })).toEqual({ name: "Pat" });
  });

  it("a private search card carries the cover and nothing more", () => {
    expect(searchProfileView({ name: "Sam", private: true, coverPreset: "park", bio: "hi", keywords: ["sam"] }))
      .toEqual({ name: "Sam", coverPreset: "park", private: true });
  });

  it("a search card without cover fields has no cover keys", () => {
    const card = searchProfileView({ name: "Pat" });
    expect(card).not.toHaveProperty("coverPreset");
    expect(card).not.toHaveProperty("headerUrl");
  });
});
