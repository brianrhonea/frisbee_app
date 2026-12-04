// Renders the cover designs (assets/covers/<id>.svg) to WebP: <id>.webp at
// 1500x500 and <id>.thumb.webp at 600x200 (quality ~85).
//
// It uses the Playwright Chromium already installed for apps/web (no new
// dependency). Run from the repo root after `pnpm install`:
//   node packages/shared/scripts/render-covers.mjs
// Chromium's canvas encodes the WebP, so the output is reproducible only for
// the same Chromium build; re-run it only when a source SVG changes.
import { createRequire } from "node:module";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../assets/covers/", import.meta.url));
const webRequire = createRequire(fileURLToPath(new URL("../../../apps/web/package.json", import.meta.url)));
const { chromium } = webRequire("@playwright/test");

const quality = 0.85;
const sizes = [
  { suffix: ".webp", width: 1500, height: 500 },
  { suffix: ".thumb.webp", width: 600, height: 200 },
];

const files = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent("<!doctype html><html><body></body></html>");
  for (const file of files) {
    const id = file.slice(0, -4);
    const svg = readFileSync(dir + file, "utf8");
    for (const { suffix, width, height } of sizes) {
      const data = await page.evaluate(
        async ({ svg, width, height, quality }) => {
          const img = new Image();
          img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
          await img.decode();
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          const url = canvas.toDataURL("image/webp", quality);
          if (!url.startsWith("data:image/webp")) throw new Error("This browser can't encode WebP.");
          return url.slice(url.indexOf(",") + 1);
        },
        { svg, width, height, quality },
      );
      const bytes = Buffer.from(data, "base64");
      writeFileSync(dir + id + suffix, bytes);
      console.log(`${id}${suffix}  ${width}x${height}  ${bytes.length} bytes`);
    }
  }
} finally {
  await browser.close();
}
