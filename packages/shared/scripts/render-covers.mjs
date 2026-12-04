// Renders the cover designs to WebP in assets/covers/: <id>.webp at 1500x500
// and <id>.thumb.webp at 600x200, and writes assets/covers/fallbacks.json
// (each design's average colour, "#rrggbb", copied into covers.ts).
//
// Two kinds of source:
//   - vector: assets/covers/<id>.svg, encoded at quality 0.85
//   - raster: assets/covers/sources/<id>.webp (3000x1000 masters), scaled
//     down with the canvas's high-quality (Lanczos-class) resampling, quality 0.82
//
// It uses the Playwright Chromium already installed for apps/web (no new
// dependency). Run from the repo root after `pnpm install`:
//   node packages/shared/scripts/render-covers.mjs            (raster sources only)
//   node packages/shared/scripts/render-covers.mjs --svg      (also the SVG designs)
//   node packages/shared/scripts/render-covers.mjs --svg id1 id2   (only those ids)
// Chromium's canvas encodes the WebP, so the output is reproducible only for
// the same Chromium build; re-render SVG designs only when a source changes
// (the committed outputs are the reference). The fallback colours are always
// recomputed from the committed <id>.webp of every design, so they never
// depend on re-encoding.
import { createRequire } from "node:module";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../assets/covers/", import.meta.url));
const webRequire = createRequire(fileURLToPath(new URL("../../../apps/web/package.json", import.meta.url)));
const { chromium } = webRequire("@playwright/test");

const args = process.argv.slice(2);
const withSvg = args.includes("--svg");
const only = args.filter((a) => !a.startsWith("--"));

const sizes = [
  { suffix: ".webp", width: 1500, height: 500 },
  { suffix: ".thumb.webp", width: 600, height: 200 },
];

const svgIds = readdirSync(dir).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4)).sort();
const rasterIds = existsSync(dir + "sources")
  ? readdirSync(dir + "sources").filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5)).sort()
  : [];
const wanted = (id) => only.length === 0 || only.includes(id);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent("<!doctype html><html><body></body></html>");

  // Draws [src] (a data: URL) to a width x height canvas and returns it as WebP base64.
  const encode = (src, width, height, quality) =>
    page.evaluate(
      async ({ src, width, height, quality }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, width, height);
        const url = canvas.toDataURL("image/webp", quality);
        if (!url.startsWith("data:image/webp")) throw new Error("This browser can't encode WebP.");
        return url.slice(url.indexOf(",") + 1);
      },
      { src, width, height, quality },
    );

  const jobs = [];
  if (withSvg) {
    for (const id of svgIds.filter(wanted)) {
      const svg = readFileSync(dir + id + ".svg", "utf8");
      jobs.push({ id, src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg), quality: 0.85 });
    }
  }
  for (const id of rasterIds.filter(wanted)) {
    const b64 = readFileSync(dir + "sources/" + id + ".webp").toString("base64");
    jobs.push({ id, src: "data:image/webp;base64," + b64, quality: 0.82 });
  }
  for (const { id, src, quality } of jobs) {
    for (const { suffix, width, height } of sizes) {
      const bytes = Buffer.from(await encode(src, width, height, quality), "base64");
      writeFileSync(dir + id + suffix, bytes);
      console.log(`${id}${suffix}  ${width}x${height}  ${bytes.length} bytes`);
    }
  }

  // Average colour of every design's committed 1500x500 image.
  const fallbacks = {};
  for (const id of [...new Set([...svgIds, ...rasterIds])].sort()) {
    const src = "data:image/webp;base64," + readFileSync(dir + id + ".webp").toString("base64");
    fallbacks[id] = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 1500;
      canvas.height = 500;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, 1500, 500);
      const d = ctx.getImageData(0, 0, 1500, 500).data;
      let r = 0, g = 0, b = 0;
      const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const hex = (v) => Math.round(v / n).toString(16).padStart(2, "0");
      return "#" + hex(r) + hex(g) + hex(b);
    }, src);
  }
  writeFileSync(dir + "fallbacks.json", JSON.stringify(fallbacks, null, 2) + "\n");
  console.log(`fallbacks.json  ${Object.keys(fallbacks).length} designs`);
} finally {
  await browser.close();
}
