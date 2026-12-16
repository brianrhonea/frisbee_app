import { expect, test } from "@playwright/test";
import { axeViolations, describeViolations, openMember } from "./helpers";

// Reactions (signed in, synthetic world; contract reactions-and-home-feed.md sections 3.1, 3.3 and 8): react from the
// picker and from the keyboard, see it persist on the post's own page, and take it back. Needs the API with the
// reaction routes (apps/web/tests/e2e/world/start.md). The suite leaves no reaction behind, so it can run at both widths.
test.setTimeout(180_000);

const pickup = "Looking for a pickup game on Sunday";

/**
 * Resolves when the API has answered the reaction write (PUT or DELETE …/reaction) with 2xx. The button changes at
 * once (optimistic) and the write goes out behind it, one after another, so a test that ends on the button alone can
 * close the page with the write still unsent or in flight: the server then stores whatever came before (the pick) and
 * never sees the Remove. Register it BEFORE the click that sends the write.
 */
function reactionWritten(page: import("@playwright/test").Page, method: "PUT" | "DELETE") {
  return page.waitForResponse((r) => r.request().method() === method && /\/v1\/posts\/[^/]+\/reaction$/.test(new URL(r.url()).pathname) && r.ok());
}

/** The id of Cam's seeded post, read from its time link on Home (where it is suggested to Ada). */
async function pickupPostId(page: import("@playwright/test").Page) {
  await openMember(page, "/");
  const card = page.locator(".feed-suggested", { hasText: pickup }).locator("article").first();
  await expect(card).toBeVisible();
  const href = await card.locator('a[href^="/posts/"]').first().getAttribute("href");
  return { id: href!.replace("/posts/", ""), card };
}

test("Reactions: pick one from the menu on Home, it persists on the post's page, and Remove takes it back", async ({ page }) => {
  const { id, card } = await pickupPostId(page);
  // Ben's fire is the one reaction there.
  await expect(card.getByRole("button", { name: /1 reaction \(Fire 1\)/ })).toBeVisible();
  const like = card.getByRole("button", { name: "Like", exact: true });
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await expect(like).toBeEnabled();

  // No visible ▾ button: the Like button is a menu button, hovering it for 400 ms opens the picker, and a "More reactions" button (invisible until focused) is the way in for touch screen readers.
  await expect(card.getByRole("button", { name: "More reactions" })).toHaveCount(1);
  await expect(like).toHaveAttribute("aria-haspopup", "menu");
  await like.hover();
  const menu = page.getByRole("menu", { name: "Choose a reaction" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitemradio")).toHaveCount(6);
  // Choices are at least 48 px, and the whole picker sits inside the window (at 320 px too), on either side of the button.
  for (const b of await menu.getByRole("menuitemradio").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
    expect(b.width).toBeGreaterThanOrEqual(48);
    expect(b.height).toBeGreaterThanOrEqual(48);
  }
  const pbox = (await menu.boundingBox())!;
  const vw = page.viewportSize()!.width;
  expect(pbox.x).toBeGreaterThanOrEqual(0);
  expect(pbox.x + pbox.width).toBeLessThanOrEqual(vw);
  expect(pbox.y).toBeGreaterThanOrEqual(0);
  const loved = reactionWritten(page, "PUT");
  await menu.getByRole("menuitemradio", { name: "Love" }).click();
  await loved;
  await expect(menu).toBeHidden();
  const mine = card.getByRole("button", { name: "Reaction: Love" });
  await expect(mine).toHaveAttribute("aria-pressed", "true");
  await expect(mine).toHaveClass(/reaction-tone-love/);
  // The counts line says "You and 1 other" (Ben and me) and opens who reacted.
  await expect(card.getByRole("button", { name: /2 reactions/ })).toContainText("You and 1 other");
  // The action row (contract 8a, owner 2026-12-10: content-sized buttons spread evenly, replacing equal widths): each at
  // least 48 px tall, none overlapping the next, and the gaps between neighbours equal.
  const boxes = await card.locator(".post-footer-row > *").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  expect(boxes.length).toBeGreaterThanOrEqual(2);
  for (const b of boxes) expect(b.height).toBeGreaterThanOrEqual(48);
  const gaps = boxes.slice(1).map((b, i) => b.x - (boxes[i]!.x + boxes[i]!.width));
  for (const g of gaps) {
    expect(g).toBeGreaterThanOrEqual(0);
    expect(Math.abs(g - gaps[0]!)).toBeLessThanOrEqual(2);
  }

  // The post's own page reads it back from the API.
  await openMember(page, `/posts/${id}`);
  const article = page.locator("article").filter({ hasText: pickup }).first();
  const again = article.getByRole("button", { name: "Reaction: Love" });
  await expect(again).toHaveAttribute("aria-pressed", "true");
  await expect(article.getByRole("button", { name: /2 reactions/ })).toBeVisible();

  // Who reacted: Ben (fire) and Ada (love), by tab; Escape closes it.
  await article.getByRole("button", { name: /See who reacted/ }).click();
  const who = page.getByRole("dialog", { name: "Who reacted" });
  await expect(who.getByRole("link", { name: /Ben Okafor/ })).toBeVisible();
  await expect(who.getByRole("link", { name: /Ada/ })).toBeVisible();
  await who.getByRole("tab", { name: /Fire/ }).click();
  await expect(who.getByRole("link", { name: /Ben Okafor/ })).toBeVisible();
  await expect(who.getByRole("link", { name: /Ada/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(who).toBeHidden();

  // A click on the button takes the reaction back.
  const removed = reactionWritten(page, "DELETE");
  await again.click();
  await expect(article.getByRole("button", { name: "Like", exact: true })).toHaveAttribute("aria-pressed", "false");
  await removed;
  await expect(article.getByRole("button", { name: /1 reaction \(Fire 1\)/ })).toBeVisible();
});

test("Reactions: the keyboard opens the picker, arrows move, Enter picks and Escape returns focus; no axe violations", async ({ page }) => {
  const { id } = await pickupPostId(page);
  await openMember(page, `/posts/${id}`);
  const article = page.locator("article").filter({ hasText: pickup }).first();
  const button = article.getByRole("button", { name: "Like", exact: true });
  await expect(button).toBeEnabled();

  await button.focus();
  await page.keyboard.press("ArrowDown");
  const menu = page.getByRole("menu", { name: "Choose a reaction" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitemradio", { name: "Like" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(menu.getByRole("menuitemradio", { name: "Love" })).toBeFocused();

  // Open, with the picker showing: nothing for axe to find.
  expect(describeViolations(await axeViolations(page))).toEqual([]);
  await page.screenshot({ path: `../../review/web/reactions/picker_${page.viewportSize()!.width}.png` });

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(menu.getByRole("menuitemradio", { name: "Fire" })).toBeFocused();
  const picked = reactionWritten(page, "PUT");
  await page.keyboard.press("Enter");
  await picked;
  await expect(menu).toBeHidden();
  const fire = article.getByRole("button", { name: "Reaction: Fire" });
  await expect(fire).toHaveAttribute("aria-pressed", "true");
  await expect(fire).toBeFocused();
  await expect(article.getByRole("button", { name: /2 reactions \(Fire 2\)/ })).toBeVisible();

  // Remove it, so the world is as it was.
  const taken = reactionWritten(page, "DELETE");
  await page.keyboard.press("Space");
  await expect(article.getByRole("button", { name: "Like", exact: true })).toHaveAttribute("aria-pressed", "false");
  await taken;
  await expect(article.getByRole("button", { name: /1 reaction \(Fire 1\)/ })).toBeVisible();
});
