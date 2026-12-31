import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "../../components/team/team_hub.css"), "utf8").replace(/\r\n/g, "\n");

describe("event detail (team_hub.css)", () => {
  it("the title follows text zoom (rem), at both sizes", () => {
    expect(css).toMatch(/h2\.ev-title \{[^}]*font-size: 1\.875rem/);
    expect(css).toMatch(/h2\.ev-title \{ font-size: 1\.5rem; \}/);
  });
  it("Add to calendar and Directions are small buttons with a 44px hit area (board 6)", () => {
    const m = css.match(/\.team-hub \.ev-row-action summary\.text-btn \{([^}]*)\}/);
    expect(m).not.toBeNull();
    expect(m![1]).toMatch(/min-height: 44px/);
    expect(m![1]).toMatch(/border: 1px solid var\(--line-strong\)/);
  });
});
