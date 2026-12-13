import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// The website shell (Sprint 3 S3, N9): sidebar from 900 px, an icon rail from
// 600 to 899, the tabs as a bottom bar under 600, the page filling the window.
// Signed out (visitors keep Learn as a tab; members' order is unit-tested in
// tests/unit/AppFrame.test.tsx).

/** Clicks a link once the dev server has hydrated the page, and waits out the dev compile of the next one. */
async function clickAndWait(page: import("@playwright/test").Page, link: import("@playwright/test").Locator, url: RegExp) {
  await page.waitForTimeout(2500);
  await link.click();
  await expect(page).toHaveURL(url, { timeout: 30_000 });
}

const pagesToCheck = ["/", "/explore", "/learn", "/sign-in", "/tournaments", "/teams"];

/** Which navigation shows, from what the browser lays out. */
async function shell(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const shown = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return getComputedStyle(el).display !== "none" && r.width > 0 && r.height > 0;
    };
    const side = document.querySelector(".side-nav")?.getBoundingClientRect();
    return {
      sidebar: shown(".side-nav"),
      sideWidth: side ? Math.round(side.width) : 0,
      bottom: shown(".tab-bar"),
      aside: shown(".frame-aside"),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      labels: shown(".side-nav .side-label"),
    };
  });
}

test("the navigation fits the width and nothing scrolls sideways", async ({ page }, info) => {
  test.setTimeout(150_000); // six pages, some compiled on first visit by the dev server
  const w = page.viewportSize()!.width;
  for (const path of pagesToCheck) {
    await open(page, path);
    const s = await shell(page);
    expect(s.overflow, `${path} at ${w}`).toBeLessThanOrEqual(0);
    if (w >= 900) expect(s, `${path} at ${w}`).toMatchObject({ sidebar: true, bottom: false, labels: true });
    // The sidebar flexes with the window, between 200 and 260 px (clamp(200px, 16vw, 260px)).
    if (w >= 900) { expect(s.sideWidth, `${path} at ${w}`).toBeGreaterThanOrEqual(200); expect(s.sideWidth, `${path} at ${w}`).toBeLessThanOrEqual(260); }
    else if (w >= 600) expect(s, `${path} at ${w}`).toMatchObject({ sidebar: true, bottom: false, labels: false, sideWidth: 76 });
    else expect(s, `${path} at ${w}`).toMatchObject({ sidebar: false, bottom: true });
    // Exactly one of the two navigations is usable at a time.
    expect(s.sidebar !== s.bottom, `${path} at ${w}`).toBe(true);
  }
  void info;
});

test("the visitor header fits phones: Log in and Join free show on one line each, nothing overflows", async ({ page }) => {
  for (const theme of ["light", "dark"] as const) {
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page, "/sign-in", theme);
      const at = `${width} ${theme}`;
      const header = page.locator("header.top-bar");
      await expect(header.getByRole("link", { name: "Hylite home" }), at).toBeVisible();
      const logIn = header.getByRole("link", { name: "Log in" });
      const join = header.getByRole("link", { name: "Join free" });
      await expect(logIn, at).toBeVisible();
      await expect(join, at).toBeVisible();
      // One line: a lone word's height is a line of text (about 20 px), never two.
      const lineHeight = await logIn.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || el.getBoundingClientRect().height);
      const a = (await logIn.boundingBox())!;
      const b = (await join.boundingBox())!;
      expect(a.height, `Log in height at ${at}`).toBeLessThanOrEqual(lineHeight * 1.5);
      expect(b.height, `Join free height at ${at}`).toBeLessThanOrEqual(48);
      // Both sit inside the viewport, and the header doesn't overflow sideways.
      for (const box of [a, b]) expect(box.x + box.width, at).toBeLessThanOrEqual(width);
      // The brand never runs under the buttons and icons beside it.
      const brand = (await header.getByRole("link", { name: "Hylite home" }).boundingBox())!;
      const firstAction = (await header.locator(".header-actions > *:visible").first().boundingBox())!;
      expect(brand.x + brand.width, `brand overlaps actions at ${at}`).toBeLessThanOrEqual(firstAction.x);
      const over = await header.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(over, `header overflow at ${at}`).toBeLessThanOrEqual(0);
      const page_over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(page_over, `page overflow at ${at}`).toBeLessThanOrEqual(0);
    }
  }
});

