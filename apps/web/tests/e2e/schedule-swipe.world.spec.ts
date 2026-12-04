import { expect, type Page, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { axeViolations, describeViolations, openMember, switchTheme } from "./helpers";

// Schedule (signed in, synthetic world; owner-approved 2026-12-03): a touch swipe pages the week, weeks
// start on Sunday, and the week tiles line up with the chips above them. Real touch input goes through
// Chromium's CDP (Input.dispatchTouchEvent), so the page sees genuine touch pointer events.
test.setTimeout(180_000);
const shots = "../../review/web/schedule-swipe";

async function swipe(page: Page, from: [number, number], to: [number, number]) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from[0], y: from[1] }] });
  for (let i = 1; i <= 6; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / 6;
    const y = from[1] + ((to[1] - from[1]) * i) / 6;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function openWeek(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript(() => localStorage.setItem("stall10.schedule.view", "week"));
  await openMember(page, "/schedule", "light");
  await expect(page.getByRole("grid").getByRole("gridcell")).toHaveCount(7);
}

test.describe("phone, 390 px", () => {
  test.beforeEach(({ page: _p }, info) => {
    test.skip(info.project.name !== "world-375", "touch project");
  });
  test.use({ hasTouch: true });

  test("a touch swipe changes the week; a vertical swipe does not", async ({ page }) => {
    await openWeek(page, 390);
    const head = page.locator(".sched-month-head b");
    const start = await head.innerText();
    const grid = (await page.locator(".sched-month").boundingBox())!;
    const y = grid.y + 25;
    await swipe(page, [320, y], [90, y + 6]);
    await expect(head).not.toHaveText(start);
    const next = await head.innerText();
    await swipe(page, [90, y], [320, y - 6]);
    await expect(head).toHaveText(start);
    // Mostly vertical: nothing pages.
    await swipe(page, [200, y], [215, y + 160]);
    await page.waitForTimeout(400);
    expect(await head.innerText()).toBe(start);
    expect(next).not.toBe(start);
  });

  test("a tap on a day still selects it, and the week stays", async ({ page }) => {
    await openWeek(page, 390);
    const head = page.locator(".sched-month-head b");
    const start = await head.innerText();
    const tile = page.getByRole("gridcell").nth(1);
    await tile.tap();
    await expect(tile).toHaveAttribute("aria-selected", "true");
    await expect(head).toHaveText(start);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`week view picture and axe, ${theme}`, async ({ page }) => {
      mkdirSync(shots, { recursive: true });
      await openWeek(page, 390);
      await switchTheme(page, theme);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${shots}/week-390-${theme}.png` });
      expect(describeViolations(await axeViolations(page)), `week ${theme}`).toEqual([]);
    });
  }
});

for (const width of [390, 1440]) {
  test(`the week starts on Sunday and its tiles line up with the chips at ${width}`, async ({ page }) => {
    await openWeek(page, width);
    const letters = await page.locator(".sched-month-dow").allInnerTexts();
    expect(letters.join("")).toBe("SMTWTFS");
    const first = await page.getByRole("gridcell").first().getAttribute("aria-label");
    expect(first).toMatch(/^Sunday/);
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const tiles = await box(".sched-month");
    // The chips' box reaches 4px (--space-xs) past the visible chips, for their focus ring: compare what shows.
    const chip = await box(".schedule-filter .ui-face");
    // The header's rightmost item: the view switch on a phone (Add event wraps under it), Add event beside it wider.
    const headRight = Math.max(...(await page.locator(".sched-card > .card-head > *").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right))));
    const head = await box(".sched-month-head");
    const right = (b: { x: number; width: number }) => b.x + b.width;
    expect(Math.abs(tiles.x - chip.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(tiles.x - head.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(right(tiles) - right(head))).toBeLessThanOrEqual(1);
    expect(Math.abs(right(tiles) - headRight)).toBeLessThanOrEqual(1);
  });
}
