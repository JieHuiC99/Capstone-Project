// Relay the phone's API requests to Django on this laptop, without any firewall change.
//
// Django listens on 127.0.0.1 only (loopback is never filtered by Windows Firewall and
// triggers no "Allow access?" prompt). This relay runs on Node.js, which already has
// its own inbound rule from installation, and forwards requests to Django unchanged.
// Uses only Node's built-in http module (no packages). Logs no headers or tokens.
//
// One-origin mode (public link to the laptop, ADR-022): with a web root, the relay is the only
// public port. /api/ and /admin/ go to Django and every other GET is the app's static web
// export. Without a web root, every request goes to Django.
//
// Usage: node scripts/api-relay.mjs [listenPort=8000] [djangoPort=8001]
//   env RELAY_HOST (default 0.0.0.0), RELAY_WEB_ROOT (mobile/dist)
import http from "node:http";
import { pathToFileURL } from "node:url";

import { webHandler } from "./serve-web.mjs";

const UPSTREAM_HOST = "127.0.0.1";

function logLine(method, path, status, started) {
  const time = new Date().toTimeString().slice(0, 8);
  console.log(`${time} ${method} ${path} ${status} ${Date.now() - started} ms`);
}

/** Paths that belong to Django when the relay also serves the web app. */
export const isDjangoPath = (path) => path.startsWith("/api/") || path.startsWith("/admin");

export function createRelay({ djangoPort, webRoot = null, quiet = false }) {
  const log = quiet ? () => {} : logLine;
  const web = webRoot ? webHandler(webRoot) : null;

  return http.createServer((req, res) => {
    // One line per request (method, path without query, status, time). No headers, tokens or bodies.
    const started = Date.now();
    const path = (req.url ?? "").split("?")[0];
    res.on("finish", () => log(req.method, path, res.statusCode, started));
    res.on("close", () => {
      if (!res.writableFinished) log(req.method, path, "aborted (connection closed early)", started);
    });
    if (web && !isDjangoPath(path)) return web(req, res);
    const upstream = http.request(
      {
        host: UPSTREAM_HOST,
        port: djangoPort,
        method: req.method,
        path: req.url,
        headers: req.headers, // includes Host, so Django's ALLOWED_HOSTS still applies
      },
      (reply) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) {
        res.writeHead(502, { "Content-Type": "application/json" });
      }
      res.end(JSON.stringify({ detail: "The API on the laptop is not running.", code: "api_down" }));
    });
    req.pipe(upstream); // streams bodies, including voice uploads
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const listenPort = Number(process.argv[2] ?? 8000);
  const djangoPort = Number(process.argv[3] ?? 8001);
  const host = process.env.RELAY_HOST || "0.0.0.0";
  const webRoot = process.env.RELAY_WEB_ROOT || null;
  createRelay({ djangoPort, webRoot }).listen(listenPort, host, () => {
    const site = webRoot ? `; web app from ${webRoot}` : "";
    console.log(`API relay: http://${host}:${listenPort} -> Django ${UPSTREAM_HOST}:${djangoPort}${site}`);
  });
}
