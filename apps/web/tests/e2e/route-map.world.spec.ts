// The route map against the real rules: posts made through the API on the emulators, read by the website's own
// database client. Map tiles are answered here; nothing calls OpenStreetMap. Needs the world (emulators and the
// API, tests/e2e/world/start.md).
import { expect, type Page, test } from "@playwright/test";
import { loadSeed } from "./world/loadSeed";
import { openMember } from "./helpers";
import { api, personFor, world } from "./worldApi";

test.setTimeout(300_000);

const FS = process.env.FIRESTORE_EMULATOR_HOST || process.env.E2E_FIRESTORE_HOST || "127.0.0.1:8080";
const shots = "review/web/route-map";
const tile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN88f7zfwAJuwPk3n8vRgAAAABJRU5ErkJggg==", "base64");

/** Google's encoded polyline, as the app writes a route. */
function encode(points: [number, number][]): string {
  let out = "";
  let last = [0, 0];
  for (const p of points) {
    const now = [Math.round(p[0] * 1e5), Math.round(p[1] * 1e5)];
    for (const i of [0, 1]) {
      let v = now[i]! - last[i]!;
      v = v < 0 ? ~(v << 1) : v << 1;
      while (v >= 0x20) {
        out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
        v >>= 5;
      }
      out += String.fromCharCode(v + 63);
    }
    last = now;
  }
  return out;
}
const path = encode(Array.from({ length: 20 }, (_, i) => [39.7 + 0.004 * Math.sin(i / 3), -104.97 + 0.004 * Math.cos(i / 3)]));

type Person = { token: string };
const ids = { open: "", bare: "", hidden: "", blocked: "" };
let dana: Person;

async function post(who: Person, body: string, route: boolean): Promise<string> {
  const made = await api(who as never, "POST", "/v1/posts", {
    body,
    links: [],
    uploadIds: [],
    workout: {
      activity: "run",
      durationMinutes: 25,
      durationSeconds: 1458,
      distanceKm: 5,
      exercises: [],
      ...(route && { route: { path, splitsMi: [480], splitsKm: [290], elevationGainM: 42 } }),
    },
  });
  return made.id as string;
}

/** The post's document, asked of the emulator as [who] (no token: a visitor), so the real rules answer. */
async function readAs(who: Person | null, id: string): Promise<number> {
  const res = await fetch(`http://${FS}/v1/projects/demo-stall10/databases/(default)/documents/posts/${id}`, {
    headers: who ? { authorization: `Bearer ${who.token}` } : {},
  });
  return res.status;
}

/** Tiles are answered here, anything else off this machine is refused, and what was asked is kept. */
async function watch(page: Page) {
  const tiles: Array<{ url: string; referer: string | undefined }> = [];
  const database: string[] = [];
  await page.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, (r) => r.abort());
  await page.route("https://tile.openstreetmap.org/**", (r) => {
    tiles.push({ url: r.request().url(), referer: r.request().headers().referer });
    return r.fulfill({ contentType: "image/png", body: tile });
  });
  page.on("request", (r) => {
    if (r.url().includes("google.firestore")) database.push(`${r.url()} ${r.postData() ?? ""}`);
  });
  return { tiles, database };
}

test.beforeAll(async ({}, info) => {
  const stamp = `${info.project.name}-${Date.now().toString(36)}`;
  const ben = await personFor(world().users.ben.email);
  const cam = await personFor(world().users.cam.email);
  ids.open = await post(ben, `Recorded run ${stamp}`, true);
  ids.bare = await post(ben, `Short recorded run ${stamp}`, false);
  await api(cam, "PUT", "/v1/me/profile/privacy", { private: true });
  ids.hidden = await post(cam, `Private run ${stamp}`, true);
  // A person of their own to do the blocking, so the seeded world stays as it was.
  const seed = await loadSeed();
  dana = await seed.user(`dana-${stamp}@example.test`, "Dana Blocker", "1990-05-05", `dana${Date.now().toString(36)}`);
  ids.blocked = await post(dana, `Blocker run ${stamp}`, true);
  await api(dana as never, "PUT", `/v1/me/blocks/${world().users.ada.uid}`);
});

