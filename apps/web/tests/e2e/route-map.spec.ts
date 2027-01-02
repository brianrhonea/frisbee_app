// The route map on recorded workouts, on the preview page's made-up routes. The tile server is answered here
// with a plain drawn tile and anything else off this machine is refused: no test calls OpenStreetMap.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { deflateSync, crc32 } from "node:zlib";
import { watchErrors } from "./helpers";

const shots = "review/web/route-map";

/** A 256 px stand-in tile: pale ground, two roads and an edge, so the filters and seams show. */
function tilePng(): Buffer {
  const size = 256;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const road = Math.abs(y - 90) < 6 || Math.abs(x - 170) < 4;
      const park = x > 20 && x < 120 && y > 130 && y < 230;
      const [r, g, b] = road ? [255, 255, 255] : park ? [200, 230, 190] : [236, 232, 224];
      raw.set([r, g, b], y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const tile = tilePng();

async function open(page: Page, theme: "light" | "dark", tiles: "ok" | "offline" = "ok") {
  const asked: Array<{ url: string; referer: string | undefined }> = [];
  const elsewhere: string[] = [];
  await page.route(/^https?:\/\/(?!localhost[:/])/, (r) => {
    elsewhere.push(r.request().url());
    return r.abort();
  });
  await page.route("https://tile.openstreetmap.org/**", (r) => {
    asked.push({ url: r.request().url(), referer: r.request().headers().referer });
    return tiles === "ok" ? r.fulfill({ contentType: "image/png", body: tile }) : r.abort();
  });
  // The page's own API warm-up.
  await page.route("http://localhost:8787/**", (r) => r.fulfill({ json: {}, headers: { "access-control-allow-origin": "*" } }));
  await page.addInitScript((t) => localStorage.setItem("stall10.theme", t), theme);
  await page.emulateMedia({ colorScheme: theme });
  await page.goto("/dev/route-map?show=1&from=a-page-path-that-must-not-leak");
  return { asked, elsewhere };
}

const sample = (page: Page, id: string) => page.locator(`[data-sample="${id}"]`);
const picture = (card: Locator, name: string) =>
  card.screenshot({ path: `${shots}/${name}.png`, style: "nextjs-portal, .top-bar, .tab-bar { visibility: hidden !important; }" });
const loaded = async (card: Locator) => {
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByRole("img", { name: /^Map of/ })).toBeVisible();
  await expect.poll(() => card.locator(".route-tiles img").evaluateAll((all) => all.length > 0 && all.every((i) => (i as HTMLImageElement).complete))).toBe(true);
};

for (const width of [320, 375, 1440]) {
  for (const theme of ["light", "dark"] as const) {
    test(`route maps ${width} ${theme}`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 800 });
      const seen = watchErrors(page);
      const { asked, elsewhere } = await open(page, theme);
      for (const id of ["loop", "short", "long", "dateline", "page", "repost"]) {
        const card = sample(page, id);
        await loaded(card);
        const box = await card.locator(".route-map").boundingBox();
        expect(box!.height).toBe(160);
        // The whole line is inside the map, and the credit on it, uncut.
        const line = await card.locator(".route-line").boundingBox();
        expect(line!.x).toBeGreaterThanOrEqual(box!.x);
        expect(line!.x + line!.width).toBeLessThanOrEqual(box!.x + box!.width);
        expect(line!.y + line!.height).toBeLessThanOrEqual(box!.y + box!.height);
        const credit = await card.getByRole("link", { name: "© OpenStreetMap contributors" }).boundingBox();
        expect(credit!.x).toBeGreaterThanOrEqual(box!.x);
        expect(credit!.x + credit!.width).toBeLessThanOrEqual(box!.x + box!.width);
        // Neither end of the route is under the credit.
        for (const end of [".route-start", ".route-finish"]) {
          const e = (await card.locator(end).boundingBox())!;
          const apart = e.x + e.width <= credit!.x || e.x >= credit!.x + credit!.width || e.y + e.height <= credit!.y || e.y >= credit!.y + credit!.height;
          expect(apart, `${id} ${end}`).toBe(true);
        }
        await picture(card, `${id}-${width}-${theme}`);
      }
      // Time and distance but no route: the numbers alone, from the top of the box.
      const bare = sample(page, "noroute").locator(".recorded");
      await expect(bare.locator(".route-map")).toHaveCount(0);
      expect((await bare.locator(".recorded-body").boundingBox())!.y - (await bare.boundingBox())!.y).toBeLessThanOrEqual(2);
      await picture(sample(page, "noroute"), `noroute-${width}-${theme}`);
      await expect(sample(page, "loop").getByRole("img")).toHaveAccessibleName("Map of a 2.21 mi run");
      // Only the site's origin goes to the tile server, never the page's address.
      expect(asked.length).toBeGreaterThan(0);
      for (const a of asked) expect(a.referer).toBe(`${new URL(baseURL!).origin}/`);
      const found = await new AxeBuilder({ page }).include("main").analyze();
      expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      // The cards' own live reads try to reach the database: refused here like everything else.
      expect(elsewhere.filter((u) => !u.includes("firestore.googleapis.com"))).toEqual([]);
      expect(seen.errors.filter((e) => !/@firebase\/firestore|net::ERR_FAILED/.test(e))).toEqual([]);
    });
  }
}

