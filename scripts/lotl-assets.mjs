// Cut the Lotl mascot poses out of their white background and make the app copies (ADR-012).
//
//   node scripts/lotl-assets.mjs
//
// Reads   docs/brand/mascot/lotl-<emotion>.png  (512 px; white or already transparent background)
// Writes  docs/brand/mascot/lotl-<emotion>.png  (512 px master, transparent)
//         mobile/assets/lotl/lotl-<emotion>.png (320 px: 160 dp at 2x density)
//
// Uses jimp-compact, which Expo already installs (pure JavaScript, MIT), so there is no new
// dependency and no native code for Smart App Control to block (ADR-006). Re-running is safe:
// pixels that are already transparent or partly transparent are left alone.

import { mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(repo, "mobile", "package.json"));
const Jimp = require("jimp-compact");

const MASTERS = join(repo, "docs", "brand", "mascot");
const APP = join(repo, "mobile", "assets", "lotl");
const APP_SIZE = 320;
const WHITE_MIN = 226; // a pixel is "background white" if every channel is at least this ...
const WHITE_SPREAD = 22; // ... and it is nearly grey (not the pale pink of the body)
const ENCLOSED_GAP = 350; // enclosed white areas larger than this (gaps under an arm) are background

/** Make the white background transparent; return the image (changed in place). */
export function cutOut(image) {
  const { data, width: w, height: h } = image.bitmap;
  const at = (x, y) => (y * w + x) * 4;
  const isWhite = (i) => {
    if (data[i + 3] < 10) return true; // already transparent
    const r = data[i], g = data[i + 1], b = data[i + 2];
    return Math.min(r, g, b) >= WHITE_MIN && Math.max(r, g, b) - Math.min(r, g, b) <= WHITE_SPREAD;
  };

  // 1. Flood-fill the white background from the edges.
  const bg = new Uint8Array(w * h);
  const fill = (seeds) => {
    const stack = [...seeds];
    const region = [];
    while (stack.length) {
      const p = stack.pop();
      if (bg[p]) continue;
      const x = p % w, y = (p - x) / w;
      if (!isWhite(at(x, y))) continue;
      bg[p] = 1;
      region.push(p);
      if (x > 0) stack.push(p - 1);
      if (x < w - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - w);
      if (y < h - 1) stack.push(p + w);
    }
    return region;
  };
  const edges = [];
  for (let x = 0; x < w; x++) edges.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) edges.push(y * w, y * w + w - 1);
  fill(edges);

  // 2. Large white areas enclosed by the outline (between an arm and the body) are background
  //    too; small ones (eye highlights, sparkles) stay.
  for (let p = 0; p < w * h; p++) {
    if (bg[p]) continue;
    const x = p % w, y = (p - x) / w;
    if (!isWhite(at(x, y))) continue;
    const region = fill([p]);
    if (region.length <= ENCLOSED_GAP) for (const q of region) bg[q] = 2; // keep: mark as visited
  }

  // 3. Clear the background, then soften the fringe: an opaque edge pixel next to the background
  //    gets alpha from how far it is from white, and its colour is un-mixed from white so no pale
  //    halo shows on a coloured screen.
  for (let p = 0; p < w * h; p++) if (bg[p] === 1) data[p * 4 + 3] = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x, i = p * 4;
      if (bg[p] === 1 || data[i + 3] !== 255) continue;
      const touches =
        (x > 0 && bg[p - 1] === 1) || (x < w - 1 && bg[p + 1] === 1) ||
        (y > 0 && bg[p - w] === 1) || (y < h - 1 && bg[p + w] === 1);
      if (!touches) continue;
      const lightest = Math.min(data[i], data[i + 1], data[i + 2]);
      const alpha = Math.max(0, Math.min(1, (255 - lightest) / 90));
      if (alpha >= 0.98) continue;
      for (let c = 0; c < 3; c++) {
        const unmixed = (data[i + c] - 255 * (1 - alpha)) / Math.max(alpha, 0.05);
        data[i + c] = Math.max(0, Math.min(255, Math.round(unmixed)));
      }
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  return image;
}

async function main() {
  mkdirSync(APP, { recursive: true });
  const files = readdirSync(MASTERS).filter((f) => /^lotl-[a-z]+\.png$/.test(f));
  for (const file of files) {
    const image = cutOut(await Jimp.read(join(MASTERS, file)));
    await image.deflateLevel(9).writeAsync(join(MASTERS, file));
    if (file !== "lotl-base.png") {
      await image.clone().resize(APP_SIZE, APP_SIZE, Jimp.RESIZE_BICUBIC).deflateLevel(9).writeAsync(join(APP, file));
    }
    console.log(`${file}: done`);
  }
  console.log(`${files.length} poses: masters in docs/brand/mascot, app copies in mobile/assets/lotl`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
