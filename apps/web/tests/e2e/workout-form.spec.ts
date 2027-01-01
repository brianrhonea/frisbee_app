// The workout form (docs/specifications/contracts/workout-form.md) on the preview page: a stand-in member,
// the API answered here and every database call refused, so nothing leaves the machine.
//
// The stand-in isn't signed in, so a post that gets as far as sending is refused with "You signed out": that
// message is how a submit shows here. What is sent is checked by tests/unit/workout/Composer.workout.test.tsx.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { watchErrors } from "./helpers";

const shots = "review/web/workout";

/** Page and console errors, apart from the database calls this test refuses. */
const unexpected = (seen: ReturnType<typeof watchErrors>) => seen.errors.filter((e) => !/@firebase\/firestore|net::ERR_FAILED/.test(e));

// The dev server's own badge stays out of the pictures.
const picture = (page: Page, name: string) =>
  page.locator("form.composer").screenshot({ path: `${shots}/${name}.png`, style: "nextjs-portal { display: none !important; }" });

async function openForm(page: Page, theme: "light" | "dark") {
  await page.route(/firestore\.googleapis\.com|firebaseinstallations|:8080\//, (r) => r.abort());
  await page.route("**/v1/**", async (r) => {
    await r.fulfill({ json: { tournaments: [], id: "p1", images: [] }, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
  });
  await page.addInitScript((t) => localStorage.setItem("stall10.theme", t), theme);
  await page.emulateMedia({ colorScheme: theme });
  await page.goto("/dev/composer?member=1");
  await page.getByRole("button", { name: "Workout" }).click();
  await page.getByRole("textbox", { name: "Minutes" }).fill("45");
}

const submitted = (page: Page) => page.getByRole("alert").filter({ hasText: "You signed out" });

const nameBox = (page: Page) => page.getByRole("combobox", { name: /^(First|Next) exercise$/ });

async function add(page: Page, name: string, sets: string, reps: string, weight: string) {
  await nameBox(page).fill(name);
  await nameBox(page).press("Enter");
  await page.keyboard.type(sets);
  await page.keyboard.press("Enter");
  await page.keyboard.type(reps);
  await page.keyboard.press("Enter");
  await page.keyboard.type(weight);
  await page.keyboard.press("Enter");
  await expect(nameBox(page)).toBeFocused();
}

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

async function axe(page: Page) {
  const found = await new AxeBuilder({ page }).include("form.composer").analyze();
  expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}

async function targets(page: Page) {
  const small = await page.locator(".workout-fields :is(input, select, button, [role=option])").evaluateAll((els) =>
    els
      .map((el) => ({ name: el.getAttribute("aria-label") ?? el.textContent ?? el.tagName, box: el.getBoundingClientRect() }))
      .filter((x) => x.box.width > 0 && (x.box.height < 47.5 || x.box.width < 47.5))
      .map((x) => `${x.name} ${x.box.width}x${x.box.height}`),
  );
  expect(small).toEqual([]);
}

for (const width of [320, 375, 1440]) {
  for (const theme of ["light", "dark"] as const) {
    test(`workout form ${width} ${theme}`, async ({ page }) => {
      // Tall, so the whole form sits between the fixed bars in the pictures.
      await page.setViewportSize({ width, height: 1700 });
      const seen = watchErrors(page);
      await openForm(page, theme);
      await expect(page.getByRole("combobox", { name: "Type of workout" })).toBeVisible();

      await add(page, "Back squat", "3", "5", "185 lb");
      await add(page, "Romanian deadlift", "3", "8", "135 lb");
      // Keyboard only: type, arrow to a suggestion, Enter picks it and moves to Sets.
      await nameBox(page).pressSequentially("box");
      await expect(page.getByRole("listbox", { name: "Suggested exercises" })).toBeVisible();
      await page.keyboard.press("ArrowDown");
      await noSideScroll(page);
      await axe(page);
      await targets(page);
      await picture(page, `suggestions-${width}-${theme}`);
      await page.keyboard.press("Enter");
      await expect(nameBox(page)).toHaveValue("Box jump");
      await expect(page.getByRole("textbox", { name: "Sets" })).toBeFocused();
      await page.keyboard.type("4");
      await page.keyboard.press("Enter");
      await page.keyboard.type("6");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("list", { name: "Exercises" }).getByRole("listitem")).toHaveCount(3);
      // Enter never submitted the post.
      await expect(submitted(page)).toHaveCount(0);
      await noSideScroll(page);
      await axe(page);
      await targets(page);
      await picture(page, `list-${width}-${theme}`);

      await page.getByRole("button", { name: /^Romanian deadlift/ }).click();
      await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
      await noSideScroll(page);
      await axe(page);
      await targets(page);
      await picture(page, `changing-${width}-${theme}`);
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByRole("button", { name: /^Romanian deadlift/ })).toBeFocused();

      await page.getByRole("textbox", { name: "Sets" }).fill("3");
      await page.getByRole("button", { name: "Send" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Name the exercise." })).toBeVisible();
      await expect(submitted(page)).toHaveCount(0);
      await axe(page);
      await picture(page, `error-${width}-${theme}`);

      await nameBox(page).fill("Sled push");
      await page.getByRole("button", { name: "Send" }).click();
      // Send put the name on the list first, then tried to post.
      await expect(submitted(page)).toBeVisible();
      await expect(page.getByRole("list", { name: "Exercises" }).getByRole("listitem")).toHaveText([/Back squat.*3 × 5 · 185 lb/, /Romanian deadlift.*3 × 8 · 135 lb/, /Box jump.*4 × 6/, /Sled push.*3 sets/]);
      expect(unexpected(seen)).toEqual([]);
    });
  }
}

test("workout form at 200% zoom (a 1280 window laid out at 640) and with a long name", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 450 });
  await openForm(page, "light");
  await add(page, "Single-leg Romanian deadlift with a long pause", "100", "1000", "two 24 kg bells");
  await noSideScroll(page);
  await targets(page);
  await picture(page, "zoom200");
  await page.setViewportSize({ width: 320, height: 800 });
  await noSideScroll(page);
  await picture(page, "long-name-320");
});

test("six suggestions under an empty list are all reachable at 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const seen = watchErrors(page);
  await openForm(page, "light");
  await nameBox(page).fill("b");
  const list = page.getByRole("listbox", { name: "Suggested exercises" });
  await expect(list.getByRole("option")).toHaveCount(6);
  // The typed part is bold, and the words keep their spaces.
  for (const option of await list.getByRole("option").all()) {
    await expect(option.locator("b")).toHaveText(/^b$/i);
    expect(await option.innerText()).toBe(await option.textContent());
  }
  await expect(page.getByRole("combobox", { name: "Effort" }).locator("option").first()).toHaveText("Not set");
  await noSideScroll(page);
  await targets(page);
  const last = list.getByRole("option").last();
  const name = await last.textContent();
  await last.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/six-suggestions-320.png`, style: "nextjs-portal { display: none !important; }" });
  await last.click();
  await expect(nameBox(page)).toHaveValue(name!);
  expect(unexpected(seen)).toEqual([]);
});
