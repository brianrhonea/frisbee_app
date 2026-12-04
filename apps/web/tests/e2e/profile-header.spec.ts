import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// The profile header pieces on the non-production gallery (/dev/ui): the photo viewer and the cover cropper,
// in a real browser (layout, pointer events, canvas, keyboard). Signed-out and synthetic: the signed-in edit
// flow needs the emulators and is covered by component tests.
test.beforeEach(({}, info) => {
  test.skip(!!process.env.E2E_BASE_URL, "the gallery is not served by production builds");
  void info;
});

const section = (page: Page) => page.locator('[data-showcase="profile-header"]');

/** A real PNG made in the page: 2400 x 1200, so a 3:1 crop of it is big enough (no "small" warning). */
async function bigPng(page: Page, width = 2400, height = 1200) {
  const base64 = await page.evaluate(
    ([w, h]) => {
      const c = document.createElement("canvas");
      c.width = w!;
      c.height = h!;
      const ctx = c.getContext("2d")!;
      const g = ctx.createLinearGradient(0, 0, w!, h!);
      g.addColorStop(0, "#d4d4d8");
      g.addColorStop(1, "#52525b");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w!, h!);
      return c.toDataURL("image/png").split(",")[1]!;
    },
    [width, height],
  );
  return { name: "cover.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
}

test("the cover is 3:1 and at most 220px tall", async ({ page }) => {
  await open(page, "/dev/ui");
  const box = await section(page).locator(".ui-cover-photo").boundingBox();
  expect(box!.height).toBeLessThanOrEqual(220.5);
  if (box!.width <= 660) expect(box!.width / box!.height).toBeCloseTo(3, 0);
});

test("the stats card sits to the right of the name on wide screens and under it on narrow ones", async ({ page }) => {
  await open(page, "/dev/ui");
  const name = await section(page).getByRole("heading", { name: "Jamie Carter" }).boundingBox();
  const stats = await section(page).getByRole("list", { name: "Profile stats" }).boundingBox();
  const width = page.viewportSize()!.width;
  if (width >= 1024) expect(stats!.x).toBeGreaterThan(name!.x + 100);
  if (width <= 375) expect(stats!.y).toBeGreaterThanOrEqual(name!.y + name!.height - 1);
});

test("the avatar overlaps the cover by about half its height", async ({ page }) => {
  await open(page, "/dev/ui");
  const cover = await section(page).locator(".ui-cover-photo").boundingBox();
  const avatar = await section(page).locator(".profile-avatar img").boundingBox();
  const overlap = cover!.y + cover!.height - avatar!.y;
  expect(overlap / avatar!.height).toBeGreaterThan(0.4);
  expect(overlap / avatar!.height).toBeLessThan(0.6);
});

test("the photo viewer opens, zooms, closes on Esc and returns focus to the avatar", async ({ page }) => {
  await open(page, "/dev/ui");
  const avatar = section(page).getByRole("button", { name: "View profile photo of Jamie Carter" });
  await avatar.focus();
  await avatar.press("Enter");
  const viewer = page.getByRole("dialog", { name: "Profile photo of Jamie Carter" });
  await expect(viewer).toBeVisible();
  await expect(viewer.getByRole("button", { name: "Close" })).toBeFocused();
  await viewer.getByRole("button", { name: "Zoom in" }).click();
  await expect(viewer.getByText("150%")).toBeVisible();
  // A double click resets a zoomed photo, and zooms a fitted one.
  await viewer.getByRole("img", { name: "Profile photo of Jamie Carter" }).dblclick();
  await expect(viewer.getByText("100%")).toBeVisible();
  await viewer.getByRole("img", { name: "Profile photo of Jamie Carter" }).dblclick();
  await expect(viewer.getByText("250%")).toBeVisible();
  // Focus stays inside the dialog.
  for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("dialog"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expect(avatar).toBeFocused();
});

test("the photo viewer closes on a click on the backdrop", async ({ page }) => {
  await open(page, "/dev/ui");
  await section(page).getByRole("button", { name: "View profile photo of Jamie Carter" }).click();
  const viewer = page.getByRole("dialog", { name: "Profile photo of Jamie Carter" });
  await expect(viewer).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(viewer).toBeHidden();
});

test("the cover cropper: frame, guide, keyboard zoom, Apply gives a 1500 x 500 JPEG", async ({ page }) => {
  await open(page, "/dev/ui");
  await section(page).getByTestId("cover-file").setInputFiles(await bigPng(page));
  const dialog = page.getByRole("dialog", { name: "Crop cover photo" });
  await expect(dialog).toBeVisible();
  const frame = dialog.getByTestId("crop-frame");
  await expect(frame).toBeVisible();
  const box = await frame.boundingBox();
  expect(box!.width / box!.height).toBeCloseTo(3, 1);
  await expect(dialog.getByText("Desktop shows this strip")).toBeVisible();
  await expect(dialog.getByText("This photo is small and may look blurry")).toHaveCount(0);
  await frame.focus();
  await page.keyboard.press("+");
  await expect(dialog.getByRole("slider", { name: "Zoom" })).not.toHaveValue("1");
  await page.keyboard.press("ArrowLeft");
  // Drag to reposition.
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2 + 40, box!.y + box!.height / 2 + 10, { steps: 4 });
  await page.mouse.up();
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
  await expect(section(page).getByTestId("crop-result")).toHaveText("image/jpeg 1500x500");
});

test("the cover cropper warns about a small photo and Cancel changes nothing", async ({ page }) => {
  await open(page, "/dev/ui");
  await section(page).getByTestId("cover-file").setInputFiles(await bigPng(page, 600, 400));
  const dialog = page.getByRole("dialog", { name: "Crop cover photo" });
  await expect(dialog.getByText("This photo is small and may look blurry")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(section(page).getByTestId("crop-result")).toHaveText("");
});
