import { expect, test, type Locator, type Page } from "@playwright/test";
import { openMember } from "./helpers";

// QA (RX1, CS1) on top of reactions-comments.world.spec.ts: clicks inside the sheet never reach the card, Escape closes a picker
// left open by a hold, a quick tap is one request, and the mouse and keyboard paths are unchanged. Synthetic world, emulators only.
test.setTimeout(100_000);
const pickup = "Looking for a pickup game on Sunday";

async function openHome(page: Page) {
  await openMember(page, "/");
  const card = page.locator(".feed-suggested", { hasText: pickup }).locator("article").first();
  await expect(card).toBeVisible();
  return card;
}
const reactionWrites = (page: Page) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (/\/v1\/posts\/[^/]+\/reaction$/.test(new URL(r.url()).pathname) && r.method() !== "GET" && r.method() !== "OPTIONS") seen.push(r.method());
  });
  return seen;
};
const center = async (loc: Locator) => {
  const b = (await loc.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test("Sheet: clicks on its text, header, empty state and composer never open the post behind it", async ({ page }) => {
  const card = await openHome(page);
  await card.getByRole("button", { name: "Comment", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Comments" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("No comments yet. Start the conversation.")).toBeVisible({ timeout: 20_000 });
  const sheetCard = dialog.locator(".comments-sheet-card");
  for (const target of [dialog.getByRole("heading", { name: "Comments" }), dialog.getByText("No comments yet. Start the conversation."), dialog.getByRole("textbox", { name: "Write a comment" })]) {
    await target.click({ noWaitAfter: true });
    await page.waitForTimeout(400);
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(dialog).toBeVisible();
  }
  // A click on the sheet's own padding (its card, not a control) neither navigates nor closes it.
  const b = (await sheetCard.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + 6);
  await page.waitForTimeout(400);
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(dialog).toBeVisible();
  // The backdrop closes it and the card behind does not navigate either.
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
  await page.waitForTimeout(500);
  expect(new URL(page.url()).pathname).toBe("/");
});

test("Touch: a hold lifted without sliding stays open; Escape closes it with no request; a quick tap is exactly one request each way", async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 600, "touch screens only");
  const card = await openHome(page);
  const like = card.getByRole("button", { name: "Like", exact: true });
  await like.scrollIntoViewIfNeeded();
  const writes = reactionWrites(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchEnd", x?: number, y?: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x!, y: y! }] });
  const menu = page.getByRole("menu", { name: "Choose a reaction" });

  const p = await center(like);
  await touch("touchStart", p.x, p.y);
  await page.waitForTimeout(700);
  await expect(menu).toBeVisible();
  await touch("touchEnd");
  await page.waitForTimeout(600);
  await expect(menu).toBeVisible(); // hybrid: still open
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.waitForTimeout(500);
  expect(writes).toEqual([]);
  expect(new URL(page.url()).pathname).toBe("/");

  // A quick tap: one PUT; the next quick tap takes it back: one DELETE.
  const put = page.waitForResponse((r) => r.request().method() === "PUT" && /\/reaction$/.test(r.url()) && r.ok());
  await like.tap();
  await put;
  await expect(card.getByRole("button", { name: "Reaction: Like" })).toHaveAttribute("aria-pressed", "true");
  await expect(menu).toBeHidden();
  const del = page.waitForResponse((r) => r.request().method() === "DELETE" && /\/reaction$/.test(r.url()) && r.ok());
  await card.getByRole("button", { name: "Reaction: Like" }).tap();
  await del;
  await page.waitForTimeout(1500);
  expect(writes).toEqual(["PUT", "DELETE"]);
  await expect(card.getByRole("button", { name: "Like", exact: true })).toHaveAttribute("aria-pressed", "false");
});

test("Mouse and keyboard (unchanged): hover opens the picker, a click on an emoji reacts once; ArrowDown and Enter work", async ({ page }) => {
  test.skip(page.viewportSize()!.width < 1024, "the mouse path is for the wide screen");
  const card = await openHome(page);
  const like = card.getByRole("button", { name: "Like", exact: true });
  await like.scrollIntoViewIfNeeded();
  const writes = reactionWrites(page);
  const menu = page.getByRole("menu", { name: "Choose a reaction" });
  await like.hover();
  await page.waitForTimeout(150);
  await expect(menu).toBeHidden(); // not before 400 ms
  await expect(menu).toBeVisible({ timeout: 2000 });
  const put = page.waitForResponse((r) => r.request().method() === "PUT" && /\/reaction$/.test(r.url()) && r.ok());
  await menu.getByRole("menuitemradio", { name: "Wow" }).click();
  await put;
  await expect(card.getByRole("button", { name: "Reaction: Wow" })).toHaveAttribute("aria-pressed", "true");
  expect(new URL(page.url()).pathname).toBe("/");
  // Keyboard: ArrowDown opens it focused, Enter on the current one removes it.
  const mine = card.getByRole("button", { name: "Reaction: Wow" });
  await mine.focus();
  await page.keyboard.press("ArrowDown");
  await expect(menu).toBeVisible();
  const del = page.waitForResponse((r) => r.request().method() === "DELETE" && /\/reaction$/.test(r.url()) && r.ok());
  await page.keyboard.press("Enter"); // focus starts on the current reaction
  await del;
  await expect(card.getByRole("button", { name: "Like", exact: true })).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(1000);
  expect(writes).toEqual(["PUT", "DELETE"]);
});
