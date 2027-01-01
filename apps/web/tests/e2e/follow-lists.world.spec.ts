import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { axeViolations, describeViolations, openMember, switchTheme } from "./helpers";
import { loadSeed } from "./world/loadSeed";
import { api, personFor, world } from "./worldApi";

// Followers and following lists (docs/specifications/contracts/follow-lists.md) against the local API and the
// emulators, signed in as Ada: the profile's links and "Followed by", the list as a dialog (1440) or a full
// screen (375), back and keyboard, private and blocked players, your own followers, and the owner's report of a
// blank screen on going back from your own Followers or Following. All people are synthetic. Pictures go to
// FOLLOW_SHOTS (default review/web/follow-lists/), light and dark.
test.setTimeout(600_000);
test.describe.configure({ mode: "serial" });

const shots = process.env.FOLLOW_SHOTS || "../../review/web/follow-lists";
type Person = { uid: string; email: string; name: string; token: string };
const people: Record<string, Person> = {};

const cast = [
  ["maya", "Maya Torres", "mayatorres"],
  ["sam", "Sam Ortiz", "samortiz"],
  ["jo", "Jo Park", "jopark"],
  ["alex", "Alex Kim", "alexkim"],
  ["riley", "Riley Chen", "rileyc"],
  ["theo", "Theo Wells", "theowells"],
  ["dev", "Dev Nair", "devnair"],
  ["hugo", "Hugo Vance", "hugov"],
  ["blocker", "Lena Brandt", "lenab"],
  ["nia", "Nia Cole", "niacole"],
] as const;

const follow = (who: { token: string }, target: Person) => api(who, "PUT", "/v1/follows", { type: "user", targetId: target.uid });
const unfollow = (who: { token: string }, uid: string) => api(who, "DELETE", `/v1/follows/user_${uid}`).catch(() => undefined);

test.beforeAll(async () => {
  test.setTimeout(300_000);
  mkdirSync(shots, { recursive: true });
  const seed = await loadSeed();
  for (const [key, name, handle] of cast) people[key] = await seed.user(`follow-${key}@example.test`, name, "1992-06-15", handle);
  const { maya, sam, jo, alex, riley, theo, dev, hugo, blocker } = people as Record<string, Person> as Record<(typeof cast)[number][0], Person>;
  const w = world();
  const ada = await personFor(w.users.ada.email);
  const ben = await personFor(w.users.ben.email);
  const cam = await personFor(w.users.cam.email);
  for (const [who, name] of [[dev, "Dev Nair"], [hugo, "Hugo Vance"]] as const) await api(who, "PUT", "/v1/me/profile/privacy", { private: true }).catch((e) => console.error(name, String(e).slice(0, 200)));
  // What an earlier run (the other width) changed is put back.
  await api(ada, "DELETE", `/v1/follows/requests/${dev.uid}`).catch(() => undefined);
  await unfollow(ada, riley.uid);
  await unfollow(ada, theo.uid);
  for (const p of [sam, jo, alex]) await follow(ada, p);
  for (const p of [sam, jo, alex, riley, theo]) await follow(p, maya);
  for (const p of [sam, riley]) await follow(maya, p);
  await follow(maya, hugo);
  // Hugo is private, so that was a request.
  await api(hugo, "POST", `/v1/me/follow-requests/${maya.uid}/accept`).catch(() => undefined);
  for (const p of [jo, alex]) {
    await follow(p, dev);
    await api(dev, "POST", `/v1/me/follow-requests/${p.uid}/accept`).catch(() => undefined);
  }
  // Ada's own followers: Ben (she follows him back), Cam and Riley (she doesn't).
  await follow(ben, { uid: w.users.ada.uid } as Person);
  await follow(cam, { uid: w.users.ada.uid } as Person);
  await follow(riley, { uid: w.users.ada.uid } as Person);
  await api(ada, "PUT", "/v1/follows", { type: "user", targetId: w.users.ben.uid });
  await unfollow(ada, w.users.cam.uid);
  // Nia is private and has accepted Ada, who therefore sees her lists.
  const nia = people.nia!;
  await api(nia, "PUT", "/v1/me/profile/privacy", { private: true });
  await follow(ada, nia);
  await api(nia, "POST", `/v1/me/follow-requests/${w.users.ada.uid}/accept`).catch(() => undefined);
  await follow(sam, nia);
  await api(nia, "POST", `/v1/me/follow-requests/${sam.uid}/accept`).catch(() => undefined);
  await follow(blocker, maya);
  await api(blocker, "PUT", `/v1/me/blocks/${w.users.ada.uid}`);
  // Cloud Functions keep these counts in production; there is no functions emulator here.
  const counts: Array<[string, number, number]> = [[maya.uid, 6, 3], [dev.uid, 2, 0], [w.users.ada.uid, 3, 4], [blocker.uid, 0, 1], [nia.uid, 2, 0]];
  for (const [uid, followers, following] of counts) await seed.fsSet(`followCounts/user_${uid}`, { followers, following });
  // Dev has two posts Ada can't see; their number still shows.
  const devPosts = (await api(dev, "GET", `/v1/players/${dev.uid}`)).posts.length;
  for (let i = devPosts; i < 2; i++) await api(dev, "POST", "/v1/posts", { body: `Private note ${i + 1}.` });
  // Enough posts for the profile to scroll.
  const mayaPosts = (await api(maya, "GET", `/v1/players/${maya.uid}`)).posts.length;
  for (let i = mayaPosts; i < 4; i++) await api(maya, "POST", "/v1/posts", { body: `Throwing session ${i + 1}. Good hucks today.` });
});

