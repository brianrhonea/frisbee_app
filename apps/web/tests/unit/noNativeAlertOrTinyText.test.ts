// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A failure or a notice is shown in the page (useNotify(): a toast announced with role="alert", or an
// ErrorNote), not in the browser's window.alert, which blocks the page, cannot be styled, and is not
// reliably announced. No call site is left on purpose, so the allowed list is empty.
const web = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function files(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("native alert dialogs", () => {
  it("are not used anywhere in the site", () => {
    const found = [...files(join(web, "components")), ...files(join(web, "app")), ...files(join(web, "lib"))]
      .filter((f) => /(^|[^.\w])(window\.)?alert\(/.test(readFileSync(f, "utf8").replace(/\/\/.*$/gm, "")))
      .map((f) => relative(web, f).replace(/\\/g, "/"));
    expect(found).toEqual([]);
  });
});

describe("text size", () => {
  it("no stylesheet sets text under 12 px (use --text-caption-size)", () => {
    const bad: string[] = [];
    const css = (dir: string, out: string[] = []): string[] => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) css(p, out);
        else if (e.name.endsWith(".css")) out.push(p);
      }
      return out;
    };
    for (const f of [...css(join(web, "components")), ...css(join(web, "app"))]) {
      readFileSync(f, "utf8").split(/\r?\n/).forEach((line, i) => {
        if (/avatar-stack \.avatar|\.field-el text/.test(line)) return; // an SVG viewBox unit and a 28 px initials badge
        for (const m of line.matchAll(/font-size:\s*(\d*\.?\d+)(px|rem)/g)) {
          if (Number(m[1]) * (m[2] === "rem" ? 16 : 1) < 12) bad.push(`${relative(web, f)}:${i + 1} ${m[0]}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });
});
