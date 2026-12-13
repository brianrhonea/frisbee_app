import { expect, test, type Browser } from "@playwright/test";
import { api, personFor, teamIdByName, world } from "./worldApi";
import { openMember } from "./helpers";

// Tournament dashboard A, signed in (synthetic world, emulators: see world/start.md): the one action under
// the event info for a team admin. Ada runs Seattle Sidewinders (Mixed, Club) and hosts the event, so her
// team fits it and she gets Apply with a team (an organizer gets what any viewer in her position would).
// Cam runs Capitol Hill Pickup Crew (Open, Pickup) and, through a role, the Sidewinders (Mixed, Club) too, so on
// the Mixed Club event he would get Apply like Ada. A second event, for Women only, fits none of his teams, so
// there he gets the greyed Not able to register with the reason. Both see it on every tab, and nothing else on
// the page enters a team.

const tabs = ["Overview", "Teams", "Schedule", "Results", "News"];
let eventId = "";
let womenEventId = "";

async function asUser(browser: Browser, baseURL: string, who: "ben" | "cam") {
  const w = world();
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  await page.goto("/sign-in", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(5000);
  await page.getByLabel("Email or username").fill(w.users[who].email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Password", { exact: true }).fill(w.password);
  await page.getByRole("button", { name: /^Log in$|^Sign in$/ }).click();
  await expect(page).not.toHaveURL(/sign-in/, { timeout: 60_000 });
  return { ctx, page };
}

test.beforeAll(async () => {
  const w = world();
  const ada = await personFor(w.users.ada.email);
  const startsOn = new Date(Date.now() + 30 * 24 * 3_600_000).toISOString();
  const made = await api(ada, "POST", "/v1/tournaments", {
    hostId: w.teamId,
    kind: "tournament",
    entryType: "teams",
    enterHost: false,
    name: `Header Action Open ${Date.now()}`,
    startsOn,
    visibility: "public",
    divisions: ["mixed"],
    format: {
      level: "club",
      maxTeams: 8,
      minRoster: null,
      settings: { format: "poolsSingleElim", playersOnField: 5, poolCount: 1, gameMinutes: 40, breakMinutes: 10, scoreCap: 13, timeoutsPerHalf: 1, fields: 2, startsAt: startsOn },
    },
  });
  eventId = made.id as string;
  await api(ada, "PUT", `/v1/tournaments/${eventId}/status`, { status: "registration" });
  // Women only: none of Ada's or Cam's teams (Mixed or Open) fits it.
  const women = await api(ada, "POST", "/v1/tournaments", {
    hostId: w.teamId,
    kind: "tournament",
    entryType: "teams",
    enterHost: false,
    name: `Header Action Women ${Date.now()}`,
    startsOn,
    visibility: "public",
    divisions: ["women"],
    format: {
      level: "club",
      maxTeams: 8,
      minRoster: null,
      settings: { format: "poolsSingleElim", playersOnField: 5, poolCount: 1, gameMinutes: 40, breakMinutes: 10, scoreCap: 13, timeoutsPerHalf: 1, fields: 2, startsAt: startsOn },
    },
  });
  womenEventId = women.id as string;
  await api(ada, "PUT", `/v1/tournaments/${womenEventId}/status`, { status: "registration" });
  await teamIdByName("Capitol Hill Pickup Crew");
});

test.skip(({ viewport }) => (viewport?.width ?? 0) < 600, "one width is enough for the action's states; the layout is checked signed out");

test("a team admin gets Apply with a team on every tab, and no other way to enter", async ({ page }) => {
  await openMember(page, `/tournaments/${eventId}`);
  const nav = page.getByRole("navigation", { name: "Sections" });
  for (const tab of tabs) {
    await nav.getByRole("button", { name: tab }).click();
    const bar = page.getByRole("region", { name: "Registration" });
    await expect(bar.getByRole("link", { name: "Apply with a team" }), tab).toHaveAttribute("href", `/tournaments/${eventId}/enter`);
    await expect(page.getByRole("link", { name: /enter a team/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /apply|reserve a spot|sign up/i })).toHaveCount(0);
  }
  await page.getByRole("region", { name: "Registration" }).getByRole("link", { name: "Apply with a team" }).click();
  await expect(page).toHaveURL(new RegExp(`/tournaments/${eventId}/enter`));
});

test("a team that fits no division gets the greyed Not able to register, with the reason", async ({ browser, baseURL }) => {
  const { ctx, page } = await asUser(browser, baseURL!, "cam");
  await openMember(page, `/tournaments/${womenEventId}`);
  const nav = page.getByRole("navigation", { name: "Sections" });
  for (const tab of tabs) {
    await nav.getByRole("button", { name: tab }).click();
    const bar = page.getByRole("region", { name: "Registration" });
    await expect(bar.getByText("Not able to register for this event"), tab).toBeVisible();
    await expect(bar.getByRole("button", { name: "Apply with a team" })).toHaveAttribute("aria-disabled", "true");
    await expect(bar.getByRole("link")).toHaveCount(0);
  }
  await expect(page.getByRole("region", { name: "Registration" })).toContainText("Pickup");
  await ctx.close();
});