const stats = (page: Page) => page.getByRole("list", { name: "Profile stats" });
const list = (page: Page, name = "Maya Torres, followers") => page.getByRole("dialog", { name });
const width = (page: Page) => page.viewportSize()!.width;

async function noSideScroll(page: Page, where: string) {
  const wide = await page.evaluate(() => {
    const page = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const body = document.querySelector("dialog[open] .follow-body");
    return Math.max(page, body ? body.scrollWidth - body.clientWidth : 0);
  });
  expect(wide, `horizontal scroll: ${where}`).toBeLessThanOrEqual(0);
}

/** Light and dark: axe finds nothing, nothing scrolls sideways, and a picture is kept. */
async function check(page: Page, name: string) {
  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    await page.waitForTimeout(400);
    expect(describeViolations(await axeViolations(page)), `${name} ${theme}`).toEqual([]);
    await noSideScroll(page, `${name} ${theme}`);
    await page.screenshot({ path: `${shots}/${name}-${width(page)}-${theme}.png` });
  }
  await switchTheme(page, "light");
}

test("a public profile: links, Followed by, the list, its tabs and search, and back to where you were", async ({ page }) => {
  const { maya } = people;
  await openMember(page, `/players/${maya!.uid}`);
  const followers = stats(page).getByRole("link", { name: "Followers, 6" });
  await expect(followers).toBeVisible({ timeout: 30_000 });
  await expect(stats(page).getByRole("link", { name: "Following, 3" })).toBeVisible();
  const line = page.getByRole("link", { name: /Followed by/ });
  await expect(line).toContainText("and 1 other you follow", { timeout: 30_000 });
  await check(page, "profile");

  await page.evaluate(() => window.scrollTo(0, 120));
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  await followers.click();
  await expect(page).toHaveURL(new RegExp(`/players/${maya!.uid}/followers$`));
  const dialog = list(page);
  await expect(dialog.getByRole("heading", { name: "People you follow 3" })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("heading", { name: "Everyone else" })).toBeVisible();
  // Lena blocked Ada, so she is neither listed nor counted.
  await expect(dialog.getByText("Lena Brandt")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Following Sam Ortiz" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Follow Riley Chen" })).toBeVisible();
  const box = (await page.locator("dialog[open] .follow-box").boundingBox())!;
  if (width(page) < 600) {
    expect(Math.round(box.width)).toBe(width(page));
    expect(Math.round(box.height)).toBe(page.viewportSize()!.height);
    await expect(dialog.getByRole("button", { name: "Back" })).toBeVisible();
  } else {
    expect(Math.round(box.width)).toBe(460);
    await expect(dialog.getByRole("button", { name: "Close" })).toBeVisible();
  }
  await check(page, "followers");

  await dialog.getByRole("link", { name: "3 Following" }).click();
  await expect(page).toHaveURL(/\/following$/);
  const following = list(page, "Maya Torres, following");
  await expect(following.getByRole("heading", { name: "You both follow 1" })).toBeVisible({ timeout: 30_000 });
  // Hugo is private: a lock beside his name.
  await expect(following.locator(".follow-row", { hasText: "Hugo Vance" }).locator(".follow-lock")).toBeVisible();
  await check(page, "following");

  await following.getByRole("searchbox").fill("ril");
  await expect(following.getByText("Sam Ortiz")).toHaveCount(0, { timeout: 15_000 });
  await expect(following.getByText("Riley Chen")).toBeVisible();
  await following.getByRole("searchbox").fill("zzz");
  await expect(following.getByText("No one matches “zzz”.")).toBeVisible({ timeout: 15_000 });
  await check(page, "no-match");

  // The tabs replace each other, so one step back is the profile, scrolled as it was.
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/players/${maya!.uid}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Maya Torres" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
});