test("each tab opens its page (visitors)", async ({ page }) => {
  await open(page, "/explore");
  const w = page.viewportSize()!.width;
  const nav = page.locator(w < 600 ? ".tab-bar" : ".side-tabs");
  const tabs = await nav.getByRole("link").evaluateAll((els) => els.map((e) => [e.textContent?.trim(), e.getAttribute("href")]));
  expect(tabs).toEqual([
    ["Discover", "/explore"],
    ["Tournaments", "/tournaments"],
    ["Pickup", "/explore?only=pickup"],
    ["Communities", "/explore?only=groups"],
    ["Learn", "/learn"],
  ]);
  await clickAndWait(page, nav.getByRole("link", { name: "Tournaments" }), /\/tournaments$/);
  await expect(nav.getByRole("link", { name: "Tournaments" })).toHaveAttribute("aria-current", "page");
});

test("Discover has a clear way to Learn, and /learn still opens", async ({ page }) => {
  await open(page, "/explore");
  await clickAndWait(page, page.getByRole("link", { name: /New to ultimate/ }), /\/learn$/);
  await expect(page.locator("main").first()).toBeVisible();
});

test("the account area is the picture or the Log in link at the top right", async ({ page }) => {
  await open(page, "/explore");
  const bar = page.locator(".top-bar");
  await expect(bar.getByRole("link", { name: /Log in|Join free/ }).first()).toBeVisible();
  const box = await bar.locator(".header-actions").boundingBox();
  const w = page.viewportSize()!.width;
  expect(box!.x + box!.width).toBeGreaterThan(w - 40);
});

test("axe: the shell has no violations (light and dark)", async ({ page }) => {
  for (const theme of ["light", "dark"] as const) {
    await open(page, "/explore", theme);
    const result = await new AxeBuilder({ page })
      .include(".skip-link")
      .include(".top-bar")
      .include(".side-nav")
      .include(".tab-bar")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(result.violations.map((v) => `${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});

test("Back returns to the same scroll position", async ({ page }) => {
  await open(page, "/explore");
  await page.evaluate(() => window.scrollTo(0, 400));
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(100);
  await clickAndWait(page, page.locator("footer a", { hasText: "About" }), /\/about$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/explore$/);
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5000 }).toBeGreaterThan(before - 60);
});

test("the bottom bar never covers the end of the page", async ({ page }) => {
  const w = page.viewportSize()!.width;
  test.skip(w >= 600, "phones only");
  await open(page, "/explore");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const gap = await page.evaluate(() => {
    const bar = document.querySelector(".tab-bar")!.getBoundingClientRect();
    const foot = document.querySelector("footer.site-footer")!.getBoundingClientRect();
    return bar.top - foot.bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(-1);
});

test("floating and sticky bars at the foot sit above the bottom tab bar", async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 600, "phones only");
  await open(page, "/explore");
  // Members' floating Post button and the voice bar only exist signed in; stand-ins
  // with their classes get the same CSS. (The game, stats and whiteboard bars load
  // their CSS with their pages; tests/unit/shellCss.test.ts checks their offsets.)
  const gaps = await page.evaluate(() => {
    const frame = document.querySelector(".frame")!;
    const hub = document.createElement("div");
    hub.className = "team-hub";
    frame.append(hub);
    const make = (cls: string, parent: Element = frame) => {
      const el = document.createElement("div");
      el.className = cls;
      el.textContent = cls;
      parent.append(el);
      return el;
    };
    const bar = document.querySelector(".tab-bar")!.getBoundingClientRect().top;
    const els = [make("fab-post"), make("voice-bar")];
    return els.map((el) => [el.className, Math.round(bar - el.getBoundingClientRect().bottom)] as const);
  });
  for (const [cls, gap] of gaps) expect(gap, cls).toBeGreaterThanOrEqual(0);
});

test("tab labels stay on one line, readable and inside their tab at 320 px and 200% text", async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 600, "phones only");
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page, "/explore");
  // 200% text on the labels; the visitor tabs have the long ones ("Tournaments", "Communities").
  await page.addStyleTag({ content: ".tab-item span { font-size: 22px !important; }" });
  const items = await page.locator(".tab-bar .tab-item").evaluateAll((els) =>
    els.map((el) => {
      const span = el.querySelector("span")!;
      const a = el.getBoundingClientRect();
      const s = span.getBoundingClientRect();
      return { label: span.textContent, h: Math.round(s.height), within: s.left >= a.left - 1 && s.right <= a.right + 1, size: getComputedStyle(span).fontSize };
    }),
  );
  expect(items.length).toBe(5);
  for (const i of items) {
    expect(i.within, `${i.label} inside its tab`).toBe(true);
    expect(i.h, `${i.label} on one line`).toBeLessThan(40);
  }
  expect((await shell(page)).overflow).toBeLessThanOrEqual(0);
});

test("normal-size tab and rail labels are at least 11 px", async ({ page }) => {
  await open(page, "/explore");
  const w = page.viewportSize()!.width;
  test.skip(w >= 900, "the full sidebar has larger labels");
  const sel = w < 600 ? ".tab-bar .tab-item span" : ".side-tabs .nav-item span";
  const sizes = await page.locator(sel).evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
  expect(sizes.length).toBeGreaterThan(3);
  for (const s of sizes) expect(s).toBeGreaterThanOrEqual(11);
});

test("sidebar links are at least 48 px high", async ({ page }) => {
  await open(page, "/explore");
  test.skip(page.viewportSize()!.width < 600, "no sidebar on phones");
  const hs = await page.locator(".side-tabs a").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(hs.length).toBeGreaterThan(3);
  for (const h of hs) expect(h).toBeGreaterThanOrEqual(48);
});

// Breakpoint edges, one project is enough: the media queries do not depend on it.
test.describe("breakpoint edges", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "laptop", "edges run once"));
  const edges: [number, "bottom" | "rail" | "side", boolean][] = [
    [599, "bottom", false],
    [600, "rail", false],
    [899, "rail", false],
    [900, "side", false],
    [1199, "side", false],
    [1200, "side", true],
  ];
  for (const [w, kind, aside] of edges) {
    test(`${w} px shows ${kind}${aside ? " and the context panel" : ""}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 800 });
      // /rankings has the right column (Home and team pages have their own).
      await open(page, "/explore");
      const s = await shell(page);
      expect(s.overflow).toBeLessThanOrEqual(0);
      expect(s.bottom).toBe(kind === "bottom");
      expect(s.sidebar).toBe(kind !== "bottom");
      if (kind === "rail") expect(s.sideWidth).toBe(76);
      if (kind === "side") { expect(s.sideWidth).toBeGreaterThanOrEqual(200); expect(s.sideWidth).toBeLessThanOrEqual(260); }
      expect(s.aside).toBe(aside);
    });
  }

  test("1920 px: the page fills the window (no 1600 px cap, owner 2026-12-12)", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await open(page, "/explore");
    const w = await page.locator(".frame").evaluate((el) => Math.round(el.getBoundingClientRect().width));
    expect(w).toBeGreaterThan(1600);
    expect(w).toBeLessThanOrEqual(1920);
    // The sidebar is at the left edge and the right panel at the right edge of the window.
    const side = await page.locator(".side-nav").evaluate((el) => Math.round(el.getBoundingClientRect().left));
    expect(side).toBeLessThanOrEqual(1);
    const aside = await page.locator(".frame-aside").evaluate((el) => Math.round(el.getBoundingClientRect().right));
    expect(aside).toBeGreaterThan(1850);
    expect((await shell(page)).overflow).toBeLessThanOrEqual(0);
  });
});

