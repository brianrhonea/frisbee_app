import { expect, test } from "@playwright/test";
import { openMember } from "./helpers";

// Sending in a direct conversation: instant, the box keeps focus, ticks in the bubble, a refusal, and the header on a phone.
const shots = "../../review/web/chat-send";
// Cam's thread, not Ben's: h7-chats needs Ben's to stay unread for the next width.

test("sends at once, keeps the keyboard's box focused, and marks a refusal", async ({ page }, info) => {
  await openMember(page, "/messages");
  await page.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: /Cam Lindqvist/ }).click();
  const box = page.getByRole("textbox", { name: /^Message / });
  const send = page.getByRole("button", { name: "Send", exact: true });
  const press = () => (info.project.use.hasTouch ? send.tap() : send.click());
  const options = page.getByRole("button", { name: "Conversation options" });
  await options.click();
  await expect(page.getByRole("menuitemcheckbox", { name: "Send read receipts" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Escape closed the menu, not the conversation.
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(box).toBeVisible();

  const stamp = `Instant ${info.project.name} ${Date.now()}`;
  await box.fill(stamp);
  await press();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("");
  const row = page.locator(".thread-body .message", { hasText: stamp });
  await expect(row).toHaveCount(1);
  await expect(row.getByRole("img", { name: /^(Sent|Delivered|Read)$/ })).toBeVisible({ timeout: 20_000 });

  // The grey tick is drawn in the time's colour, light on an own bubble.
  const colour = (selector: string) => row.locator(selector).evaluate((e) => getComputedStyle(e).color);
  expect(await colour(".msg-status")).toBe(await colour(".message-stamp"));

  await box.fill(`${stamp} enter`);
  await box.press("Enter");
  await expect(box).toBeFocused();
  await expect(page.locator(".thread-body .message", { hasText: `${stamp} enter` }).getByRole("img", { name: /^(Sent|Delivered|Read)$/ })).toBeVisible({ timeout: 20_000 });

  // The API turns this one down.
  await page.route("**/v1/conversations/*/messages", (route) =>
    route.fulfill({ status: 400, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify({ error: { code: "invalid_argument", message: "Choose different words." } }) }),
  );
  await box.fill("Refused one");
  await press();
  const retry = page.getByRole("button", { name: "Failed to send. Try again" });
  await expect(retry).toBeVisible({ timeout: 20_000 });
  if (info.project.use.hasTouch) {
    const size = (await retry.boundingBox())!;
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
    // The mark drawn inside the tap area is small.
    expect((await retry.locator(".send-failed-mark").boundingBox())!.width).toBeLessThanOrEqual(24);
  }

  // Nothing wider than the screen, the header included.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const head = page.locator(".thread");
  expect(await head.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);

  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.screenshot({ path: `${shots}/${info.project.name}-${theme}.png` });
  }
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(retry).toHaveCount(0);
});
