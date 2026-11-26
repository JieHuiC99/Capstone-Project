// The laptop's web server maps routes to Expo's static export files (FR-LIVE-01, ADR-020).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createWebServer, resolveRoute } from "../serve-web.mjs";

let root;
let server;
let base;

before(async () => {
  root = mkdtempSync(join(tmpdir(), "lotl-web-"));
  const files = {
    "index.html": "home",
    "+not-found.html": "missing",
    "(tabs)/learn.html": "learn",
    "live/index.html": "live start",
    "live/[id].html": "live room",
    "live/summary/[id].html": "live summary",
    "_expo/static/js/web/app.js": "js",
  };
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(root, name, ".."), { recursive: true });
    writeFileSync(join(root, name), body);
  }
  server = await createWebServer({ root, port: 0 });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const get = async (path) => {
  const res = await fetch(base + path);
  return [res.status, await res.text()];
};

test("FR_LIVE_01 routes map to export files, groups and dynamic segments included", async () => {
  assert.deepEqual(await get("/"), [200, "home"]);
  assert.deepEqual(await get("/learn"), [200, "learn"]);
  assert.deepEqual(await get("/live"), [200, "live start"]);
  assert.deepEqual(await get("/live/42"), [200, "live room"]);
  assert.deepEqual(await get("/live/summary/42"), [200, "live summary"]);
  assert.deepEqual(await get("/_expo/static/js/web/app.js"), [200, "js"]);
});

test("FR_LIVE_01 unknown paths get the not-found page; nothing outside the export is served", async () => {
  assert.deepEqual(await get("/nope/1/2"), [404, "missing"]);
  assert.equal(resolveRoute(root, "/../package.json"), null);
  assert.equal((await get("/%2e%2e/%2e%2e/secret")).at(0), 404);
});

test("FR_LIVE_01 only GET and HEAD", async () => {
  const res = await fetch(`${base}/`, { method: "POST" });
  assert.equal(res.status, 405);
});
