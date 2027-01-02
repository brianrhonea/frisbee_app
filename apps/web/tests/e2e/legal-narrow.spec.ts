// The legal pages on the narrowest phone: nothing makes the page scroll sideways, and every table cell is on screen.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

for (const path of ["/cookies", "/privacy", "/terms"]) {
  for (const theme of ["light", "dark"] as const) {
    test(`${path} fits 320 px ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.addInitScript((t) => localStorage.setItem("stall10.theme", t), theme);
      await open(page, path, theme);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over).toBeLessThanOrEqual(0);
      const outside = await page.locator("main :is(th, td, table)").evaluateAll((all) =>
        all.filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).map((el) => el.textContent!.slice(0, 40)),
      );
      expect(outside).toEqual([]);
      await page.screenshot({ path: `review/web/legal/${path.slice(1)}-320-${theme}.png`, fullPage: true, style: "nextjs-portal, .top-bar, .tab-bar { visibility: hidden !important; }" });
      const found = await new AxeBuilder({ page }).include("main").analyze();
      expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
    });
  }
}
