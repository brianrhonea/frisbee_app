// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "../../app/site.css"), "utf8");
const start = css.indexOf("/* Native controls");
const end = css.indexOf("h1, h2, h3 {", start);
const block = css.slice(start, end);

describe("native control baseline (site.css)", () => {
  it("exists", () => {
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
  });

  it("is zero-specificity: every selector sits inside :where, so scoped rules still win", () => {
    const rules = block.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.split("{")[0].trim()).filter(Boolean);
    expect(rules.length).toBeGreaterThan(10);
    for (const sel of rules) {
      // Strip each :where(...) group (balanced one level), then only pseudo-elements may remain.
      let rest = sel;
      let prev = "";
      while (rest !== prev) {
        prev = rest;
        rest = rest.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, "");
      }
      expect(rest.replace(/::[a-z-]+(:hover)?|:focus-visible|\s*,\s*/g, "").trim(), sel).toBe("");
    }
  });

  it("covers the control kinds", () => {
    for (const k of ['type="text"', 'type="email"', 'type="password"', 'type="search"', 'type="number"', 'type="date"', 'type="time"',
      'type="datetime-local"', "select", "textarea", 'type="checkbox"', 'type="radio"', 'type="range"', "::file-selector-button", "::placeholder", "[aria-invalid"]) {
      expect(block, k).toContain(k);
    }
  });

  it("uses only design tokens for colour", () => {
    const decls = block.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(decls).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(decls).not.toMatch(/\brgba?\(|\bhsla?\(/);
    expect(decls).toContain("var(--field)");
    expect(decls).toContain("var(--accent)");
    expect(decls).toContain("var(--target-min)");
  });
});
