// Tests for the phone relay: plain HTTP forwarding and WebSocket upgrade forwarding.
// Built-ins only: the WebSocket client is Node's global WebSocket, and the fake realtime
// service below speaks just enough of RFC 6455 to echo short text frames.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { after, before, test } from "node:test";

import { createRelay, WS_PATH } from "../api-relay.mjs";

const listen = (server) =>
  new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = (server) =>
  new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections(); // keep-alive sockets would hold the test run open
  });

function fakeRealtime() {
  const seen = [];
  const server = http.createServer((req, res) => res.writeHead(426).end());
  server.on("upgrade", (req, socket) => {
    seen.push({ url: req.url, protocol: req.headers["sec-websocket-protocol"] });
    const accept = crypto
      .createHash("sha1")
      .update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    let pending = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      pending = Buffer.concat([pending, chunk]); // several frames can share one TCP chunk
      while (pending.length >= 6) {
        const opcode = pending[0] & 0x0f;
        const length = pending[1] & 0x7f; // short frames only (< 126 bytes)
        if (pending.length < 6 + length) return;
        const mask = pending.subarray(2, 6);
        const payload = Buffer.from(pending.subarray(6, 6 + length).map((b, i) => b ^ mask[i % 4]));
        pending = pending.subarray(6 + length);
        if (opcode === 0x8) return socket.end(); // close
        socket.write(Buffer.concat([Buffer.from([0x81, payload.length]), payload]));
      }
    });
    socket.on("error", () => {});
  });
  return { server, seen };
}

function openSocket(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error("connection refused"));
  });
}

let django;
let realtime;
let relay;
let relayNoRealtime;
let relayPort;
let relayNoRealtimePort;
let realtimePort;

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
  realtime = fakeRealtime();
  realtimePort = await listen(realtime.server);
  relay = createRelay({ djangoPort, realtimePort, quiet: true });
  relayPort = await listen(relay);
  relayNoRealtime = createRelay({ djangoPort, quiet: true });
  relayNoRealtimePort = await listen(relayNoRealtime);
});

after(async () => {
  await Promise.all([close(relay), close(relayNoRealtime), close(django), close(realtime.server)]);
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

test("FR_LIVE_02 a WebSocket on /live/ws is forwarded both ways", async () => {
  const ws = await openSocket(`ws://127.0.0.1:${relayPort}${WS_PATH}`);
  const replies = [];
  const done = new Promise((resolve) => {
    ws.onmessage = (e) => {
      replies.push(e.data);
      if (replies.length === 3) resolve();
    };
  });
  for (const text of ["one", "二", "three"]) ws.send(text);
  await done;
  assert.deepEqual(replies, ["one", "二", "three"]);
  assert.equal(realtime.seen.at(-1).url, WS_PATH);
  ws.close();
});

test("FR_LIVE_02 a WebSocket on any other path is refused", async () => {
  await assert.rejects(openSocket(`ws://127.0.0.1:${relayPort}/api/health/`));
});

test("FR_LIVE_02 WebSockets are refused when no realtime port is configured", async () => {
  await assert.rejects(openSocket(`ws://127.0.0.1:${relayNoRealtimePort}${WS_PATH}`));
});

test("FR_LIVE_02 a stopped realtime service refuses the WebSocket", async () => {
  const djangoPort = django.address().port;
  const dead = createRelay({ djangoPort, realtimePort: 1, quiet: true });
  const port = await listen(dead);
  await assert.rejects(openSocket(`ws://127.0.0.1:${port}${WS_PATH}`));
  await close(dead);
});