test("a far-off map asks for nothing until it is near, and keeps its size", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const { asked } = await open(page, "light");
  await loaded(sample(page, "loop"));
  const far = sample(page, "far");
  // Still waiting: its space is the field colour, not a hole.
  const slot = await far.locator(".route-slot").evaluate((el) => {
    const probe = el.appendChild(document.createElement("i"));
    probe.style.background = "var(--field)";
    const colours = [getComputedStyle(el).backgroundColor, getComputedStyle(probe).backgroundColor];
    probe.remove();
    return colours;
  });
  expect(slot[0]).toBe(slot[1]);
  const before = await far.boundingBox();
  await expect(far.locator(".route-tiles img")).toHaveCount(0);
  const count = asked.length;
  await loaded(far);
  expect((await far.boundingBox())!.height).toBe(before!.height);
  expect(asked.length).toBeGreaterThanOrEqual(count);
});

test("with no tiles the ground is plain and the line and credit remain", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page, "light", "offline");
  const card = sample(page, "loop");
  await expect(card.locator(".route-line")).toBeVisible();
  await expect.poll(() => card.locator(".route-tiles img").evaluateAll((all) => all.length > 0 && all.every((i) => (i as HTMLElement).style.visibility === "hidden"))).toBe(true);
  await expect(card.getByRole("link", { name: "© OpenStreetMap contributors" })).toBeVisible();
  await picture(card, "offline-375");
});

test("sharp tiles on a high-density screen", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 3 });
  const page = await context.newPage();
  await open(page, "light");
  const card = sample(page, "loop");
  await loaded(card);
  // At most two picture pixels are asked of one tile pixel's 256: never stretched.
  const widths = await card.locator(".route-tiles img").evaluateAll((all) => all.map((i) => i.getBoundingClientRect().width));
  for (const w of widths) expect(w * 2).toBeLessThanOrEqual(257);
  await picture(card, "sharp-375");
  await context.close();
});

for (const width of [320, 1440]) {
  for (const theme of ["light", "dark"] as const) {
    test(`editing a workout post ${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const seen = watchErrors(page);
      await open(page, theme);
      // The composer's list of tournaments to tag.
      await page.route("http://localhost:8787/v1/me/tag-tournaments", (r) =>
        r.fulfill({ json: { tournaments: [] }, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } }),
      );
      const card = sample(page, "mine");
      await loaded(card);
      await card.getByLabel("Post options").click();
      await card.getByRole("button", { name: "Edit" }).click();
      const form = card.locator("form.composer");
      await expect(form.getByText("A workout can't be changed after it's posted.", { exact: true })).toBeVisible();
      await expect(form.locator(".recorded")).toBeVisible();
      await expect(form.locator(".workout-fields")).toHaveCount(0);
      await expect(form.getByRole("textbox")).toHaveCount(1);
      await loaded(form);
      await picture(card, `editing-${width}-${theme}`);
      const found = await new AxeBuilder({ page }).include('[data-sample="mine"]').analyze();
      expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      expect(seen.errors.filter((e) => !/@firebase\/firestore|net::ERR_FAILED/.test(e))).toEqual([]);
    });
  }
}
