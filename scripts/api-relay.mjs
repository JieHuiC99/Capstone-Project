// Relay the phone's API requests to Django on this laptop, without any firewall change.
//
// Django listens on 127.0.0.1 only (loopback is never filtered by Windows Firewall and
// triggers no "Allow access?" prompt). This relay runs on Node.js, which already has
// its own inbound rule from installation, and forwards requests to Django unchanged.
// Uses only Node's built-in http and net modules (no packages). Logs no headers or tokens.
//
// WebSocket upgrades (live rooms, FR-LIVE-02) on /live/ws are forwarded byte for byte to
// the realtime service on 127.0.0.1:<realtimePort> when one is given; otherwise refused.
//
// One-origin mode (hosted evaluator demo, ADR-022): with a web root, the relay is the only
// public port. /api/ and /admin/ go to Django, /static/ is served from Django's collected
// static files, /live/ws goes to realtime, and every other GET is the app's static web export.
// Without a web root, every request goes to Django exactly as before.
//
// Usage: node scripts/api-relay.mjs [listenPort=8000] [djangoPort=8001] [realtimePort]
//   env RELAY_HOST (default 0.0.0.0), RELAY_WEB_ROOT (mobile/dist), RELAY_STATIC_ROOT
import http from "node:http";
import net from "node:net";
import { pathToFileURL } from "node:url";

import { webHandler } from "./serve-web.mjs";

const UPSTREAM_HOST = "127.0.0.1";
export const WS_PATH = "/live/ws";

function logLine(method, path, status, started) {
  const time = new Date().toTimeString().slice(0, 8);
  console.log(`${time} ${method} ${path} ${status} ${Date.now() - started} ms`);
}

function refuse(socket, status, reason) {
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/** Paths that belong to Django when the relay also serves the web app. */
export const isDjangoPath = (path) => path.startsWith("/api/") || path.startsWith("/admin");

export function createRelay({
  djangoPort,
  realtimePort = null,
  webRoot = null,
  staticRoot = null,
  quiet = false,
}) {
  const log = quiet ? () => {} : logLine;
  const web = webRoot ? webHandler(webRoot) : null;
  const djangoStatic = staticRoot ? webHandler(staticRoot) : null;

  const server = http.createServer((req, res) => {
    // One line per request (method, path without query, status, time). No headers, tokens or bodies.
    const started = Date.now();
    const path = (req.url ?? "").split("?")[0];
    res.on("finish", () => log(req.method, path, res.statusCode, started));
    res.on("close", () => {
      if (!res.writableFinished) log(req.method, path, "aborted (connection closed early)", started);
    });
    if (web && !isDjangoPath(path)) {
      if (djangoStatic && path.startsWith("/static/")) {
        req.url = req.url.slice("/static".length) || "/";
        return djangoStatic(req, res);
      }
      return web(req, res);
    }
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

  // WebSocket: replay the handshake to the realtime service, then pipe both ways. The
  // service checks the token itself (it arrives in the first message, never in the URL).
  server.on("upgrade", (req, socket, head) => {
    const started = Date.now();
    const path = (req.url ?? "").split("?")[0];
    socket.on("error", () => {});
    if (!realtimePort || path !== WS_PATH) {
      log("WS", path, 404, started);
      refuse(socket, 404, "Not Found");
      return;
    }
    const upstream = net.connect(realtimePort, UPSTREAM_HOST, () => {
      const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (head?.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
      log("WS", path, "open", started);
    });
    upstream.setNoDelay(true);
    socket.setNoDelay(true);
    upstream.on("error", () => {
      if (!socket.destroyed && socket.bytesWritten === 0) refuse(socket, 502, "Bad Gateway");
      else socket.destroy();
    });
    upstream.on("close", () => socket.destroy());
    socket.on("close", () => {
      upstream.destroy();
      log("WS", path, "closed", started);
    });
  });

  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const listenPort = Number(process.argv[2] ?? 8000);
  const djangoPort = Number(process.argv[3] ?? 8001);
  const realtimePort = process.argv[4] ? Number(process.argv[4]) : null;
  const host = process.env.RELAY_HOST || "0.0.0.0";
  const webRoot = process.env.RELAY_WEB_ROOT || null;
  const staticRoot = process.env.RELAY_STATIC_ROOT || null;
  createRelay({ djangoPort, realtimePort, webRoot, staticRoot }).listen(listenPort, host, () => {
    const ws = realtimePort ? `; ${WS_PATH} -> ${UPSTREAM_HOST}:${realtimePort}` : "";
    const site = webRoot ? `; web app from ${webRoot}` : "";
    console.log(
      `API relay: http://${host}:${listenPort} -> Django ${UPSTREAM_HOST}:${djangoPort}${ws}${site}`,
    );
  });
}
