// Tests for the phone relay: plain HTTP forwarding to Django. Built-ins only.
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";

import { createRelay } from "../api-relay.mjs";

const listen = (server) =>
  new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = (server) =>
  new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections(); // keep-alive sockets would hold the test run open
  });

let django;
let relay;
let relayPort;

before(async () => {
  django = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ path: req.url, method: req.method, body }));
    });
  });
  const djangoPort = await listen(django);
  relay = createRelay({ djangoPort, quiet: true });
  relayPort = await listen(relay);
});

after(async () => {
  await Promise.all([close(relay), close(django)]);
});

test("NFR_SEC_03 plain HTTP is still forwarded to Django unchanged", async () => {
  const res = await fetch(`http://127.0.0.1:${relayPort}/api/x/?a=1`, {
    method: "POST",
    body: "hello",
  });
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { path: "/api/x/?a=1", method: "POST", body: "hello" });
});

test("NFR_SEC_03 Django down gives a 502 with code api_down", async () => {
  const down = createRelay({ djangoPort: 1, quiet: true });
  const port = await listen(down);
  const res = await fetch(`http://127.0.0.1:${port}/api/health/`);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).code, "api_down");
  await close(down);
});
