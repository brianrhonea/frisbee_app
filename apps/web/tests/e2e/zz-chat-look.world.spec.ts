import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { api } from "./world/seed.mjs";
import { openMember, switchTheme } from "./helpers";
import { personFor, world } from "./worldApi";

// Threads drawn as the app draws them: a team room, a group and a one-to-one chat, at both widths, light and dark.
// E2E_SHOTS=before takes the pictures alone (for comparing with an older build).
const phase = process.env.E2E_SHOTS || "after";
const FS = process.env.FIRESTORE_EMULATOR_HOST || process.env.E2E_FIRESTORE_HOST || "127.0.0.1:8080";
let group = "";

const picture = (fill: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${fill}"/><circle cx="40" cy="32" r="14" fill="white"/><ellipse cx="40" cy="72" rx="26" ry="22" fill="white"/></svg>`)}`;

async function setPhoto(uid: string, url: string) {
  const res = await fetch(`http://${FS}/v1/projects/demo-stall10/databases/(default)/documents/profiles/${uid}?updateMask.fieldPaths=photoUrl`, {
    method: "PATCH",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ fields: { photoUrl: { stringValue: url } } }),
  });
  if (!res.ok) throw new Error(await res.text());
}

test.describe.configure({ mode: "serial" });

async function signIn() {
  const { users } = world();
  const [ada, ben, cam] = await Promise.all([users.ada, users.ben, users.cam].map((u) => personFor(u.email)));
  return { users, ada: ada!, ben: ben!, cam: cam! };
}

/** The seeded team's roles (seed.mjs), with or without the colours the pictures need. */
async function setRoles(coloured: boolean) {
  const { users, ada } = await signIn();
  await api(ada, "PUT", `/v1/teams/${world().teamId}/roles`, {
    roles: {
      coordinators: { name: "Coordinators", color: coloured ? 0xff1e88e5 : 0, position: 0, perms: ["manageTeam"] },
      handlers: { name: "Handlers", color: coloured ? 0xffe53935 : 0, position: 1, perms: [] },
    },
    memberRoles: { [users.cam.uid]: ["coordinators"], [users.ben.uid]: ["handlers"], ...(coloured && { [users.ada.uid]: ["handlers"] }) },
  });
}

/** The group's id: made once, then found again by name. */
async function huddle(): Promise<string> {
  const res = await fetch(`http://${FS}/v1/projects/demo-stall10/databases/(default)/documents:runQuery`, {
    method: "POST",
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "conversations" }], where: { fieldFilter: { field: { fieldPath: "name" }, op: "EQUAL", value: { stringValue: "Sunday Huddle" } } }, limit: 1 } }),
  });
  const found = ((await res.json()) as { document?: { name: string } }[]).find((r) => r.document)?.document?.name;
  if (found) return found.split("/").pop()!;
  const { users, ada, ben, cam } = await signIn();
  // A group takes only people who follow whoever adds them.
  for (const who of [ben, cam]) await api(who, "PUT", "/v1/follows", { type: "user", targetId: users.ada.uid }).catch(() => undefined);
  const made = (await api(ada, "POST", "/v1/conversations/groups", { name: "Sunday Huddle", members: [users.ben.uid, users.cam.uid] })) as { id: string };
  for (const [who, text] of [[ben, "Who is in for Sunday?"], [ben, "Field 3, 10am."], [ada, "I am in."], [cam, "Same here, bringing discs 🥏"]] as const) {
    await api(who, "POST", `/v1/conversations/${made.id}/messages`, { text });
  }
  return made.id;
}

test.beforeAll(async () => {
  const { users } = world();
  await setPhoto(users.ada.uid, picture("#0f766e"));
  await setPhoto(users.ben.uid, picture("#7c3aed"));
  await setPhoto(users.cam.uid, picture("#b45309"));
  await setRoles(true);
  group = await huddle();
});

// Other specs read the seeded world: put back what was changed.
test.afterAll(async () => {
  const { users } = world();
  await setRoles(false);
  for (const u of [users.ada, users.ben, users.cam]) await setPhoto(u.uid, "");
});

/** The member's newest message, read by the other two: "Seen by" and the card of who. */
async function seenCard(page: Page, project: string) {
  const { ada, ben, cam } = await signIn();
  await api(ada, "POST", `/v1/conversations/${group}/messages`, { text: "See you all there." });
  for (const who of [ben, cam]) await api(who, "POST", `/v1/conversations/${group}/read`);
  const button = page.getByRole("button", { name: "Seen by everyone" });
  await expect(button).toBeVisible({ timeout: 20_000 });
  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    await button.click();
    const card = page.getByRole("dialog", { name: "Seen by everyone" });
    await expect(card.getByRole("listitem")).toHaveText([/Ben Okafor/, /Cam Lindqvist/]);
    await page.waitForTimeout(500);
    const box = (await card.locator(".seen-card").boundingBox())!;
    const view = page.viewportSize()!;
    if (view.width <= 860) {
      // A sheet across the bottom.
      expect(box.width).toBeCloseTo(view.width, 0);
      expect(box.y + box.height).toBeCloseTo(view.height, 0);
    } else {
      // A popover just above the button.
      const at = (await button.boundingBox())!;
      expect(at.y - (box.y + box.height)).toBeGreaterThanOrEqual(0);
      expect(at.y - (box.y + box.height)).toBeLessThanOrEqual(16);
      expect(Math.abs(at.x + at.width - (box.x + box.width))).toBeLessThanOrEqual(2);
    }
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).include("dialog").analyze();
    expect(axe.violations).toEqual([]);
    await page.screenshot({ path: `../../review/web/chat-look/${project}_seen_${theme}.png` });
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await expect(button).toBeFocused();
  }
}

