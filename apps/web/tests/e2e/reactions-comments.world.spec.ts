import { expect, test } from "@playwright/test";
import { axeViolations, describeViolations, openMember } from "./helpers";

// Web 0.98.0 (signed in, synthetic world): comments open in a sheet (phone) or a centred dialog (wider) on Home, a click on
// a post card opens the post, and on a touch screen holding Like and sliding onto an emoji reacts with it (LinkedIn style).
// Needs the API (apps/web/tests/e2e/world/start.md). Each test leaves the world as it found it.
test.setTimeout(100_000);

const pickup = "Looking for a pickup game on Sunday";
const shots = "review/reactions-comments";

/** Cam's seeded post, on Home (where it is suggested to Ada). */
async function openHome(page: import("@playwright/test").Page) {
  await openMember(page, "/");
  const card = page.locator(".feed-suggested", { hasText: pickup }).locator("article").first();
  await expect(card).toBeVisible();
  return card;
}

test("Comments: the Comment button opens a sheet on a phone and a centred dialog on a wide screen, and you can write, reply and delete", async ({ page }) => {
  const width = page.viewportSize()!.width;
  const phone = width < 600;
  const card = await openHome(page);
  const comment = card.getByRole("button", { name: "Comment", exact: true });
  await expect(comment).toHaveAttribute("aria-haspopup", "dialog");
  await comment.click();
  const dialog = page.getByRole("dialog", { name: "Comments" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog.getByRole("heading", { name: "Comments" })).toBeVisible();
  // Nothing opened inline in the card, and the card did not navigate.
  await expect(card.locator(".comments")).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe("/");

  // Sheet or dialog: the box of the dialog against the window.
  const sheet = dialog.locator(".comments-sheet-card");
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  const vh = page.viewportSize()!.height;
  if (phone) {
    expect(box.x).toBeLessThanOrEqual(1);
    expect(box.width).toBeGreaterThanOrEqual(width - 2);
    expect(box.y + box.height).toBeGreaterThanOrEqual(vh - 2); // on the bottom edge
  } else {
    expect(box.width).toBeLessThanOrEqual(561);
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(2); // centred
    expect(box.y + box.height).toBeLessThan(vh); // floating, not on the edge
  }
  await expect(dialog.getByText("No comments yet. Start the conversation.")).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${shots}/after-sheet-empty-${width}.png` });

  // An axe scan of the open dialog.
  expect(describeViolations(await axeViolations(page))).toEqual([]);

  // Write one: it appears, the box clears, and the card's count catches up when the dialog closes.
  const text = `Sheet test ${Date.now()}`;
  const box1 = dialog.getByRole("textbox", { name: "Write a comment" });
  await box1.fill(text);
  await dialog.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(dialog.getByText(text)).toBeVisible({ timeout: 20_000 });
  await expect(box1).toHaveValue("");

  // Reply: the "Replying to" bar names who, then goes away once sent.
  await dialog.getByRole("button", { name: "Reply", exact: true }).first().click();
  await expect(dialog.getByRole("status").filter({ hasText: "Replying to" })).toBeVisible();
  const replyText = `Reply test ${Date.now()}`;
  await dialog.getByRole("textbox", { name: /^Reply to/ }).fill(replyText);
  await dialog.getByRole("button", { name: "Reply", exact: true }).last().click();
  await expect(dialog.getByText(replyText)).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByText(/Replying to/)).toHaveCount(0);
  await page.screenshot({ path: `${shots}/after-sheet-thread-${width}.png` });

  // Focus stays inside: Tab through more controls than there are and never leave the dialog.
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("dialog[open]"))).toBe(true);
  }

  // Escape closes it, focus returns to the Comment button, and the count says 2 comments.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(comment).toBeFocused();
  await expect(card.getByRole("button", { name: "2 comments" })).toBeVisible({ timeout: 20_000 });

  // The count opens it too; delete both (the reply first), so the world is as it was. The backdrop closes it.
  await card.getByRole("button", { name: "2 comments" }).click();
  await expect(dialog).toBeVisible();
  for (let left = 2; left > 0; left--) {
    await expect(dialog.getByRole("button", { name: "Delete", exact: true })).toHaveCount(left, { timeout: 20_000 });
    await dialog.getByRole("button", { name: "Delete", exact: true }).last().click();
    await page.getByRole("dialog", { name: "Are you sure?" }).getByRole("button", { name: "Delete" }).click();
  }
  await expect(dialog.getByText("No comments yet. Start the conversation.")).toBeVisible({ timeout: 20_000 });
  await page.mouse.click(5, 5); // the backdrop (a corner nothing else covers)
  await expect(dialog).toBeHidden();
  await expect(card.getByRole("button", { name: /comments?$/ })).toHaveCount(0, { timeout: 20_000 });
});

test("Post card: a click anywhere that is not a control opens the post, a control does not", async ({ page, context }) => {
  const card = await openHome(page);
  const href = await card.locator('a[href^="/posts/"]').first().getAttribute("href");
  // A control: the options menu opens, the page stays.
  await card.getByLabel("Post options").click();
  expect(new URL(page.url()).pathname).toBe("/");
  await card.getByLabel("Post options").click(); // closed again
  // Dragging across the text selects it and does not open the post (a mouse; a touch screen selects by long press).
  if (page.viewportSize()!.width >= 600) {
    const body = card.locator(".post-body").first();
    const bb = (await body.boundingBox())!;
    await page.mouse.move(bb.x + 2, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.getSelection()?.toString().length ?? 0)).toBeGreaterThan(0);
    expect(new URL(page.url()).pathname).toBe("/");
  }

  const again = page.locator(".feed-suggested", { hasText: pickup }).locator("article").first();
  // Ctrl click opens a new tab (a middle click does too) and leaves this page.
  const popup = context.waitForEvent("page");
  await again.locator(".post-body").click({ modifiers: ["Control"], position: { x: 6, y: 6 } });
  const tab = await popup;
  expect(new URL(tab.url()).pathname + new URL(tab.url()).search).toContain(href!);
  await tab.close();
  expect(new URL(page.url()).pathname).toBe("/");

  // A plain click on the text opens the post page.
  // (The dev server compiles the post page on its first visit: do not wait for the navigation inside the click.)
  await again.locator(".post-body").click({ position: { x: 6, y: 6 }, noWaitAfter: true });
  await expect(page).toHaveURL(new RegExp(`${href}$`), { timeout: 80_000 });
  await expect(page.locator("article").filter({ hasText: pickup }).first()).toBeVisible({ timeout: 20_000 });
});

test("Reactions on touch: hold Like, slide onto an emoji and lift to react; lifting off the bar closes it, lifting without sliding leaves it open to tap", async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 600, "touch screens only (the phone project has touch)");
  const card = await openHome(page);
  const like = card.getByRole("button", { name: "Like", exact: true });
  await expect(like).toBeEnabled();
  await like.scrollIntoViewIfNeeded();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x!, y: y! }] });
  const center = async (loc: import("@playwright/test").Locator) => {
    const b = (await loc.boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const menu = page.getByRole("menu", { name: "Choose a reaction" });

  // 1. Hold, slide onto Fire (highlighted), lift: reacts with Fire, and sends exactly one /reaction request.
  const reactionWrites: string[] = [];
  page.on("request", (r) => {
    if (/\/v1\/posts\/[^/]+\/reaction$/.test(new URL(r.url()).pathname) && r.method() !== "GET" && r.method() !== "OPTIONS") reactionWrites.push(r.method());
  });
  let from = await center(like);
  await touch("touchStart", from.x, from.y);
  await page.waitForTimeout(700);
  await expect(menu).toBeVisible();
  const fire = menu.getByRole("menuitemradio", { name: "Fire" });
  const f = await center(fire);
  await touch("touchMove", (from.x + f.x) / 2, (from.y + f.y) / 2);
  await touch("touchMove", f.x, f.y);
  await expect(fire).toHaveClass(/\bhot\b/);
  await expect(menu.locator(".hot")).toHaveCount(1);
  await page.screenshot({ path: `${shots}/after-drag-hot-${page.viewportSize()!.width}.png` });
  const put = page.waitForResponse((r) => r.request().method() === "PUT" && /\/v1\/posts\/[^/]+\/reaction$/.test(new URL(r.url()).pathname) && r.ok());
  await touch("touchEnd");
  await put;
  await expect(menu).toBeHidden();
  const mine = card.getByRole("button", { name: "Reaction: Fire" });
  await expect(mine).toHaveAttribute("aria-pressed", "true");
  expect(new URL(page.url()).pathname).toBe("/"); // the lift did not open the post
  await page.waitForTimeout(1500);
  expect(reactionWrites).toEqual(["PUT"]); // one hold, slide and lift: one request
  reactionWrites.length = 0;

  // 2. Hold again, lift on the Fire you have: it is removed.
  from = await center(mine);
  await touch("touchStart", from.x, from.y);
  await page.waitForTimeout(700);
  await expect(menu).toBeVisible();
  const f2 = await center(menu.getByRole("menuitemradio", { name: /^Fire/ }));
  await touch("touchMove", f2.x, f2.y);
  const del = page.waitForResponse((r) => r.request().method() === "DELETE" && /\/v1\/posts\/[^/]+\/reaction$/.test(new URL(r.url()).pathname) && r.ok());
  await touch("touchEnd");
  await del;
  await expect(card.getByRole("button", { name: "Like", exact: true })).toHaveAttribute("aria-pressed", "false");

  // 3. Hold, slide onto an emoji, then away from the picker and lift: closes, nothing written.
  let wrote = false;
  page.on("request", (r) => {
    if (/\/reaction$/.test(r.url()) && r.method() !== "GET") wrote = true;
  });
  from = await center(like);
  await touch("touchStart", from.x, from.y);
  await page.waitForTimeout(700);
  await expect(menu).toBeVisible();
  const h = await center(menu.getByRole("menuitemradio", { name: "Haha" }));
  await touch("touchMove", h.x, h.y);
  await expect(menu.getByRole("menuitemradio", { name: "Haha" })).toHaveClass(/\bhot\b/);
  await touch("touchMove", h.x, h.y + 220); // off the picker, down the page
  await expect(menu.locator(".hot")).toHaveCount(0);
  await touch("touchEnd");
  await expect(menu).toBeHidden();
  await page.waitForTimeout(500);
  expect(wrote).toBe(false);
  await expect(card.getByRole("button", { name: "Like", exact: true })).toHaveAttribute("aria-pressed", "false");

  // 4. Hold and lift without sliding: the picker stays open (no drag needed), nothing is written, and a tap on an emoji reacts.
  from = await center(like);
  await touch("touchStart", from.x, from.y);
  await page.waitForTimeout(700);
  await expect(menu).toBeVisible();
  await touch("touchEnd");
  await page.waitForTimeout(400);
  await expect(menu).toBeVisible();
  expect(wrote).toBe(false);
  const tapPut = page.waitForResponse((r) => r.request().method() === "PUT" && /\/v1\/posts\/[^/]+\/reaction$/.test(new URL(r.url()).pathname) && r.ok());
  await menu.getByRole("menuitemradio", { name: "Clap" }).tap();
  await tapPut;
  await expect(menu).toBeHidden();
  await expect(card.getByRole("button", { name: "Reaction: Clap" })).toHaveAttribute("aria-pressed", "true");
  // Take it back (a click on the button), so the world is as it was.
  const tapDel = page.waitForResponse((r) => r.request().method() === "DELETE" && /\/v1\/posts\/[^/]+\/reaction$/.test(new URL(r.url()).pathname) && r.ok());
  await card.getByRole("button", { name: "Reaction: Clap" }).tap();
  await tapDel;
  wrote = false;
  // ...and a tap outside closes a picker left open.
  from = await center(like);
  await touch("touchStart", from.x, from.y);
  await page.waitForTimeout(700);
  await touch("touchEnd");
  await expect(menu).toBeVisible();
  await page.mouse.click(5, 300);
  await expect(menu).toBeHidden();
  expect(wrote).toBe(false);

  // 5. A scroll that starts on the button before the hold still scrolls the page, and opens no picker.
  const y0 = await page.evaluate(() => window.scrollY);
  from = await center(like);
  await touch("touchStart", from.x, from.y);
  for (let i = 1; i <= 8; i++) await touch("touchMove", from.x, from.y - i * 25);
  await touch("touchEnd");
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(y0);
  await expect(menu).toBeHidden();
  expect(wrote).toBe(false);
});

test("Team post on Home: a member's Comment opens the team thread in the sheet or dialog (no Reply or Edit), and writing and deleting work", async ({ page }) => {
  const width = page.viewportSize()!.width;
  await openMember(page, "/");
  const card = page.locator("article.post-team", { hasText: "Practice moves to the north field" }).first();
  await expect(card).toBeVisible();
  const button = card.getByRole("button", { name: "Comment", exact: true });
  await expect(button).toHaveAttribute("aria-haspopup", "dialog");
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Comments" });
  await expect(dialog).toBeVisible();
  await expect(card.locator(":scope > .comments")).toHaveCount(0); // not inline
  const sheet = dialog.locator(".comments-sheet-card");
  const box = (await sheet.boundingBox())!;
  if (width < 600) expect(box.y + box.height).toBeGreaterThanOrEqual(page.viewportSize()!.height - 2);
  else expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(2);
  await expect(dialog.getByText("No comments yet.")).toBeVisible({ timeout: 20_000 });
  expect(describeViolations(await axeViolations(page))).toEqual([]);
  await page.screenshot({ path: `${shots}/after-team-sheet-${width}.png` });

  const text = `Team sheet ${Date.now()}`;
  await dialog.getByRole("textbox", { name: "Write a comment" }).fill(text);
  await dialog.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(dialog.getByText(text)).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByRole("button", { name: "Reply" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog", { name: "Are you sure?" }).getByRole("button", { name: "Delete" }).click();
  await expect(dialog.getByText("No comments yet.")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
});
