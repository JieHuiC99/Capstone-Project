// Relay the phone's API requests to Django on this laptop, without any firewall change.
//
// Django listens on 127.0.0.1 only (loopback is never filtered by Windows Firewall and
// triggers no "Allow access?" prompt). This relay runs on Node.js, which already has
// its own inbound rule from installation, and forwards requests to Django unchanged.
// Uses only Node's built-in http module (no packages). Logs no headers or tokens.
//
// Usage: node scripts/api-relay.mjs [listenPort=8000] [djangoPort=8001]
import http from "node:http";

const LISTEN_PORT = Number(process.argv[2] ?? 8000);
const DJANGO_PORT = Number(process.argv[3] ?? 8001);
const DJANGO_HOST = "127.0.0.1";

const server = http.createServer((req, res) => {
  // One line per request (method, path without query, status, time). No headers, tokens or bodies.
  const started = Date.now();
  const path = (req.url ?? "").split("?")[0];
  res.on("finish", () => {
    const time = new Date().toTimeString().slice(0, 8);
    console.log(`${time} ${req.method} ${path} ${res.statusCode} ${Date.now() - started} ms`);
  });
  const upstream = http.request(
    {
      host: DJANGO_HOST,
      port: DJANGO_PORT,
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

server.listen(LISTEN_PORT, "0.0.0.0", () => {
  console.log(`API relay: phone -> http://0.0.0.0:${LISTEN_PORT} -> Django ${DJANGO_HOST}:${DJANGO_PORT}`);
});
