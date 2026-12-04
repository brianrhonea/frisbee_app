import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { open, switchTheme } from "./helpers";

// Host an event (Option A) on the synthetic preview /dev/host-event (the real page needs a signed-in
// member): phone (390) and desktop (1440) in light and dark, axe, equal card heights, the picker.
// The viewport is set here, so this spec runs once (in the "laptop" project).

test.beforeEach(({ page: _page }, info) => {
  test.skip(info.project.name !== "laptop" || !!process.env.E2E_BASE_URL, "sets its own viewports; the preview route is not served by production builds");
});

const sizes = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } as const;
const shots = "../../review/web/host-event";

for (const [name, size] of Object.entries(sizes)) {
  for (const theme of ["light", "dark"] as const) {
    test(`${name} ${theme}: picture, no axe violations, picker open`, async ({ page }) => {
      mkdirSync(shots, { recursive: true });
      await page.setViewportSize(size);
      await open(page, "/dev/host-event", theme);
      await switchTheme(page, theme);
      await expect(page.getByRole("heading", { name: "Host an event" })).toBeVisible();
      await page.screenshot({ path: `${shots}/${name}-${theme}.png`, fullPage: false });
      const scan = () => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect((await scan()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

      await page.getByRole("button", { name: /Change/ }).click();
      const dialog = page.getByRole("dialog", { name: "Host as" });
      await expect(dialog).toBeVisible();
      await page.waitForTimeout(100);
      await page.screenshot({ path: `${shots}/${name}-${theme}-picker.png` });
      expect((await scan()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      // Phone: a bottom sheet touching the bottom edge. Desktop: centred.
      const box = (await dialog.locator(".host-sheet").boundingBox())!;
      if (name === "phone") expect(Math.round(box.y + box.height)).toBe(size.height);
      else expect(Math.abs(box.x + box.width / 2 - size.width / 2)).toBeLessThan(2);
    });
  }
}

test("the three cards are the same height at 390 px, stacked full width", async ({ page }) => {
  await page.setViewportSize(sizes.phone);
  await open(page, "/dev/host-event");
  const boxes = await page.locator(".host-type").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
  expect(boxes).toHaveLength(3);
  const heights = boxes.map((b) => Math.round(b.height));
  expect(new Set(heights).size).toBe(1);
  expect(heights[0]).toBeGreaterThanOrEqual(84);
  expect(new Set(boxes.map((b) => Math.round(b.width))).size).toBe(1);
  expect(boxes[1]!.top).toBeGreaterThan(boxes[0]!.bottom - 1);
});

test("the three cards sit side by side with one height at 1440 px", async ({ page }) => {
  await page.setViewportSize(sizes.desktop);
  await open(page, "/dev/host-event");
  const boxes = await page.locator(".host-type").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
  expect(new Set(boxes.map((b) => Math.round(b.height))).size).toBe(1);
  expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBe(1);
  expect(new Set(boxes.map((b) => Math.round(b.width))).size).toBe(1);
});

test("a type's card holds one height when its text wraps further (narrow phone, 200% text)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page, "/dev/host-event");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const heights = await page.locator(".host-type").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
});

test("arrow keys move through the types and Continue carries the choice", async ({ page }) => {
  await page.setViewportSize(sizes.phone);
  await open(page, "/dev/host-event");
  await page.getByRole("radio", { name: /League/ }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: /Tournament/ })).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: /Hat tournament/ })).toBeChecked();
  await expect(page.getByRole("link", { name: "Continue" })).toHaveAttribute("href", "/tournaments/new?host=hylite&type=hat");
});

test("the picker traps focus, closes with Escape and gives focus back to the row", async ({ page }) => {
  await page.setViewportSize(sizes.desktop);
  await open(page, "/dev/host-event");
  const row = page.getByRole("button", { name: /Change/ });
  await row.focus();
  await row.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Host as" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radio", { name: /Hylite Events/ })).toBeFocused();
  for (let i = 0; i < 8; i++) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("dialog"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(row).toBeFocused();
});

test("picking a host in the picker updates the row", async ({ page }) => {
  await page.setViewportSize(sizes.phone);
  await open(page, "/dev/host-event");
  await page.getByRole("button", { name: /Change/ }).click();
  await page.locator(".host-pick", { hasText: "Brickyard" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: /Brickyard/ })).toContainText("College team · Women");
});

test("on a phone Continue is full width and stays on screen over a long page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await open(page, "/dev/host-event");
  const link = page.getByRole("link", { name: "Continue" });
  const box = (await link.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(500);
  expect(box.width).toBeGreaterThan(390 - 2 * 24 - 2);
});

test("without an official host there is no staff group; with no host the empty state shows", async ({ page }) => {
  await page.setViewportSize(sizes.desktop);
  await open(page, "/dev/host-event?official=0");
  await page.getByRole("button", { name: /Change/ }).click();
  await expect(page.getByText("HYLITE STAFF")).toHaveCount(0);
  await open(page, "/dev/host-event?hosts=none");
  await expect(page.getByRole("link", { name: "Start a team or group" })).toBeVisible();
});

test("no sideways scroll from 320 to 1920 px", async ({ page }) => {
  for (const width of [320, 390, 768, 1024, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "/dev/host-event");
    const over = await page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth);
    expect(over, `at ${width}`).toBeLessThanOrEqual(0);
  }
});
