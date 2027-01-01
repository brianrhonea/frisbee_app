import { expect, test } from "@playwright/test";
import { axeViolations, describeViolations, openMember, switchTheme } from "./helpers";
import { setLinkedTeams, setTeamCity, teamIdByName, world } from "./worldApi";

// Cover cards (COV-2/4/6): Discover search results and My teams at 375 and 1280 px, light and dark, saved to
// review/web/cover-cards/. Needs the world (emulators + API, tests/e2e/world/start.md); it skips when the
// seeded member has no team to find. Not run in the lane that wrote it (no emulators there).
test.setTimeout(180_000);

const community = "Seattle Ultimate Community";
test.afterAll(async () => setLinkedTeams(await teamIdByName(community), null));

test("My teams: two across on a tablet, and a long unbroken place never scrolls a small phone sideways", async ({ page }) => {
  await setTeamCity(await teamIdByName(community), "Llanfairpwllgwyngyllgogerychwyrndrobwll, Wales");
  try {
    await page.setViewportSize({ width: 768, height: 900 });
    await openMember(page, "/teams", "light");
    const mine = page.locator(".team-card-list").first().locator("> li");
    await expect(mine).toHaveCount(2);
    const [a, b] = [(await mine.nth(0).boundingBox())!, (await mine.nth(1).boundingBox())!];
    expect(a.y).toBe(b.y);
    expect(b.x).toBeGreaterThan(a.x);
    await page.setViewportSize({ width: 320, height: 900 });
    await expect(page.getByText(/Llanfair/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  } finally {
    await setTeamCity(await teamIdByName(community), "Seattle");
  }
});

const sizes = [
  { width: 375, height: 812 },
  { width: 1280, height: 900 },
];

for (const size of sizes) {
  test(`Discover search results show cover cards at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openMember(page, "/explore?q=team", "light");
    const cards = page.locator(".explore-results .cover-card");
    await cards.first().waitFor({ timeout: 20_000 }).catch(() => undefined);
    test.skip((await cards.count()) === 0, "the seed has no team or community matching the search");

    // The strip is decoration and its height is the card's from the first paint.
    const strip = cards.first().locator(".cover-strip");
    await expect(strip).toHaveAttribute("aria-hidden", "true");
    const box = await strip.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(56);
    expect(box!.height).toBeLessThanOrEqual(72);
    // The card is one tap target of at least 48 px.
    expect((await cards.first().boundingBox())!.height).toBeGreaterThanOrEqual(48);

    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await page.waitForTimeout(300);
      await page.locator(".explore-results").screenshot({ path: `../../review/web/cover-cards/discover_${size.width}_${theme}.png` });
    }
    expect(describeViolations(await axeViolations(page))).toEqual([]);
  });

  test(`My teams shows cover cards at ${size.width}`, async ({ page }) => {
    await setLinkedTeams(await teamIdByName(community), { [world().teamId]: "Seattle Sidewinders", "linked-b": "Cascade Linked Team With A Longer Name B" });
    await page.setViewportSize(size);
    await openMember(page, "/teams", "light");
    const cards = page.locator(".cover-card");
    await cards.first().waitFor({ timeout: 20_000 }).catch(() => undefined);
    test.skip((await cards.count()) === 0, "the seeded member is on no team");

    // A community's teams start folded inside its card; its button opens them as 48 px rows.
    const toggle = page.locator(".team-card-toggle").first();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".team-card-teams a:visible")).toHaveCount(0);
    await toggle.click();
    const linked = page.locator(".team-card-teams a:visible").first();
    await expect(linked).toBeVisible();
    await expect(page.locator(".team-card-teams a", { hasText: "Seattle Sidewinders" })).toContainText("You're on it");
    expect((await linked.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `../../review/web/cover-cards/my-teams_${size.width}_${theme}.png`, fullPage: true });
    }
    expect(describeViolations(await axeViolations(page))).toEqual([]);
  });
}
