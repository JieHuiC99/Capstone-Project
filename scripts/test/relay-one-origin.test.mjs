// NFR-ACCESS-01 (ADR-022): in the hosted demo the relay is the only public port. /api/ and
// /admin/ reach Django, /static/ is Django's collected static files, everything else is the web
// export. Built-ins only; a fake Django and temporary export folders.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

import { createRelay, isDjangoPath } from "../api-relay.mjs";

const listen = (server) =>
  new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = (server) =>
  new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });

let django;
let relay;
let base;
const djangoSeen = [];

before(async () => {
  const web = mkdtempSync(join(tmpdir(), "lotl-web-"));
  writeFileSync(join(web, "index.html"), "<html>home</html>");
  writeFileSync(join(web, "+not-found.html"), "<html>missing</html>");
  mkdirSync(join(web, "(tabs)"));
  writeFileSync(join(web, "(tabs)", "review.html"), "<html>review</html>");
  const staticDir = mkdtempSync(join(tmpdir(), "lotl-static-"));
  mkdirSync(join(staticDir, "admin"));
  writeFileSync(join(staticDir, "admin", "base.css"), "body{}");

  django = http.createServer((req, res) => {
    djangoSeen.push(req.url);
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ path: req.url }));
  });
  const djangoPort = await listen(django);
  relay = createRelay({ djangoPort, webRoot: web, staticRoot: staticDir, quiet: true });
  base = `http://127.0.0.1:${await listen(relay)}`;
});

after(async () => {
  await Promise.all([close(relay), close(django)]);
});

test("NFR_ACCESS_01 API and admin requests still go to Django", async () => {
  const api = await (await fetch(`${base}/api/health/?x=1`)).json();
  assert.equal(api.path, "/api/health/?x=1");
  const admin = await (await fetch(`${base}/admin/`)).json();
  assert.equal(admin.path, "/admin/");
});

test("NFR_ACCESS_01 the web app is served from the same origin", async () => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /home/);
  const review = await fetch(`${base}/review`);
  assert.match(await review.text(), /review/, "route groups are invisible in the URL");
  const missing = await fetch(`${base}/no-such-page`);
  assert.equal(missing.status, 404);
  assert.ok(!djangoSeen.some((p) => p.startsWith("/review") || p === "/"), "web paths never reach Django");
});

test("NFR_ACCESS_01 Django's collected static files are served under /static/", async () => {
  const css = await fetch(`${base}/static/admin/base.css`);
  assert.equal(css.status, 200);
  assert.equal(await css.text(), "body{}");
});

test("NFR_ACCESS_01 only /api/ and /admin are Django paths", () => {
  assert.ok(isDjangoPath("/api/me/"));
  assert.ok(isDjangoPath("/admin/login/"));
  assert.ok(!isDjangoPath("/apiary"));
  assert.ok(!isDjangoPath("/live/abc"));
});
