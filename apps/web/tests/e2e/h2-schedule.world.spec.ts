import { expect, test } from "@playwright/test";
import { openMember, shootMember } from "./helpers";
import { world } from "./worldApi";

// H2 Schedule (signed in, synthetic world): List, Week and Month, each showing event cards, and
// the picked day's events under the week strip and the month grid.
test("Schedule: List shows event cards by day, with RSVP states", async ({ page }) => {
  await openMember(page, "/schedule");
  await page.getByRole("tab", { name: "List" }).click();
  const cards = page.locator(".sched-item .ui-event");
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThanOrEqual(3);
  await expect(page.locator(".sched-item", { hasText: "Tuesday practice" })).toContainText("Needs RSVP");
  await expect(page.locator(".sched-item", { hasText: "Thursday throwing" }).first()).toContainText("Repeats");
});

test("Schedule: Week has a seven-day strip, previous and next week, and the picked day's events", async ({ page }) => {
  await openMember(page, "/schedule");
  await page.getByRole("tab", { name: "Week" }).click();
  const strip = page.getByRole("grid");
  await expect(strip.getByRole("gridcell")).toHaveCount(7);
  const start = await page.locator(".sched-month-head b").innerText();
  await page.getByRole("button", { name: "Next week" }).click();
  expect(await page.locator(".sched-month-head b").innerText()).not.toBe(start);
  await page.getByRole("button", { name: "Previous week" }).click();
  expect(await page.locator(".sched-month-head b").innerText()).toBe(start);
  // Pick the day after tomorrow: a "Thursday throwing" is on it (the weekly series starts then).
  // The week starts on Sunday: on a Friday or Saturday that day is in the next week, so open that week first.
  const today = new Date();
  const day = new Date(today);
  day.setDate(day.getDate() + 2);
  if (day.getDay() < today.getDay()) await page.getByRole("button", { name: "Next week" }).click();
  await page.getByRole("gridcell", { name: day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) }).click();
  await expect(page.locator(".sched-day.picked .ui-event", { hasText: "Thursday throwing" })).toBeVisible();
  // Only the picked day's events are listed.
  expect(await page.locator(".sched-day.picked .ui-event").count()).toBe(1);
});

// Sprint 4 C1: the Month view lists the whole month under the grid; the picked day is highlighted in that list.
test("Schedule: Month shows the grid and the picked day's events in the month list; the view is remembered", async ({ page }) => {
  await openMember(page, "/schedule");
  await page.getByRole("tab", { name: "Month" }).click();
  expect(await page.getByRole("gridcell").count()).toBeGreaterThanOrEqual(28);
  const day = new Date();
  day.setDate(day.getDate() + 1);
  await page.getByRole("gridcell", { name: day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) }).click();
  await expect(page.locator(".sched-day.picked .ui-event", { hasText: "Tuesday practice" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("stall10.schedule.view"))).toBe("month");
});

// Pictures of the other two views (review/web/H2-schedule/H2-schedule_<width>_<theme>_after_<view>.png).
for (const view of ["week", "month"]) {
  test(`pictures: ${view}`, async ({ page }) => {
    await page.addInitScript((v) => localStorage.setItem("stall10.schedule.view", v), view);
    await shootMember(page, "H2-schedule", "/schedule", `_${view}`);
  });
}

// Owner feedback 2026-11-28 (iPhone Safari): the picker's Reset puts "now" in the optional Ends, before
// the start, and the browser's min silently blocked Add on a team schedule. Now the form says why, and
// Clear empties the end time.
test("Team event: an end before the start is explained, and Clear removes the end time", async ({ page }) => {
  const t = new Date();
  t.setDate(t.getDate() + 3);
  const day = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  await openMember(page, `/teams/${world().teamId}/schedule?new=event`);
  const form = page.locator("form.event-editor");
  await form.getByLabel("Title").fill("Late film");
  await form.getByLabel(/^Starts/).fill(`${day}T21:00`);
  const ends = form.getByLabel(/^Ends/);
  await ends.fill(`${day}T08:00`);
  await form.getByRole("button", { name: "Add", exact: true }).click();
  await expect(form.getByRole("alert")).toHaveText("It can't end before it starts.");
  await form.getByRole("button", { name: "Clear end time" }).click();
  await expect(ends).toHaveValue("");
  await expect(form.getByRole("button", { name: "Clear end time" })).toHaveCount(0);
  await form.getByLabel("Repeat").selectOption("weekly");
  const post = page.waitForRequest((r) => r.method() === "POST" && /\/v1\/teams\/[^/]+\/events$/.test(r.url()));
  await form.getByRole("button", { name: "Add", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Overlapping event" });
  if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button", { name: "Save anyway" }).click();
  const body = (await post).postDataJSON() as { endsAt?: string | null; repeat?: { freq: string } };
  expect(body.endsAt ?? null).toBeNull();
  expect(body.repeat?.freq).toBe("weekly");
  await expect(form).toBeHidden({ timeout: 15_000 });
});
