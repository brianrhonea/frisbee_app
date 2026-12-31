import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "../../components/team/team_hub.css"), "utf8").replace(/\r\n/g, "\n");

describe("team header meta line (team_hub.css)", () => {
  it("separates items with a bullet on wider screens", () => {
    expect(css).toMatch(/\.team-hub \.team-meta > \* \+ \*::before \{ content: "•";/);
  });
  it("drops the bullets on phones, so a wrapped line never starts with one", () => {
    expect(css).toMatch(/@media \(max-width: 560px\) \{ \.team-hub \.team-meta \{ column-gap: 14px; \} \.team-hub \.team-meta > \* \+ \*::before \{ content: none;/);
  });
});

describe("stylesheets are valid UTF-8", () => {
  // A stray non-UTF-8 byte made the dev server drop team_hub.css entirely (found 2026-12-12).
  it.each(["components/team/team_hub.css", "components/ui/ui.css", "components/reactions/reactions.css", "app/app.css"])("%s", (file) => {
    const bytes = readFileSync(join(__dirname, "../..", file));
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes)).not.toThrow();
  });
});
