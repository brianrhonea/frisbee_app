import { expect, type Page, test } from "@playwright/test";
import { axeViolations, describeViolations, openMember, switchTheme } from "./helpers";

// Signing out with a message that couldn't be sent: the question, staying, then deleting it (emulators only).

/** How many items wait in this browser's outbox. */
const queued = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("stall10-outbox", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("jobs", { keyPath: "id" });
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction("jobs").objectStore("jobs").count();
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
        };
      }),
  );

test("asks before deleting an unsent message, and leaves nothing behind", async ({ page }, info) => {
  const sends: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/v1\/conversations\/[^/]+\/messages$/.test(r.url())) sends.push(r.url());
  });
  await openMember(page, "/messages");
  await page.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: /Cam Lindqvist/ }).click();
  // The API can't take it: it waits to be tried again.
  await page.route("**/v1/conversations/*/messages", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify({ error: { code: "internal", message: "Server trouble." } }) })
      : route.fallback(),
  );
  await page.getByRole("textbox", { name: /^Message / }).fill(`Unsent ${info.project.name}`);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("button", { name: "Waiting to send" })).toBeVisible({ timeout: 20_000 });
  expect(await queued(page)).toBe(1);

  const logOut = async () => {
    await page.locator(".account-menu summary").click();
    await page.getByRole("button", { name: "Log out" }).click();
  };
  const dialog = page.getByRole("dialog", { name: "Sign out and delete unsent messages?" });
  await logOut();
  await expect(dialog).toContainText("You have 1 unsent message. They'll be deleted from this device.");
  await expect(dialog.getByRole("button", { name: "Stay signed in" })).toBeFocused();
  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    expect(describeViolations(await axeViolations(page)), theme).toEqual([]);
    await page.screenshot({ path: `../../review/web/signout-unsent/${info.project.name}-${theme}.png` });
  }

  await dialog.getByRole("button", { name: "Stay signed in" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".account-menu")).toBeVisible();
  expect(await queued(page)).toBe(1);

  await page.keyboard.press("Escape");
  await page.evaluate(() => document.querySelector<HTMLDetailsElement>(".account-menu")!.removeAttribute("open"));
  await logOut();
  await dialog.getByRole("button", { name: "Sign out and delete" }).click();
  await expect(page.locator(".account-menu")).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(() => queued(page)).toBe(0);

  // The API is well again: nothing that was thrown away is sent.
  const before = sends.length;
  await page.unroute("**/v1/conversations/*/messages");
  await page.waitForTimeout(8_000);
  expect(sends.length).toBe(before);
  expect(await queued(page)).toBe(0);
});
