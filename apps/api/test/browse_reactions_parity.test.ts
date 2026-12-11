// The browse model's copy of summarizeReactions (so the functions package, which can't import
// packages/shared, serves the same reactions) must agree with the shared one.
import { summarizeReactions as shared } from "@stall10/shared";
import { describe, expect, it } from "vitest";

import { summarizeReactions as copy } from "../src/browse/model.js";

describe("browse model summarizeReactions", () => {
  const cases: unknown[] = [
    undefined,
    null,
    {},
    "x",
    5,
    [],
    { like: 1 },
    { like: 2, love: 2, fire: 2, clap: 2, haha: 2, wow: 2 },
    { wow: 5, haha: 5, fire: 1, like: 1, love: 1 },
    { like: 0, love: -1, fire: 1.5, clap: "3", haha: null, wow: NaN },
    { like: 3, bogus: 9, __proto__: { fire: 4 } },
  ];
  it.each(cases.map((c) => [JSON.stringify(c) ?? String(c), c] as const))("agrees on %s", (_name, stored) => {
    expect(copy(stored)).toEqual(shared(stored));
  });
});
