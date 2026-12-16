// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// QA 2026-12-16: the native-control baseline (site.css) draws the select
// chevron with background-image under appearance: none. A scoped rule that
// sets the `background` shorthand on a select resets that image, so the
// dropdown loses its arrow. Scoped select rules must use background-color.
const root = join(__dirname, "../..");
function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    if (statSync(p).isDirectory()) return cssFiles(p);
    return name.endsWith(".css") ? [p] : [];
  });
}
const files = [...cssFiles(join(root, "app")), ...cssFiles(join(root, "components"))];

// Element `select` in a selector, not .select-x, [data-select] or "selected".
// The zero-specificity baseline itself (:where) is exempt.
const selectsSelect = (sel: string) =>
  !sel.includes(":where(") && sel.split(",").some((part) => /(^|[\s>+~(])select(?![\w-])/.test(part.trim()));

describe("select chevron survives scoped styles", () => {
  it("finds the stylesheets", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it("no scoped select rule uses the background shorthand", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const css = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const re = /([^{}]+)\{([^{}]*)\}/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(css))) {
        const sel = m[1].trim();
        if (!selectsSelect(sel)) continue;
        if (/(^|[;\s])background\s*:/.test(m[2])) offenders.push(`${relative(root, f)}: ${sel}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the baseline still draws the chevron", () => {
    const site = readFileSync(join(root, "app/site.css"), "utf8");
    expect(site).toMatch(/:where\(select\)\s*\{[^}]*appearance:\s*none[^}]*background-image:\s*linear-gradient/);
  });

  // QA 2026-12-16: scoped rules set checkboxes and radios back to auto (13 px native).
  // The baseline makes them 24 px; scoped rules may restyle them (switches) but not shrink them to auto.
  it("no scoped rule sizes checkboxes or radios back to auto", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const css = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const re = /([^{}]+)\{([^{}]*)\}/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(css))) {
        const sel = m[1].trim();
        if (sel.includes(":where(") || !/type="(checkbox|radio)"\]/.test(sel.replace(/:not\([^)]*\)/g, ""))) continue;
        if (/(^|[;\s])(width|height)\s*:\s*auto/.test(m[2])) offenders.push(`${relative(root, f)}: ${sel}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
