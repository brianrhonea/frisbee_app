// @vitest-environment node
import { describe, expect, it } from "vitest";
import { allRules, contrast, decl, resolveColor, type Theme, themes } from "./cssContrast";

const rules = allRules();
const themeNames: Theme[] = ["light", "dark"];
const rule = (file: string, selector: string) => {
  const found = rules.find((r) => r.file === file && r.selector === selector);
  if (!found) throw new Error(`no rule ${selector} in ${file}`);
  return found.decls;
};

describe.each(themeNames)("the switch that is off, %s", (theme) => {
  const track = () => resolveColor(decl(rule("app/app.css", '.switch-row input[type="checkbox"], .data-table input[type="checkbox"]'), "background")!, theme)!;

  // The card and page behind it, and a table row under the pointer.
  it.each(["--card", "--bg", "--field"])("stands out at 3:1 on %s", (surface) => {
    expect(contrast(track(), themes[theme][surface]!)).toBeGreaterThanOrEqual(3);
  });

  it("stands out at 3:1 from its white thumb", () => {
    expect(contrast(track(), "#FFFFFF")).toBeGreaterThanOrEqual(3);
  });
});

it.each(themeNames)("the user menu's switch that is off stands out too, %s", (theme) => {
  const track = resolveColor(decl(rule("components/ui/ui.css", ".ui-menu-switch"), "background")!, theme)!;
  expect(contrast(track, themes[theme]["--card"]!)).toBeGreaterThanOrEqual(3);
});

it("the route map's space is field-coloured while it loads", () => {
  expect(decl(rule("components/workout/route_map.css", ".route-slot"), "background")).toBe("var(--field)");
});

// The route map's colours that now come from tokens are the values they were.
it.each([
  ["light", "#18181B", "#FFFFFF"],
  ["dark", "#FAFAFA", "#18181B"],
] as const)("the map's finish marker keeps its colours, %s", (theme, ink, card) => {
  const map = rule("components/workout/route_map.css", ".route-map");
  expect(resolveColor(decl(map, "--route-ink")!, theme)).toBe(ink);
  expect(resolveColor(decl(map, "--route-card")!, theme)).toBe(card);
  const overrides = rules.filter((r) => r.file === "components/workout/route_map.css" && /data-theme/.test(r.selector) && /--route-(ink|card)/.test(r.decls));
  expect(overrides).toEqual([]);
});

it.each([
  [".workout-fields input, .workout-fields select, .workout-fields .btn", ["min-height"]],
  [".exercise-options li", ["min-height"]],
  [".exercise-open", ["min-height"]],
  [".exercise-remove", ["min-height", "min-width"]],
])("the workout form's %s is at least the 48 px target", (selector, props) => {
  expect(themes.light["--target-min"]).toBe("48px");
  for (const prop of props) expect(decl(rule("app/app.css", selector), prop)).toBe("var(--target-min)");
});
