// Copies MediaPipe Tasks Vision (its ES module and WebAssembly runtime) into public/ so the web app
// serves it itself (ADR-030): the camera AR detector then needs no outside CDN. The module is loaded
// at runtime rather than bundled, because Metro cannot bundle its dynamic import().
// Runs after `npm install` / `npm ci`.
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(root, "node_modules", "@mediapipe", "tasks-vision");
const from = join(pkg, "wasm");
const to = join(root, "public", "mediapipe");

if (!existsSync(from)) {
  console.warn("[copy-ar-assets] @mediapipe/tasks-vision is not installed; skipping");
} else {
  mkdirSync(to, { recursive: true });
  for (const file of readdirSync(from)) cpSync(join(from, file), join(to, file));
  cpSync(join(pkg, "vision_bundle.mjs"), join(to, "vision_bundle.mjs"));
  cpSync(join(pkg, "LICENSE"), join(to, "LICENSE"));
  console.log(`[copy-ar-assets] copied MediaPipe Tasks Vision to public/mediapipe`);
}
