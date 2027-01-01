import { expect, type Page, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { axeViolations, describeViolations, open, switchTheme } from "./helpers";

// "Near you" on Discover (docs/specifications/contracts/near-you.md) on the preview page /dev/near-you: a
// stand-in member, every API answer made here (synthetic), at 320, 375, 768 and 1440 px in light and dark.
// The real API is covered by near-you.world.spec.ts. Viewports are set here, so it runs once ("laptop").
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "laptop" || !!process.env.E2E_BASE_URL, "sets its own viewports; the preview route is not served by production builds");
});

const shots = "../../review/web/near-you";
const widths = [320, 375, 768, 1440] as const;

const denver = { id: "p-den", label: "Denver, CO" };
const listing = (id: string, name: string, extra: Record<string, unknown>, miles: number | null = null, place = "Denver, CO") => ({ listing: { id, name, city: place, ...extra }, place, miles });
const full = {
  place: denver,
  miles: 25,
  communities: [
    listing("c1", "Denver Open Pickup", { kind: "community" }),
    listing("c2", "Mile High Pickup", { kind: "community", requiresApproval: true }),
    listing("c3", "Front Range Ultimate", { kind: "organization", requiresApproval: true }, 24, "Boulder, CO"),
    listing("c4", "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch", { kind: "community" }, 20, "Aurora, CO"),
  ],
  teams: [
    listing("t1", "Altitude", { kind: "team", division: "mixed", level: "club" }),
    listing("t2", "Boulder Breakers", { kind: "team", division: "open", level: "club" }, 24, "Boulder, CO"),
    listing("t3", "Foothills", { kind: "team", division: "women", level: "college" }, 12, "Golden, CO"),
  ],
  athletes: ["Sam Ortiz", "Priya Nair", "Chris Lund", "Dana Webb"].map((name, i) => ({ uid: `u${i}`, name, place: "Denver, CO" })),
  farther: [],
};
const empty = { ...full, communities: [], teams: [], athletes: [], farther: [listing("c9", "Denver Open Pickup", { kind: "community" }, 165)] };

interface Stub {
  nearby?: () => { status?: number; body: unknown };
}

/** Answers every API call the section makes, and the cover pictures; returns the calls. */
async function stub(page: Page, over: Stub = {}) {
  const calls: { method: string; path: string; body: string | null }[] = [];
  await page.route("**/covers%2F**", (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="6" height="2"><rect width="6" height="2" fill="#3f6212"/></svg>' }));
  await page.route("**/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    calls.push({ method: req.method(), path: url.pathname + url.search, body: req.postData() });
    const send = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname === "/v1/me/nearby") {
      const a = over.nearby?.() ?? { body: { ...full, miles: req.postDataJSON().miles } };
      return send(a.body, a.status);
    }
    if (url.pathname === "/v1/places/nearest") return send({ place: denver });
    if (url.pathname === "/v1/places/search")
      return send({ places: ["Boulder, CO", "Boulder City, NV", "Boulder Creek, CA"].map((label, i) => ({ id: `b${i}`, label, detail: "United States" })) });
    if (url.pathname === "/v1/follows") return send({ key: "k", status: "following" });
    return send({});
  });
  return calls;
}

async function allow(page: Page) {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 39.739236, longitude: -104.990251 });
}

const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const clean = async (page: Page) => expect(describeViolations(await axeViolations(page))).toEqual([]);
const near = (page: Page) => page.locator("section.near");

test.beforeAll(() => {
  mkdirSync(shots, { recursive: true });
});