test("keyboard: into the list, Tab stays inside, Esc comes back to the link", async ({ page }) => {
  const { maya } = people;
  await openMember(page, `/players/${maya!.uid}`);
  const followers = stats(page).getByRole("link", { name: "Followers, 6" });
  await expect(followers).toBeVisible({ timeout: 30_000 });
  await followers.focus();
  await page.keyboard.press("Enter");
  await expect(list(page).getByText("Sam Ortiz")).toBeVisible({ timeout: 30_000 });
  const inside = () => page.evaluate(() => !!document.activeElement?.closest("dialog[open]"));
  expect(await inside()).toBe(true);
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    expect(await inside(), `Tab ${i + 1}`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(followers).toBeFocused();
});

test("a list address works on reload, closes to the profile, and Follow and Unfollow are saved", async ({ page }) => {
  const { maya, riley } = people;
  await openMember(page, `/players/${maya!.uid}/followers`);
  const dialog = list(page);
  await expect(dialog.getByRole("button", { name: "Follow Riley Chen" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await dialog.getByRole("button", { name: "Follow Riley Chen" }).click();
  await expect(dialog.getByRole("button", { name: "Following Riley Chen" })).toBeVisible();
  await page.waitForTimeout(2000);
  await openMember(page, `/players/${maya!.uid}/followers`);
  await list(page).getByRole("button", { name: "Following Riley Chen" }).click({ timeout: 30_000 });
  const ask = page.getByRole("dialog", { name: "Unfollow Riley Chen?" });
  await check(page, "unfollow-confirm");
  await ask.getByRole("button", { name: "Unfollow" }).click();
  await expect(list(page).getByRole("button", { name: "Follow Riley Chen" })).toBeVisible();
  // A row opens that player, and back returns to the list.
  await list(page).getByRole("link", { name: /Riley Chen/ }).click();
  await expect(page).toHaveURL(new RegExp(`/players/${riley!.uid}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Riley Chen" })).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect(list(page).getByText("Sam Ortiz")).toBeVisible({ timeout: 30_000 });
  await list(page).getByRole("button", { name: width(page) < 600 ? "Back" : "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/players/${maya!.uid}$`));
  await expect(page.getByRole("heading", { level: 1, name: "Maya Torres" })).toBeVisible();
});

test("a private player: plain counts and line, the notice before and after asking, and a refused list", async ({ page }) => {
  const { dev } = people;
  await openMember(page, `/players/${dev!.uid}`);
  await expect(page.getByText("Follow Dev to see their posts, teams, stats, followers and following. They'll get a request to accept.")).toBeVisible({ timeout: 30_000 });
  await expect(stats(page).getByRole("link")).toHaveCount(0);
  // The server's count: the card has Posts beside Followers and Following.
  await expect(stats(page).getByRole("listitem")).toHaveCount(3, { timeout: 30_000 });
  await expect(stats(page).getByRole("listitem").first()).toHaveText(/^2\s*Posts$/);
  await expect(page.locator(".followed-by")).toContainText("Followed by", { timeout: 30_000 });
  await expect(page.locator("a.followed-by")).toHaveCount(0);
  await check(page, "private-locked");
  await page.getByRole("button", { name: "Ask to follow" }).click();
  await expect(page.getByText("Request sent. You'll see their posts, teams, stats and lists once Dev accepts.")).toBeVisible({ timeout: 15_000 });
  await check(page, "private-requested");
  await openMember(page, `/players/${dev!.uid}/followers`);
  const dialog = page.getByRole("dialog", { name: "Dev Nair, followers" });
  await expect(dialog.getByText("Dev's followers and following are only shown to people they approve.")).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("listitem")).toHaveCount(0);
  await check(page, "private-refused");
});

test("a private player who accepted you: links, and the list opens", async ({ page }) => {
  const { nia } = people;
  await openMember(page, `/players/${nia!.uid}`);
  await stats(page).getByRole("link", { name: "Followers, 2" }).click({ timeout: 30_000 });
  const dialog = page.getByRole("dialog", { name: "Nia Cole, followers" });
  // Sam, whom Ada follows, and Ada herself (no button on her own row).
  await expect(dialog.getByRole("button", { name: "Following Sam Ortiz" })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.locator(".follow-row", { hasText: "Ada Rivers" })).toBeVisible();
  await expect(dialog.locator(".follow-row", { hasText: "Ada Rivers" }).getByRole("button")).toHaveCount(0);
  await check(page, "private-approved");
});

test("blocked: the list address says it isn't available, with a way back", async ({ page }) => {
  const { blocker } = people;
  await openMember(page, `/players/${blocker!.uid}/followers`);
  await expect(page.getByText("This list isn't available.")).toBeVisible({ timeout: 30_000 });
  await check(page, "blocked");
  await page.getByRole("button", { name: "Back to profile" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Lena Brandt" })).toBeVisible();
});

test("your own followers: both groups, the row menu, and removing with a confirmation", async ({ page }) => {
  const w = world();
  await openMember(page, `/players/${w.users.ada.uid}`);
  await stats(page).getByRole("link", { name: "Followers, 3" }).click({ timeout: 30_000 });
  const dialog = list(page, "Your followers");
  await expect(dialog.getByRole("heading", { name: "You follow each other 1" })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("heading", { name: "You don't follow them yet 2" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove Ben Okafor" })).toBeVisible();
  await check(page, "own-followers");

  // The last row's menu is on screen and Esc closes only the menu.
  const more = dialog.getByRole("button", { name: /^More options for/ }).last();
  await more.click();
  const item = page.getByRole("menuitem", { name: "Remove follower" });
  await expect(item).toBeInViewport({ ratio: 1 });
  await check(page, "own-row-menu");
  await page.keyboard.press("Escape");
  await expect(item).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(more).toBeFocused();

  const name = (await more.getAttribute("aria-label"))!.replace("More options for ", "");
  await more.click();
  await item.click();
  await check(page, "remove-confirm");
  await page.getByRole("dialog", { name: `Remove ${name}?` }).getByRole("button", { name: "Remove" }).click();
  await expect(dialog.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
  await expect(dialog.getByRole("searchbox")).toBeFocused();
  await page.waitForTimeout(2000);
  await openMember(page, `/players/${w.users.ada.uid}/followers`);
  await expect(dialog.getByRole("button", { name: "Remove Ben Okafor" })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
});

// The owner: "if I click on following or followers in my profile and navigate back on mobile I see a blank screen".
for (const [which, opens] of [["Followers", /\/players\/[^/]+\/followers$/], ["Following", /\/settings\/following$/]] as const) {
  test(`your own profile, ${which}, browser back: the profile is there`, async ({ page }) => {
    const w = world();
    await openMember(page, `/players/${w.users.ada.uid}`);
    const link = stats(page).getByRole("link", { name: new RegExp(`^${which}, `) });
    await expect(link).toBeVisible({ timeout: 30_000 });
    await link.click();
    await expect(page).toHaveURL(opens, { timeout: 30_000 });
    await page.waitForTimeout(3000);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/players/${w.users.ada.uid}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Ada Rivers" })).toBeVisible({ timeout: 30_000 });
    await expect(stats(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit profile" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.screenshot({ path: `${shots}/back-from-${which.toLowerCase()}-${width(page)}.png` });
  });
}

test("320 px and 200% text: nothing scrolls sideways and the buttons stay usable", async ({ page }) => {
  const { maya, dev } = people;
  await page.setViewportSize({ width: 320, height: 700 });
  for (const zoom of ["100%", "200%"]) {
    await openMember(page, `/players/${maya!.uid}/followers`);
    await page.addStyleTag({ content: `html { font-size: ${zoom} !important; }` });
    const dialog = list(page);
    await expect(dialog.getByRole("button", { name: "Following Sam Ortiz" })).toBeVisible({ timeout: 30_000 });
    await noSideScroll(page, `list 320 ${zoom}`);
    await page.screenshot({ path: `${shots}/followers-320-${zoom.replace("%", "")}.png` });
  }
  await openMember(page, `/players/${dev!.uid}`);
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await expect(page.locator(".followed-by")).toBeVisible({ timeout: 30_000 });
  await noSideScroll(page, "profile 320 200%");
});

test("signed out: a list address asks to log in and reads no list", async ({ browser, baseURL }) => {
  const { maya } = people;
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL });
  const page = await context.newPage();
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/v1\/players\//.test(r.url())) asked.push(r.url());
  });
  const path = `/players/${maya!.uid}/followers`;
  await page.goto(path);
  await expect(page.getByRole("link", { name: "Log in" }).last()).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(path)}`, { timeout: 60_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(asked).toEqual([]);
  await context.close();
});
