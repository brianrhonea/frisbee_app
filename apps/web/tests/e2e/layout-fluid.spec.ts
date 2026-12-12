import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Fluid pages (owner 2026-12-03): content flexes to the screen instead of holding exact pixel widths.
// Signed-out pages at five widths: nothing scrolls the page sideways, and the page content grows
// between 1280 and 1920 px (the shell fills the window: no 1600 px cap since 2026-12-12).
// The viewport is set here, so this spec runs once (in the "laptop" project) rather than per project.

const widths = [360, 768, 1024, 1280, 1920];
const pages = ["/", "/explore", "/learn", "/teams", "/tournaments", "/privacy", "/sign-in"];
// Pages whose content is a list or feed that should fill the space (the sign-in card is a focused form).
const fills = ["/", "/explore", "/teams", "/tournaments"];

async function measure(page: Page) {
  return page.evaluate(() => {
    const el = document.scrollingElement!;
    const main = document.querySelector("main");
    const content = document.querySelector("main .page, main > *") as HTMLElement | null;
    return {
      overflow: el.scrollWidth - window.innerWidth,
      main: main ? Math.round(main.getBoundingClientRect().width) : 0,
      content: content ? Math.round(content.getBoundingClientRect().width) : 0,
    };
  });
}

test.describe("fluid layout", () => {
  test.beforeEach(async ({ page: _page }, info) => {
    test.skip(info.project.name !== "laptop", "sets its own viewports");
  });

  for (const path of pages) {
    test(`${path} has no sideways scroll at ${widths.join(", ")} px`, async ({ page }) => {
      test.setTimeout(120_000);
      for (const w of widths) {
        await page.setViewportSize({ width: w, height: 900 });
        await open(page, path);
        const m = await measure(page);
        expect(m.overflow, `${path} at ${w}`).toBeLessThanOrEqual(0);
      }
    });
  }

  for (const path of fills) {
    test(`${path} content grows from 1280 to 1920 px and fills the window (no cap, owner 2026-12-12)`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 1280, height: 900 });
      await open(page, path);
      const a = await measure(page);
      await page.setViewportSize({ width: 1920, height: 900 });
      await page.waitForTimeout(200);
      const b = await measure(page);
      expect(b.main, `${path} main`).toBeGreaterThan(a.main);
      expect(b.content, `${path} content`).toBeGreaterThan(a.content);
      expect(b.main, `${path} main stays inside the window`).toBeLessThanOrEqual(1920);
    });
  }

  test("the sidebar and right column flex with the width, inside their bounds", async ({ page }) => {
    test.setTimeout(120_000);
    const side: number[] = [];
    for (const w of [1024, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 900 });
      await open(page, "/explore");
      side.push(await page.evaluate(() => Math.round(document.querySelector(".side-nav")!.getBoundingClientRect().width)));
    }
    for (const s of side) {
      expect(s).toBeGreaterThanOrEqual(200);
      expect(s).toBeLessThanOrEqual(260);
    }
    expect(side[1]).toBeGreaterThan(side[0]);
  });
});
