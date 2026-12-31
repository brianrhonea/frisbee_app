import { expect, test, type Page } from "@playwright/test";

// Light and Dark only: the first visit resolves once from the system setting and saves it; after that
// only the saved choice counts. Runs on a public page (no sign-in needed).
const key = "stall10.theme";
const saved = (page: Page) => page.evaluate((k) => localStorage.getItem(k), key);
const shown = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

test.describe("first visit, system dark", () => {
  test.use({ colorScheme: "dark" });
  test("is dark and saved, and a later system change does nothing", async ({ page }) => {
    await page.goto("/learn");
    expect(await shown(page)).toBe("dark");
    expect(await saved(page)).toBe("dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForTimeout(200);
    expect(await shown(page)).toBe("dark");
    await page.reload();
    expect(await shown(page)).toBe("dark");
    expect(await saved(page)).toBe("dark");
  });
});

test.describe("first visit, system light", () => {
  test.use({ colorScheme: "light" });
  test("is light and saved", async ({ page }) => {
    await page.goto("/learn");
    expect(await shown(page)).toBe("light");
    expect(await saved(page)).toBe("light");
  });

  test("a saved legacy 'system' value is migrated before paint", async ({ page }) => {
    await page.addInitScript((k) => {
      if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem(k, "system");
      }
    }, key);
    await page.goto("/learn");
    expect(await shown(page)).toBe("light");
    expect(await saved(page)).toBe("light");
  });
});

test("the toggle flips with the keyboard and the choice survives a reload", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "one project is enough");
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/learn");
  const toggle = page.getByRole("button", { name: "Switch to dark theme" });
  await expect(toggle).toBeVisible();
  await toggle.focus();
  await page.keyboard.press("Enter");
  expect(await shown(page)).toBe("dark");
  await expect(page.getByRole("button", { name: "Switch to light theme" })).toBeVisible();
  await page.keyboard.press("Space");
  expect(await shown(page)).toBe("light");
  await page.keyboard.press("Enter");
  await page.reload();
  expect(await shown(page)).toBe("dark");
  expect(await saved(page)).toBe("dark");
});