for (const width of widths) {
  for (const theme of ["light", "dark"] as const) {
    test(`results and choosing a place at ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await allow(page);
      const calls = await stub(page);
      await open(page, "/dev/near-you?location=Denver%2C+CO", theme);
      await switchTheme(page, theme);
      await expect(near(page).getByRole("button", { name: "Join: Denver Open Pickup" })).toBeVisible();
      // The position left rounded, in a body and never an address.
      expect(calls.find((c) => c.path === "/v1/places/nearest")).toMatchObject({ method: "POST", body: '{"lat":39.74,"lng":-104.99}' });
      expect(calls.filter((c) => c.path.includes("39.7"))).toEqual([]);
      await noSideways(page);
      await clean(page);
      await page.screenshot({ path: `${shots}/results-${width}-${theme}.png`, fullPage: true });

      const list = page.getByRole("list", { name: "Communities to join" });
      if (width < 720) {
        // A swipe row that snaps, its cards reachable by keyboard.
        expect(await list.evaluate((el) => [getComputedStyle(el).scrollSnapType, el.scrollWidth > el.clientWidth])).toEqual(["x mandatory", true]);
        await list.getByRole("button", { name: /^Join: Llanfair/ }).focus();
        await expect(list.getByRole("button", { name: /^Join: Llanfair/ })).toBeInViewport();
        await noSideways(page);

        await page.getByRole("button", { name: "Change location" }).click();
        const dialog = page.getByRole("dialog", { name: "Choose a location" });
        const box = dialog.getByRole("combobox", { name: "City or ZIP code" });
        await box.fill("Boul");
        await expect(dialog.getByRole("option")).toHaveCount(3);
        const sheet = (await dialog.locator(".near-sheet").boundingBox())!;
        expect(Math.round(sheet.y + sheet.height)).toBe(900);
        await clean(page);
        await noSideways(page);
        await page.screenshot({ path: `${shots}/choose-${width}-${theme}.png` });
        // Escape closes the list and leaves the dialog.
        await box.press("Escape");
        await expect(dialog.getByRole("option")).toHaveCount(0);
        await expect(dialog).toBeVisible();
        await box.press("Escape");
        await box.press("Escape");
        await expect(dialog).toBeHidden();
        await page.getByRole("button", { name: "Change location" }).click();
        await box.fill("Boul");
        await expect(dialog.getByRole("option")).toHaveCount(3);
        await box.press("ArrowDown");
        await box.press("Enter");
        await expect(box).toHaveValue("Boulder, CO");
        await dialog.getByRole("button", { name: "Show what's nearby" }).click();
        await expect(dialog).toBeHidden();
        await expect(page.locator(".near-bar b")).toHaveText("Boulder, CO");
      } else {
        expect(await list.evaluate((el) => getComputedStyle(el).display)).toBe("grid");
        const box = near(page).getByRole("combobox", { name: "City or ZIP code" });
        await box.fill("Boul");
        await expect(near(page).getByRole("option")).toHaveCount(3);
        await clean(page);
        await noSideways(page);
        await page.screenshot({ path: `${shots}/choose-${width}-${theme}.png` });
        await box.press("ArrowDown");
        await box.press("Enter");
        await expect(box).toHaveValue("Boulder, CO");
      }
      await expect.poll(() => calls.some((c) => c.path === "/v1/me/nearby" && c.body === '{"place":"b0","miles":25}')).toBe(true);
      // No place in any address, the page's included, and nothing reported.
      expect(calls.filter((c) => c.path.includes("?") || c.path === "/v1/client-errors")).toEqual([]);
      expect(new URL(page.url()).search).toBe("?location=Denver%2C+CO");

      await page.getByRole("button", { name: "See all: Communities to join" }).click();
      const all = page.getByRole("dialog", { name: "Communities to join" });
      await expect(all.getByRole("listitem")).toHaveCount(4);
      await all.getByRole("button", { name: "Join: Denver Open Pickup" }).click();
      await expect(all.getByRole("button", { name: "Joined: Denver Open Pickup" })).toBeVisible();
      await clean(page);
      await page.screenshot({ path: `${shots}/see-all-${width}-${theme}.png` });
      await all.getByRole("button", { name: "Close" }).click();
      await page.getByRole("button", { name: "Follow: Altitude" }).click();
      await expect(page.getByRole("button", { name: "Following: Altitude" })).toBeVisible();
      await clean(page);
    });

    test(`first visit, nothing found and an error at ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      let answer: "error" | "empty" = "error";
      await stub(page, { nearby: () => (answer === "error" ? { status: 500, body: { error: { code: "x", message: "Something broke." } } } : { body: empty }) });
      // Location not allowed, and no Location on the profile.
      await open(page, "/dev/near-you", theme);
      await switchTheme(page, theme);
      await expect(page.getByRole("heading", { name: "Find ultimate near you" })).toBeVisible();
      await noSideways(page);
      await clean(page);
      await page.screenshot({ path: `${shots}/first-visit-${width}-${theme}.png`, fullPage: true });

      const box = near(page).getByRole("combobox", { name: "City or ZIP code" });
      await box.fill("Boul");
      await near(page).getByRole("option", { name: /^Boulder, CO/ }).click();
      await expect(near(page).getByRole("alert")).toContainText("Something broke.");
      await clean(page);
      answer = "empty";
      await near(page).getByRole("button", { name: "Retry" }).click();
      await expect(page.getByRole("heading", { name: "Nothing within 25 miles yet" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Farther away" })).toBeVisible();
      await noSideways(page);
      await clean(page);
      await page.screenshot({ path: `${shots}/nothing-${width}-${theme}.png`, fullPage: true });

      // The privacy switch's card, on.
      const toggle = page.getByRole("switch", { name: /Suggest me to players nearby/ });
      await toggle.check();
      await expect(page.getByText("Add a Location to your profile to be suggested.")).toBeVisible();
      await clean(page);
      await page.locator(".switch-row").locator("..").screenshot({ path: `${shots}/setting-${width}-${theme}.png` });
    });
  }
}

test("a phone's See all shows only when the cards overflow the row", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 900 });
  await allow(page);
  await stub(page, { nearby: () => ({ body: { ...full, communities: full.communities.slice(0, 2), teams: [] } }) });
  await open(page, "/dev/near-you");
  const more = page.getByRole("button", { name: "See all: Communities to join" });
  await expect(page.getByRole("button", { name: "Join: Denver Open Pickup" })).toBeVisible();
  // Two cards side by side fit here; on a narrow phone they don't.
  await expect(more).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 900 });
  await expect(more).toBeVisible();
  await page.setViewportSize({ width: 640, height: 900 });
  await expect(more).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`the switch's card when the account can't be read, 320 ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await stub(page);
    await open(page, "/dev/near-you?unread=1", theme);
    await switchTheme(page, theme);
    await expect(page.getByText("Couldn't check whether you're being suggested.")).toBeVisible();
    for (const name of ["Turn off", "Retry"]) {
      expect((await page.getByRole("button", { name }).boundingBox())!.height).toBeGreaterThanOrEqual(47.5);
    }
    await noSideways(page);
    await clean(page);
    await page.locator("div.switch-row").locator("..").screenshot({ path: `${shots}/setting-unread-${theme}.png` });
  });
}

test("the switch that is off is drawn in the outline colour", async ({ page }) => {
  await stub(page);
  for (const theme of ["light", "dark"] as const) {
    await open(page, "/dev/near-you", theme);
    await switchTheme(page, theme);
    const toggle = page.getByRole("switch", { name: /Suggest me to players nearby/ });
    await expect(toggle).not.toBeChecked();
    await expect(toggle).toHaveCSS("background-color", "rgb(113, 113, 122)");
    await page.locator(".switch-row").locator("..").screenshot({ path: `${shots}/setting-off-${theme}.png` });
  }
});

test("a server without it shows no section", async ({ page }) => {
  await allow(page);
  const calls = await stub(page, { nearby: () => ({ status: 404, body: { error: { code: "not_found", message: "Not found" } } }) });
  await open(page, "/dev/near-you");
  await expect.poll(() => calls.some((c) => c.path.startsWith("/v1/me/nearby"))).toBe(true);
  await expect(near(page)).toHaveCount(0);
});

test("that the browser was asked is remembered", async ({ page }) => {
  await stub(page);
  await open(page, "/dev/near-you");
  await expect(page.getByRole("heading", { name: "Find ultimate near you" })).toBeVisible();
  expect(await page.evaluate(() => ({ ...localStorage }))).toMatchObject({ "hylite.near.asked": "1" });
});

// The section's widths inside the real member layout (side menu, and the right column from 1200 px).
for (const width of [1024, 1280, 1440]) {
  test(`all four distances show, and the logo rings fit, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await allow(page);
    await stub(page);
    await open(page, "/dev/near-you");
    await expect(page.getByRole("button", { name: "Join: Denver Open Pickup" })).toBeVisible();
    await page.screenshot({ path: `${shots}/layout-${width}.png`, fullPage: true });
    // The preview sits in the real layout; 775 px is what the signed-in page was measured at.
    for (const forced of [null, 775, 600, 480]) {
      if (forced) await page.addStyleTag({ content: `section.near { width: ${forced}px !important; max-width: 100% !important; }` });
      const cut = await page.evaluate(() => {
        const bar = document.querySelector(".near-controls .near-miles")!;
        const edge = bar.getBoundingClientRect();
        const inside = document.querySelector("section.near")!.getBoundingClientRect();
        return {
          scrolls: bar.scrollWidth - bar.clientWidth,
          faded: bar.getAttribute("data-edges"),
          out: [...bar.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().right > Math.min(edge.right, inside.right) + 0.5).map((b) => b.textContent),
        };
      });
      expect(cut, `${width} px, section ${forced ?? "as laid out"}`).toEqual({ scrolls: 0, faded: null, out: [] });
      await noSideways(page);
    }
    const rings = await page.locator(".near-card-mark").evaluateAll((marks) =>
      marks.map((m) => {
        const logo = m.querySelector(".ui-logo")!;
        const round = (el: Element) => parseFloat(getComputedStyle(el).borderTopLeftRadius) / (getComputedStyle(el).borderTopLeftRadius.endsWith("%") ? 100 : el.getBoundingClientRect().width);
        return { community: !logo.classList.contains("ui-logo-team"), ring: round(m), logo: round(logo) };
      }),
    );
    expect(rings.some((r) => r.community) && rings.some((r) => !r.community)).toBe(true);
    for (const r of rings) {
      if (r.community) expect([r.ring, r.logo]).toEqual([0.5, 0.5]);
      else expect(Math.abs(r.ring - r.logo)).toBeLessThan(0.06);
    }
  });
}