const views = {
  team: () => `/teams/${world().teamId}/chat?room=general`,
  group: () => `/messages?c=${group}`,
  direct: () => "/messages",
};

for (const [view, path] of Object.entries(views)) {
  test(`${view} chat looks like the app's`, async ({ page }, info) => {
    await openMember(page, path());
    if (view === "direct") await page.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: /Cam Lindqvist/ }).click();
    const thread = page.locator(".thread-body");
    await expect(thread.locator(".message").first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    for (const theme of ["light", "dark"] as const) {
      await switchTheme(page, theme);
      await page.waitForTimeout(300);
      // The thread itself (a team room sits below the team's banner).
      await page.locator(".thread").scrollIntoViewIfNeeded();
      await page.screenshot({ path: `../../review/web/chat-look/${info.project.name}_${view}_${theme}_${phase}.png` });
      if (phase === "before") continue;
      // Role colours are the team's data, shown with the app's exact value, and some are under 4.5:1
      // as text (reported to the owner), so the names they colour are left out; everything else is checked.
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude(".author-name b[style]").analyze();
      expect(axe.violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      // Nor wider than its own card, which clips what sticks out.
      expect(await page.locator(".thread").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    }
    if (phase === "before") return;
    if (view === "direct") {
      await expect(thread).toHaveClass(/bubbles/);
      await expect(thread.locator(".avatar")).toHaveCount(0);
      await expect(page.locator(".conv-head img.avatar")).toBeVisible();
      // Own bubbles reach the right edge as the others' reach the left.
      const card = (await thread.boundingBox())!;
      const mine = (await thread.locator(".message.mine .message-text").first().boundingBox())!;
      const theirs = (await thread.locator(".message:not(.mine) .message-text").first().boundingBox())!;
      expect(Math.abs(card.x + card.width - (mine.x + mine.width) - (theirs.x - card.x))).toBeLessThanOrEqual(2);
    } else {
      await expect(thread).toHaveClass(/feed/);
      await expect(thread.locator("img.avatar").first()).toBeVisible();
    }
    if (view !== "team") {
      // The header is one row: the bell and "⋯" beside the name.
      const name = (await page.locator(".conv-head h2").boundingBox())!;
      const more = (await page.getByRole("button", { name: "Conversation options" }).boundingBox())!;
      expect(Math.abs(name.y + name.height / 2 - (more.y + more.height / 2))).toBeLessThanOrEqual(4);
    }
    if (view === "team") await expect(thread.locator(".message.mine .author-name b").first()).toHaveCSS("color", "rgb(229, 57, 53)");

    // Times are two thirds of the message text, in a bubble or beside a name.
    const size = (selector: string) => thread.locator(selector).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    const time = view === "direct" ? ".message-stamp" : ".message-meta time";
    expect((await size(time)) / (await size(".message-text"))).toBeCloseTo(2 / 3, 2);
    if (view === "direct") {
      // Always their own line, however short the message.
      for (const bubble of await thread.locator(".message-text").all()) {
        const words = (await bubble.locator(".message-words").boundingBox())!;
        const stamp = (await bubble.locator(".message-stamp").boundingBox())!;
        expect(stamp.y).toBeGreaterThanOrEqual(words.y + words.height - 1);
      }
    } else {
      await expect(thread.locator(".message-stamp, .msg-ticks")).toHaveCount(0);
    }
    // A long placeholder is one line, cut with an ellipsis.
    const placeholder = await page.locator(".thread textarea").evaluate((e) => [getComputedStyle(e).whiteSpace, getComputedStyle(e, "::placeholder").textOverflow]);
    expect(placeholder).toEqual(["nowrap", "ellipsis"]);
    if (view === "group") await seenCard(page, info.project.name);
    if (view === "direct" && page.viewportSize()!.width <= 860) {
      // With the offline banner showing, the composer still sits above the tab bar.
      await page.context().setOffline(true);
      await expect(page.locator(".offline-banner")).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      const composer = (await page.locator(".thread textarea").boundingBox())!;
      const tabs = (await page.locator(".tab-bar").boundingBox())!;
      expect(composer.y + composer.height).toBeLessThanOrEqual(tabs.y);
      await page.context().setOffline(false);
    }
  });
}