test.afterAll(async () => {
  const quiet = (e: unknown) => console.error(String(e));
  const ben = await personFor(world().users.ben.email);
  const cam = await personFor(world().users.cam.email);
  for (const [who, id] of [[ben, ids.open], [ben, ids.bare], [cam, ids.hidden], [dana, ids.blocked]] as const) {
    if (id) await api(who as never, "DELETE", `/v1/posts/${id}`).catch(quiet);
  }
  await api(dana as never, "DELETE", `/v1/me/blocks/${world().users.ada.uid}`).catch(quiet);
  await api(cam, "PUT", "/v1/me/profile/privacy", { private: false }).catch(quiet);
});

test("the rules: a member reads a public post, nobody else's private one, and a visitor none", async () => {
  const ada = await personFor(world().users.ada.email);
  expect(await readAs(ada, ids.open)).toBe(200);
  expect(await readAs(ada, ids.hidden)).toBe(403);
  expect(await readAs(null, ids.open)).toBe(403);
  expect(await readAs(null, ids.hidden)).toBe(403);
});

test("a signed-in member sees the map of a public recorded post, on its page and the profile", async ({ page, baseURL }) => {
  const seen = await watch(page);
  await openMember(page, `/posts/${ids.open}`, "light");
  const map = page.getByRole("img", { name: /^Map of a .* run$/ });
  await expect(map).toBeVisible({ timeout: 30_000 });
  await expect(map.locator(".route-line")).toHaveAttribute("d", /^M/);
  await expect(page.getByRole("link", { name: "© OpenStreetMap contributors" })).toBeVisible();
  await expect(page.getByText("Elev gain")).toBeVisible();
  await expect.poll(() => seen.tiles.length).toBeGreaterThan(0);
  for (const t of seen.tiles) expect(t.referer).toBe(`${new URL(baseURL!).origin}/`);
  await page.locator("article.post").first().screenshot({ path: `${shots}/world-post-${page.viewportSize()!.width}.png` });

  await openMember(page, `/players/${world().users.ben.uid}`, "dark");
  // The map waits until its card is near the screen.
  const card = page.locator("article.post", { has: page.locator(`a[href="/posts/${ids.open}"]`) });
  await card.locator(".recorded").scrollIntoViewIfNeeded({ timeout: 30_000 });
  await expect(card.getByRole("img", { name: /^Map of a .* run$/ })).toBeVisible({ timeout: 30_000 });
});

test("a recorded post with no route shows its numbers and no map", async ({ page }) => {
  const seen = await watch(page);
  await openMember(page, `/posts/${ids.bare}`, "light");
  await expect(page.locator(".recorded-stats")).toContainText("24:18", { timeout: 30_000 });
  await expect(page.locator(".route-map")).toHaveCount(0);
  await expect(page.locator(".recorded-body").first()).toBeVisible();
  expect(seen.tiles).toEqual([]);
});

test("a private player's route is not shown to someone who doesn't follow them", async ({ page }) => {
  const seen = await watch(page);
  await openMember(page, `/posts/${ids.hidden}`, "light");
  await expect(page.getByText(/Only people they approve/)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".route-map")).toHaveCount(0);
  expect(seen.tiles).toEqual([]);
});

test("someone the author blocked gets no map and no tiles", async ({ page }) => {
  const seen = await watch(page);
  await openMember(page, `/posts/${ids.blocked}`, "light");
  await expect(page.getByText("This post was deleted.")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".route-map")).toHaveCount(0);
  expect(seen.tiles).toEqual([]);
});

test("a visitor gets the numbers, no map, and asks the database for nothing", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] }, viewport: test.info().project.use.viewport });
  const page = await context.newPage();
  const seen = await watch(page);
  const res = await page.goto(`/posts/${ids.open}`);
  expect(await res!.text()).not.toContain(path.slice(0, 12));
  await expect(page.locator(".recorded-stats")).toContainText("24:18", { timeout: 30_000 });
  await page.waitForTimeout(3000);
  await expect(page.locator(".route-map")).toHaveCount(0);
  expect(seen.tiles).toEqual([]);
  expect(seen.database.filter((r) => r.includes(ids.open))).toEqual([]);
  await context.close();
});
