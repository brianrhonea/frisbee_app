import { expect, test } from "@playwright/test";
import { axeViolations, describeViolations, openMember, switchTheme } from "./helpers";

// Post card redesign, slices 1-2: the photo grid and the gallery on the signed-in home feed, at 375, 768
// and 1280 px, light and dark. Needs the world (emulators + API, tests/e2e/world/start.md) with at least one
// post that has photos; it skips when the feed shows none. Not run in the lane that wrote it (no API there).
test.setTimeout(180_000);

const sizes = [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1280, height: 900 },
];

for (const size of sizes) {
  test(`post photo grid and gallery at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openMember(page, "/", "light");
    const grid = page.getByTestId("post-photo-grid").first();
    test.skip((await grid.count()) === 0, "no post with photos in the seeded feed");
    await grid.scrollIntoViewIfNeeded();

    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await page.waitForTimeout(300);
      await grid.screenshot({ path: `../../review/web/postcard-photos/grid_${size.width}_${theme}.png` });
    }

    // No layout jump: the grid keeps its box once the photos are in.
    const before = await grid.boundingBox();
    await page.waitForTimeout(1000);
    expect(await grid.boundingBox()).toEqual(before);

    // Tile 1 opens the gallery; swipe/arrows move; Escape returns focus to the tile.
    const tile = grid.getByRole("button", { name: /^Photo 1 of \d+ from / });
    await tile.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await page.screenshot({ path: `../../review/web/postcard-photos/gallery_${size.width}_${theme}.png` });
    }
    expect(describeViolations(await axeViolations(page))).toEqual([]);
    if ((await dialog.getByRole("button", { name: "Next photo" }).count()) > 0) {
      await page.keyboard.press("ArrowRight");
      await expect(dialog.getByText(/^2 \/ \d+$/)).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(tile).toBeFocused();
  });
}
