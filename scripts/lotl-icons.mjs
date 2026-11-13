// Make the Lotl app icon, Android adaptive icon, splash image, favicon and web icons (ADR-012).
//
//   node scripts/lotl-icons.mjs
//
// Source: docs/brand/mascot/lotl-base.png (the calm wave, transparent; run lotl-assets.mjs first).
// Uses jimp-compact, already installed with Expo (pure JavaScript, no native code; ADR-006).

import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(repo, "mobile", "package.json"));
const Jimp = require("jimp-compact");

const SOURCE = join(repo, "docs", "brand", "mascot", "lotl-base.png");
const OUT = join(repo, "mobile", "assets", "images");
const PUBLIC = join(repo, "mobile", "public"); // copied as-is into the web build (manifest icons)
const CREAM = 0xffe9efff; // lotlCream
const CLEAR = 0x00000000;

/** The pose scaled to `share` of a `size` square, centred on `background`. */
async function placed(pose, size, share, background) {
  const canvas = new Jimp(size, size, background);
  const target = Math.round(size * share);
  const scaled = pose.clone().contain(target, target, Jimp.RESIZE_BICUBIC);
  canvas.composite(scaled, Math.round((size - target) / 2), Math.round((size - target) / 2));
  return canvas;
}

/** White silhouette of everything visible (Android themed / monochrome icon). */
function silhouette(image) {
  const { data } = image.bitmap;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 255;
  }
  return image;
}

async function write(image, name, dir = OUT) {
  await image.deflateLevel(9).writeAsync(join(dir, name));
  console.log(`${name}: ${image.bitmap.width} px`);
}

async function main() {
  const pose = await Jimp.read(SOURCE);
  await write(await placed(pose, 1024, 0.78, CREAM), "icon.png");
  // Android adaptive icons crop to a circle or squircle: keep the pose inside the middle ~66%.
  await write(await placed(pose, 1024, 0.6, CLEAR), "android-icon-foreground.png");
  await write(new Jimp(1024, 1024, CREAM), "android-icon-background.png");
  await write(silhouette(await placed(pose, 1024, 0.6, CLEAR)), "android-icon-monochrome.png");
  await write(await placed(pose, 512, 1, CLEAR), "splash-icon.png");
  await write(await placed(pose, 48, 0.92, CREAM), "favicon.png");
  await write(await placed(pose, 192, 0.86, CREAM), "pwa-192.png", PUBLIC);
  await write(await placed(pose, 512, 0.86, CREAM), "pwa-512.png", PUBLIC);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