// Log in and Sign up cards (minimal restyle): the small lockup, two-step Log in, quiet icon buttons.
test.describe("Log in and Sign up pages", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "desktop", "sets its own viewports; one project is enough");
  });

  for (const path of ["/sign-in", "/sign-up"]) {
    test(`${path}: no horizontal overflow and axe clean at 320, 390 and 1440, light and dark`, async ({ page }) => {
      for (const width of [320, 390, 1440]) {
        for (const theme of ["light", "dark"] as const) {
          await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
          await open(page, path, theme);
          await expect(page.locator(".auth-card .auth-brand")).toBeVisible();
          await expect(page.locator(".auth-hero")).toHaveCount(0);
          const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(over, `${path} ${width} ${theme} overflows by ${over}px`).toBeLessThanOrEqual(0);
          const result = await new AxeBuilder({ page })
            .include(".auth-card")
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(result.violations.map((v) => `${width} ${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
        }
      }
    });
  }

  test("/sign-in: two steps in the browser, nothing looked up, Change keeps the value, a failed login says so", async ({ page }) => {
    await open(page, "/sign-in");
    await page.waitForTimeout(2500); // the dev server hydrates late
    await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
    // An empty identifier does not move on.
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
    const requests: string[] = [];
    page.on("request", (r) => {
      if (!r.url().startsWith("data:") && !new URL(r.url()).pathname.startsWith("/_next")) requests.push(r.url());
    });
    await page.getByLabel("Email or username").fill("ada@example.test");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
    await expect(page.getByLabel("Password")).toBeFocused();
    expect(requests.filter((u) => /identitytoolkit|googleapis|cloudfunctions|:8787|:8788|:9099/.test(u))).toEqual([]);
    await expect(page).toHaveURL(/\/sign-in$/);
    // The same form keeps a username field for password managers (off screen, not display:none).
    const username = page.locator('form input[autocomplete="username"]');
    await expect(username).toHaveValue("ada@example.test");
    expect(await username.evaluate((el) => getComputedStyle(el.closest(".auth-offscreen") ?? el).display)).not.toBe("none");
    await expect(page.locator('form input[autocomplete="current-password"]')).toHaveCount(1);
    await page.getByRole("button", { name: "Change" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
    await expect(page.getByLabel("Email or username")).toHaveValue("ada@example.test");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
  });

  test("/sign-up: stacked names, Google and Apple icons and one primary button", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, "/sign-up");
    const first = await page.getByLabel("First name").boundingBox();
    const last = await page.getByLabel("Last name").boundingBox();
    expect(last!.y).toBeGreaterThan(first!.y + first!.height - 1);
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Apple" })).toBeVisible();
    await expect(page.locator(".auth-card .btn-primary")).toHaveCount(1);
  });
});

// Log in on phones sits low: the lockup high, everything to use anchored above the card footer.
test.describe("Log in on phones", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "desktop", "sets its own viewports; one project is enough");
  });

  for (const [width, height] of [
    [390, 844],
    [430, 932],
  ]) {
    test(`/sign-in at ${width}x${height}: Continue and Log in sit in the lower half, the lockup in the top 40%, no overflow, axe clean`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, "/sign-in");
      await page.waitForTimeout(2500); // the dev server hydrates late
      for (const step of [1, 2]) {
        if (step === 2) {
          await page.getByLabel("Email or username").fill("alex@example.com");
          await page.getByRole("button", { name: "Continue", exact: true }).click();
          await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
        }
        const primary = await page.locator(".auth-card form > .btn-primary").boundingBox();
        const lockup = await page.locator(".auth-card .auth-brand").boundingBox();
        expect(primary!.y, `step ${step} button top`).toBeGreaterThan(height * 0.5);
        expect(lockup!.y + lockup!.height, `step ${step} lockup bottom`).toBeLessThan(height * 0.4);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over).toBeLessThanOrEqual(0);
        const result = await new AxeBuilder({ page }).include(".auth-card").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      }
    });
  }

  test("/sign-in on a short landscape phone (568x320): nothing overflows sideways and the page scrolls to the button", async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 });
    await open(page, "/sign-in");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Continue", exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeInViewport();
  });
});

// Log in's "what you can do" lines: they rotate, the form never moves, nothing overflows at 320 px or 200% zoom.
test.describe("Log in showcase", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "desktop", "sets its own viewports; one project is enough");
  });

  test("the lines rotate with motion, a bar jumps, the form stays put, and the step 2 page has none", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sign-in");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500); // the dev server hydrates late
    const active = page.locator(".auth-showcase-line.is-active");
    const button = page.getByRole("button", { name: "Continue", exact: true });
    const first = await active.textContent();
    const y = (await button.boundingBox())!.y;
    await expect.poll(async () => active.textContent(), { timeout: 8000 }).not.toBe(first);
    expect((await button.boundingBox())!.y).toBe(y);
    await page.getByRole("button", { name: "Show line 4 of 4" }).click();
    await expect(active).toHaveText("Find pickup and other teams near you.");
    expect((await button.boundingBox())!.y).toBe(y);
    // Each bar is a 44 px target.
    expect((await page.getByRole("button", { name: "Show line 1 of 4" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Focus in the field holds the lines still.
    await page.getByLabel("Email or username").focus();
    const held = await active.textContent();
    await page.waitForTimeout(4000);
    expect(await active.textContent()).toBe(held);
    await page.getByLabel("Email or username").fill("alex@example.com");
    await button.click();
    await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
    await expect(page.locator(".auth-showcase")).toHaveCount(0);
  });

  test("axe clean while animating, and nothing overflows at 320 px or 200% text, light and dark", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
      // The site keeps a saved choice per browser context; this loop reuses one, so clear it to resolve afresh.
      await page.addInitScript(() => {
        try {
          localStorage.removeItem("stall10.theme");
        } catch {}
      });
      for (const width of [320, 160]) {
        // 160 css px is a 320 px phone at 200% zoom.
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/sign-in");
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(1500);
        // The showcase itself (not the site header, which is not part of this change) stays inside the screen.
        const out = await page.evaluate(() => {
          const w = document.documentElement.clientWidth;
          return Array.from(document.querySelectorAll(".auth-showcase, .auth-showcase *"))
            .filter((el) => !el.closest(".sr-only") && el.getBoundingClientRect().right > w + 0.5)
            .map((el) => el.className);
        });
        expect(out, `${theme} ${width}px`).toEqual([]);
        if (width === 320) {
          const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(over, `${theme} ${width}px`).toBeLessThanOrEqual(0);
          const result = await new AxeBuilder({ page }).include(".auth-card").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
          expect(result.violations.map((v) => `${theme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
        }
      }
    }
  });
});
