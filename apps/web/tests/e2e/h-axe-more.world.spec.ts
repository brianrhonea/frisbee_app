import { expect, test } from "@playwright/test";
import { api, personFor, world } from "./worldApi";
import { axeViolations, describeViolations, open, openMember, switchTheme } from "./helpers";

// Axe (WCAG 2.2 A/AA) over the screens h-axe.world.spec.ts does not reach, signed in (and the signed-out
// pair), light and dark. One page load per screen: the theme is switched in place (switchTheme).
// Synthetic world (emulators, see world/start.md); nothing here changes app behaviour.
test.setTimeout(180_000);

let tournamentId = "";
test.beforeAll(async () => {
  const w = world();
  const ada = await personFor(w.users.ada.email);
  const startsOn = new Date(Date.now() + 30 * 24 * 3_600_000).toISOString();
  const made = await api(ada, "POST", "/v1/tournaments", {
    hostId: w.teamId,
    kind: "tournament",
    entryType: "teams",
    enterHost: false,
    name: `Axe Open ${Date.now()}`,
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
  tournamentId = made.id as string;
  await api(ada, "PUT", `/v1/tournaments/${tournamentId}/status`, { status: "registration" });
});

const screens: [string, (w: ReturnType<typeof world>) => string][] = [
  ["Discover", () => "/explore"],
  ["own profile", () => "/profile"],
  ["player page", (w) => `/players/${w.users.ben.uid}`],
  ["tournament page", () => `/tournaments/${tournamentId}`],
  ["tournament bracket", () => `/tournaments/${tournamentId}/bracket`],
  ["host an event", () => "/tournaments/host"],
  ["team chat room", (w) => `/teams/${w.teamId}/chat`],
  ["team stats", (w) => `/teams/${w.teamId}/stats`],
  ["team playbook", (w) => `/teams/${w.teamId}/playbook`],
  ["team videos", (w) => `/teams/${w.teamId}/videos`],
  ["team meetings", (w) => `/teams/${w.teamId}/meetings`],
  ["payouts (settings payments)", () => "/payments/payouts"],
];

for (const [name, path] of screens) {
  test(`axe: ${name}`, async ({ page }) => {
    await openMember(page, path(world()), "light");
    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await page.waitForTimeout(300);
      expect(describeViolations(await axeViolations(page)), `${name} ${theme}`).toEqual([]);
    }
  });
}

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const path of ["/sign-in", "/sign-up"]) {
    test(`axe: ${path}`, async ({ page }) => {
      await open(page, path, "light");
      await page.waitForTimeout(2500);
      for (const theme of ["light", "dark"] as const) {
        await switchTheme(page, theme);
        await page.waitForTimeout(300);
        expect(describeViolations(await axeViolations(page)), `${path} ${theme}`).toEqual([]);
      }
    });
  }
});
