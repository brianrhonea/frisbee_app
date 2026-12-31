import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { axeViolations, describeViolations, openMember, switchTheme } from "./helpers";

// Post card redesign, slices 3-4: the floating player card on Home and the team card on a team page, at 375,
// 768 and 1280 px, light and dark. Needs the world (emulators + API, tests/e2e/world/start.md). Pictures land
// in review/web/postcard-cards/. Not run in the lane that wrote it (no emulators there).
test.setTimeout(180_000);

const teamId = () => (JSON.parse(readFileSync("review/web/.auth/world.json", "utf8")) as { teamId: string }).teamId;
const sizes = [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1280, height: 900 },
];

for (const size of sizes) {
  test(`player card on Home at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openMember(page, "/", "light");
    const card = page.locator("article.post-float").first();
    test.skip((await card.count()) === 0, "no player post in the seeded feed");
    await card.scrollIntoViewIfNeeded();
    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `../../review/web/postcard-cards/home_${size.width}_${theme}.png` });
      // Floating: a shadow in light, none in dark (the lighter surface step is the elevation).
      const shadow = await card.evaluate((el) => getComputedStyle(el).boxShadow);
      if (theme === "dark") expect(shadow).toBe("none");
      else expect(shadow).not.toBe("none");
    }
    // The side margin on a phone is the 16 px page margin (web 0.96.1 removed the 12 px card margin: "Phone cards keep the 16 px page margin on both platforms"), and nothing scrolls sideways.
    if (size.width === 375) {
      const box = await card.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(15);
      expect(box!.x).toBeLessThanOrEqual(17);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // "…more" shows only where the text is cut, and opens the post page.
    const more = card.getByRole("link", { name: /^More of / });
    if ((await more.count()) > 0) {
      await more.click();
      await expect(page).toHaveURL(/\/posts\//);
      await expect(page.locator(".post-float-clamp")).toHaveCount(0);
      await expect(page.getByRole("link", { name: /^More of / })).toHaveCount(0);
    }
    expect(describeViolations(await axeViolations(page))).toEqual([]);
  });

  test(`team card on a team page at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openMember(page, `/teams/${teamId()}`, "light");
    const card = page.locator("article.post-team").first();
    await expect(card).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `../../review/web/postcard-cards/team_${size.width}_${theme}.png` });
    }
    // Where a post has a photo, the hero is 4:5 across the card and its headline reads in capitals.
    const hero = page.getByTestId("team-hero").first();
    if ((await hero.count()) > 0) {
      const box = await hero.boundingBox();
      expect(Math.abs(box!.height / box!.width - 1.25)).toBeLessThan(0.02);
      const headline = hero.locator(".team-headline");
      if ((await headline.count()) > 0) expect(await headline.evaluate((el) => getComputedStyle(el).textTransform)).toBe("uppercase");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(describeViolations(await axeViolations(page))).toEqual([]);
  });
}
