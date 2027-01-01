import { expect, test } from "@playwright/test";
import { axeViolations, describeViolations, openMember, switchTheme } from "./helpers";
import { api, personFor, world } from "./worldApi";

// "Near you" against the real API (docs/specifications/contracts/near-you.md): groups and a team seeded in
// Bend, OR, Ben opted in to being suggested there, and Ada's browser placed there. Needs the world (emulators
// and an API that has the near-you routes, tests/e2e/world/start.md). Written before that API was merged:
// NOT RUN in the lane that wrote it.
test.setTimeout(240_000);
test.use({ permissions: ["geolocation"], geolocation: { latitude: 44.0582, longitude: -121.3153 } });

const FS = process.env.FIRESTORE_EMULATOR_HOST || process.env.E2E_FIRESTORE_HOST || "127.0.0.1:8080";
const city = "Bend, OR";
const made: { id: string; name: string }[] = [];
let stamp = "";

/** Ben's profile Location, written straight to the emulator ("" takes it away again). */
async function setHometown(uid: string, hometown: string) {
  const res = await fetch(`http://${FS}/v1/projects/demo-stall10/databases/(default)/documents/profiles/${uid}?updateMask.fieldPaths=hometown`, {
    method: "PATCH",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ fields: { hometown: { stringValue: hometown } } }),
  });
  if (!res.ok) throw new Error(`set hometown: ${await res.text()}`);
}

test.beforeAll(async ({}, info) => {
  // One set per width: a group can only be joined once.
  stamp = `${info.project.name}-${Date.now().toString(36)}`;
  const cam = await personFor(world().users.cam.email);
  for (const body of [
    { name: `Bend Open Group ${stamp}`, kind: "community", city, description: "Open pickup." },
    { name: `Bend Approval Group ${stamp}`, kind: "organization", city, requiresApproval: true },
    { name: `Bend Team ${stamp}`, division: "open", level: "college", city },
  ]) {
    const t = await api(cam, "POST", "/v1/teams", body);
    made.push({ id: t.id as string, name: body.name });
  }
  await setHometown(world().users.ben.uid, city);
  const ben = await personFor(world().users.ben.email);
  await api(ben, "PUT", "/v1/me/suggest-nearby", { on: true });
});

test.afterAll(async () => {
  const ada = await personFor(world().users.ada.email);
  await api(ada, "DELETE", `/v1/follows/user_${world().users.ben.uid}`).catch(() => undefined);
  const ben = await personFor(world().users.ben.email);
  await api(ben, "PUT", "/v1/me/suggest-nearby", { on: false }).catch(() => undefined);
  await setHometown(world().users.ben.uid, "");
  const cam = await personFor(world().users.cam.email);
  for (const t of made.splice(0)) await api(cam, "DELETE", `/v1/teams/${t.id}`, { name: t.name }).catch((e) => console.error(String(e)));
});

test("finds the city from the browser's position, then joins, asks and follows", async ({ page }) => {
  await openMember(page, "/explore", "light");
  const near = page.locator("section.near");
  await expect(near.getByRole("heading", { name: "Near you" })).toBeVisible({ timeout: 20_000 });
  // The place from the device: the location bar on a phone, the field on a computer.
  if (page.viewportSize()!.width < 720) await expect(near.locator(".near-bar b")).toHaveText(city);
  else await expect(near.getByRole("combobox", { name: "City or ZIP code" })).toHaveValue(city);

  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `../../review/web/near-you/world_${page.viewportSize()!.width}_${theme}.png`, fullPage: true });
    expect(describeViolations(await axeViolations(page))).toEqual([]);
  }

  await near.getByRole("button", { name: `Join: Bend Open Group ${stamp}` }).click();
  await expect(near.getByRole("button", { name: `Joined: Bend Open Group ${stamp}` })).toBeVisible();
  await near.getByRole("button", { name: `Ask to join: Bend Approval Group ${stamp}` }).click();
  await expect(near.getByRole("button", { name: `Requested: Bend Approval Group ${stamp}` })).toBeVisible();
  await near.getByRole("button", { name: `Follow: Bend Team ${stamp}` }).click();
  await expect(near.getByRole("button", { name: `Following: Bend Team ${stamp}` })).toBeVisible();
  await near.getByRole("button", { name: "Follow: Ben Okafor" }).click();
  await expect(near.getByRole("button", { name: "Following: Ben Okafor" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("a ZIP code finds its city, and the switch in Privacy saves", async ({ page }) => {
  await openMember(page, "/explore", "light");
  const near = page.locator("section.near");
  if (page.viewportSize()!.width < 720) await near.getByRole("button", { name: "Change location" }).click();
  const box = page.getByRole("combobox", { name: "City or ZIP code" });
  await box.fill("97701");
  await expect(page.getByRole("option", { name: /ZIP code 97701/ })).toBeVisible();
  await box.press("Enter");
  await expect(box).toHaveValue(city);

  await openMember(page, "/settings/privacy", "light");
  const toggle = page.getByRole("switch", { name: /Suggest me to players nearby/ });
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(toggle).toBeEnabled();
  await expect(page.getByText(/Add a Location to your profile to be suggested\.|^Shown in /)).toBeVisible();
  await toggle.uncheck();
  await expect(toggle).toBeEnabled();
});
