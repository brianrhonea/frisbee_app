import { expect, test, type Page } from "@playwright/test";
import { axeViolations, open, switchTheme, type Theme } from "./helpers";

// Cover designs in a real browser: the picker (grid in the shared order, keyboard, no overflow, axe) and a header
// drawing the chosen design, at the four widths, light and dark. Synthetic, signed out, on the non-production
// gallery (/dev/ui). The hosted artwork loads from Firebase Storage when online; offline the fallback colours show.
test.beforeEach(() => {
  test.skip(!!process.env.E2E_BASE_URL, "the gallery is not served by production builds");
});

const section = (page: Page) => page.locator('[data-showcase="cover-designs"]');
const picker = (page: Page) => page.getByRole("dialog", { name: "Choose a cover design" });

for (const theme of ["light", "dark"] as Theme[]) {
  test(`pick a design, then remove it (${theme})`, async ({ page }, info) => {
    // The hosted artwork is replaced by a synthetic picture, so the run needs no network and looks the same everywhere.
    const asked: string[] = [];
    await page.route("**/firebasestorage.googleapis.com/**", (route) => {
      asked.push(decodeURIComponent(route.request().url()));
      return route.fulfill({
        contentType: "image/svg+xml",
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><defs><linearGradient id="g"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#14b8a6"/></linearGradient></defs><rect width="300" height="100" fill="url(#g)"/></svg>`,
      });
    });
    await open(page, "/dev/ui", theme);
    await switchTheme(page, theme);
    const head = section(page).locator(".ui-cover-photo");
    await expect(head).toHaveAttribute("data-cover", /^design:/);
    await section(page).getByRole("button", { name: "Choose a design" }).click();
    await expect(picker(page)).toBeVisible();
    await expect(picker(page).getByRole("radio")).toHaveCount(26);
    // No sideways scroll at any width, and every tile is a usable target.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const tile = picker(page).getByRole("radio", { name: "Sunset huck" });
    const box = await tile.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(43);
    // Keyboard: the arrows move between tiles, Enter picks.
    await tile.focus();
    await page.keyboard.press("ArrowRight");
    await expect(picker(page).getByRole("radio", { name: "Night game" })).toBeFocused();
    expect(await axeViolations(page)).toEqual([]);
    await page.screenshot({ path: `../../review/web/cover-designs/picker_${info.project.name}_${theme}.png` });
    await page.keyboard.press("Enter");
    await expect(picker(page)).toBeHidden();
    await expect(head).toHaveAttribute("data-cover", "design:night-game");
    await expect(head.locator("img")).toHaveAttribute("src", /covers%2Fv1%2Fnight-game\.webp/);
    expect(asked.some((u) => u.includes("covers/v1/night-game.webp"))).toBe(true);
    // The picker's tiles ask for the 600 px thumbnails.
    expect(asked.some((u) => u.includes("covers/v1/golden-hour.thumb.webp"))).toBe(true);
    await section(page).screenshot({ path: `../../review/web/cover-designs/header_${info.project.name}_${theme}.png` });
    // The current design is marked when the picker opens again; Esc closes it without changing anything.
    await section(page).getByRole("button", { name: "Choose a design" }).click();
    await expect(picker(page).getByRole("radio", { name: "Night game" })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(picker(page)).toBeHidden();
    await expect(head).toHaveAttribute("data-cover", "design:night-game");
    await section(page).getByRole("button", { name: "Remove cover" }).click();
    await expect(head).not.toHaveAttribute("data-cover", "design:night-game");
  });
}
