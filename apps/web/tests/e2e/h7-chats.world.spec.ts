import { expect, test } from "@playwright/test";
import { openMember } from "./helpers";
import { world } from "./worldApi";

// H7 Chats (signed in, synthetic world): All, Teams, Direct and Unread filters over the inbox.
test("Chats: filters show team chats, direct messages or only what is unread", async ({ page }) => {
  await openMember(page, "/messages");
  const filters = page.getByRole("radiogroup", { name: "Show" });
  await expect(filters).toBeVisible();
  const teams = page.getByRole("list", { name: "Team chats" });
  await expect(teams.getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("link", { name: /Ben Okafor/ })).toBeVisible();

  await filters.getByText("Teams").click();
  await expect(page.getByRole("link", { name: /Ben Okafor/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Seattle Sidewinders/ }).first()).toBeVisible();

  await filters.getByText("Direct").click();
  await expect(page.getByRole("link", { name: /Ben Okafor/ })).toBeVisible();
  await expect(teams).toHaveCount(0);

  // Ben's thread (2 unread) is unread, so Unread lists it and not a read team chat.
  await filters.getByText(/^Unread/).click();
  await expect(page.getByRole("link", { name: /Ben Okafor/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: /Capitol Hill Pickup Crew/ })).toHaveCount(0);
});

// Owner feedback 2026-11-28: on a phone the open chat sat below the list (scroll down to find it).
// Phones now show the list or the open chat with a way back; wider screens keep both side by side.
test("Chats on a phone: the list, then the chat alone with a way back", async ({ page }) => {
  const phone = page.viewportSize()!.width < 860;
  await openMember(page, "/messages");
  const list = page.getByRole("navigation", { name: "Conversations" });
  await expect(list).toBeVisible();
  await list.getByRole("link", { name: /Ben Okafor/ }).click();
  await expect(page.getByRole("textbox").last()).toBeVisible();
  const back = page.getByRole("button", { name: "‹ Chats" });
  if (!phone) {
    await expect(list).toBeVisible();
    await expect(back).toBeHidden();
    return;
  }
  await expect(list).toBeHidden();
  // The open chat starts on screen, not below a list.
  const box = (await page.locator(".messages .hub-detail").boundingBox())!;
  expect(box.y).toBeLessThan(page.viewportSize()!.height / 2);
  await back.click();
  await expect(list).toBeVisible();
  await expect(back).toBeHidden();
});

test("Team chat on a phone: the rooms, then the room alone with a way back", async ({ page }) => {
  const phone = page.viewportSize()!.width < 860;
  await openMember(page, `/teams/${world().teamId}/chat`);
  const rooms = page.getByRole("navigation", { name: "Rooms" });
  await expect(rooms).toBeVisible();
  const thread = page.locator(".chat-split .hub-detail");
  // Wide screens open the first room beside the list; phones wait for a pick.
  if (phone) await expect(thread).toBeHidden();
  else await expect(thread).toBeVisible();
  await rooms.getByRole("link", { name: /General/ }).click();
  await expect(page.getByText("Who has a spare disc for Tuesday?")).toBeVisible();
  const back = page.getByRole("button", { name: "‹ Rooms" });
  if (!phone) {
    await expect(rooms).toBeVisible();
    await expect(back).toBeHidden();
    return;
  }
  await expect(rooms).toBeHidden();
  await back.click();
  await expect(rooms).toBeVisible();
  await expect(thread).toBeHidden();
});
