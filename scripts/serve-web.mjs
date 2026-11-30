// Serve the app's static web export (mobile/dist) on 127.0.0.1 for the laptop side of a live
// room (ADR-020). Node built-ins only; localhost only, so no firewall rule is involved.
//   node scripts/serve-web.mjs [port=8085] [root=mobile/dist]
//
// Expo's static export writes one HTML file per route: groups like "(tabs)" do not appear in
// the URL, and dynamic routes are files such as "live/[id].html". The resolver below maps a
// URL path to the right file the same way, and answers anything unknown with +not-found.html.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".map": "application/json",
};

const isFile = (p) => existsSync(p) && statSync(p).isFile();
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

/** The export file for a route path, or null. */
export function resolveRoute(root, urlPath) {
  const segments = urlPath.split("/").filter(Boolean).map(decodeURIComponent);
  if (segments.some((s) => s === ".." || s.includes(sep) || s.includes("/"))) return null;
  // Assets and bundles: exact files only.
  const direct = normalize(join(root, ...segments));
  if (!direct.startsWith(resolve(root))) return null;
  if (isFile(direct)) return direct;
  return match(root, segments);
}

function entries(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function match(dir, segments) {
  if (segments.length === 0) {
    const index = join(dir, "index.html");
    if (isFile(index)) return index;
    for (const name of entries(dir)) {
      if (/^\(.+\)$/.test(name) && isDir(join(dir, name))) {
        const found = match(join(dir, name), []);
        if (found) return found;
      }
    }
    return null;
  }
  const [head, ...rest] = segments;
  const names = entries(dir);
  const candidates = [
    ...names.filter((n) => n === head || n === `${head}.html`),
    ...names.filter((n) => /^\[[^.\]]+\](\.html)?$/.test(n)),
  ];
  for (const name of candidates) {
    const path = join(dir, name);
    if (name.endsWith(".html")) {
      if (rest.length === 0 && isFile(path)) return path;
    } else if (isDir(path)) {
      const found = match(path, rest);
      if (found) return found;
    }
  }
  // Groups such as "(tabs)" are invisible in the URL.
  for (const name of names) {
    if (/^\(.+\)$/.test(name) && isDir(join(dir, name))) {
      const found = match(join(dir, name), segments);
      if (found) return found;
    }
  }
  return null;
}

/** A request handler that serves the export in `root` (used here and by api-relay.mjs). */
export function webHandler(root) {
  const base = resolve(root);
  return (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end();
      return;
    }
    const path = new URL(req.url, "http://x").pathname;
    const file = resolveRoute(base, path);
    const target = file ?? join(base, "+not-found.html");
    if (!isFile(target)) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
      return;
    }
    res.writeHead(file ? 200 : 404, {
      "Content-Type": TYPES[extname(target)] ?? "application/octet-stream",
      "Cache-Control": target.includes(`${sep}_expo${sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
    });
    res.end(req.method === "HEAD" ? undefined : readFileSync(target));
  };
}

export function createWebServer({ root, port = 8085, host = "127.0.0.1" }) {
  const server = createServer(webHandler(root));
  return new Promise((ok) => server.listen(port, host, () => ok(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 8085);
  const root = process.argv[3] ?? join(fileURLToPath(new URL("..", import.meta.url)), "mobile", "dist");
  if (!isFile(join(root, "index.html"))) {
    console.error(`No web export in ${root}. Run: cd mobile; npx expo export --platform web`);
    process.exit(1);
  }
  await createWebServer({ root, port });
  console.log(`Lotl web on http://127.0.0.1:${port} (localhost only), serving ${root}`);
}
