// One-off helper (not a test): saves screenshots of key signed-out pages at 1280 and 1920.
// Usage: node tests/e2e/shots-fluid.mjs <before|after> [baseURL]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const label = process.argv[2] ?? "after";
const base = process.argv[3] ?? "http://localhost:3010";
const pages = { home: "/", explore: "/explore", learn: "/learn", teams: "/teams", tournaments: "/tournaments", privacy: "/privacy", signin: "/sign-in" };
const dir = new URL("../../review/fluid/", import.meta.url);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
for (const width of [1280, 1920]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  for (const [name, path] of Object.entries(pages)) {
    await page.goto(base + path, { waitUntil: "load", timeout: 90_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: new URL(`${name}-${width}-${label}.png`, dir).pathname.replace(/^\/([A-Za-z]:)/, "$1") });
  }
  await ctx.close();
}
await browser.close();
