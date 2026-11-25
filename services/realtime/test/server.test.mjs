// Realtime service against a fake Django (FR-LIVE-02, ADR-020). No network beyond loopback.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { CLOSE, createRealtime } from "../server.mjs";

// Fake Django: membership checks and viewer-specific views, like live/views.py.
function fakeDjango() {
  const rooms = new Map([[1, { members: new Set(["alice", "bob"]), status: "active", msgs: [] }]]);
  const view = (m, viewer) => ({
    seq: m.seq,
    author: m.author === viewer ? "me" : "partner",
    text: m.text,
    feedback: m.author === viewer ? m.feedback : [],
  });
  const member = (token, id) => rooms.get(id)?.members.has(token);
  const calls = [];
  return {
    rooms,
    calls,
    add(id, author, text) {
      const room = rooms.get(id);
      const m = { seq: room.msgs.length + 1, author, text, feedback: [{ rule: "X" }] };
      room.msgs.push(m);
      return m;
    },
    async room(token, id) {
      calls.push(["room", token, id]);
      if (!member(token, id)) return { status: 404, data: { detail: "Not found." } };
      const r = rooms.get(id);
      return { status: 200, data: { id, status: r.status, last_seq: r.msgs.length } };
    },
    async messages(token, id, after) {
      calls.push(["messages", token, id, after]);
      if (!member(token, id)) return { status: 404, data: null };
      const r = rooms.get(id);
      return {
        status: 200,
        data: { status: r.status, last_seq: r.msgs.length, messages: r.msgs.filter((m) => m.seq > after).map((m) => view(m, token)) },
      };
    },
    async post(token, id, text, cid) {
      calls.push(["post", token, id, text]);
      if (!member(token, id)) return { status: 404, data: null };
      const m = this.add(id, token, text);
      return { status: 201, data: { ...view(m, token), client_msg_id: cid, partner: view(m, null) } };
    },
  };
}

const verify = async (token) => {
  if (!["alice", "bob", "carol", "soon"].includes(token)) throw new Error("bad token");
  return { sub: token, exp: Date.now() / 1000 + (token === "soon" ? 0.3 : 3600) };
};

let service;
afterEach(async () => service && (await service.close()));

async function start(django = fakeDjango(), extra = {}) {
  service = createRealtime({ verify, django, quiet: true, ...extra });
  await service.ready;
  return django;
}

function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${service.port()}/live/ws`);
  const inbox = [];
  const waiters = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    inbox.push(msg);
    for (const w of [...waiters]) if (w.match(msg)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.resolve(msg);
    }
  };
  const closed = new Promise((resolve) => (ws.onclose = (e) => resolve(e.code)));
  return {
    ws,
    inbox,
    closed,
    open: () => new Promise((resolve) => (ws.onopen = resolve)),
    send: (body) => ws.send(JSON.stringify(body)),
    next(type, pred = () => true) {
      const found = inbox.find((m) => m.type === type && pred(m));
      if (found) {
        inbox.splice(inbox.indexOf(found), 1);
        return Promise.resolve(found);
      }
      return new Promise((resolve, reject) => {
        const w = { match: (m) => m.type === type && pred(m), resolve: (m) => (inbox.splice(inbox.indexOf(m), 1), resolve(m)) };
        waiters.push(w);
        setTimeout(() => reject(new Error(`timeout waiting for ${type}`)), 2000);
      });
    },
  };
}

async function joined(token, after) {
  const c = client();
  await c.open();
  c.send({ type: "auth", token });
  await c.next("ready");
  c.send({ type: "join", room: 1, ...(after === undefined ? {} : { after }) });
  const j = await c.next("joined");
  return { c, j };
}

test("FR_LIVE_02 the first frame must be a valid token", async () => {
  await start(undefined, { authTimeoutMs: 200 });
  const bad = client();
  await bad.open();
  bad.send({ type: "auth", token: "forged" });
  assert.equal(await bad.closed, CLOSE.AUTH);
  const early = client();
  await early.open();
  early.send({ type: "join", room: 1 });
  assert.equal(await early.closed, CLOSE.AUTH);
  const silent = client();
  await silent.open();
  assert.equal(await silent.closed, CLOSE.AUTH); // no auth within the timeout
});

test("FR_LIVE_02 a non-member cannot join (Django says 404)", async () => {
  const django = await start();
  const c = client();
  await c.open();
  c.send({ type: "auth", token: "carol" });
  await c.next("ready");
  c.send({ type: "join", room: 1 });
  assert.equal((await c.next("error")).code, "not_member");
  assert.equal(await c.closed, CLOSE.NOT_MEMBER);
  assert.deepEqual(django.calls.at(-1), ["room", "carol", 1]); // asked with carol's own token
});

test("FR_LIVE_02 a message reaches the partner in the partner's own view", async () => {
  const django = await start();
  const { c: alice } = await joined("alice");
  const { c: bob } = await joined("bob");
  alice.send({ type: "send", text: "こんにちは", client_msg_id: "a1" });
  assert.equal((await alice.next("ack")).seq, 1);
  const own = await alice.next("message");
  assert.equal(own.message.author, "me");
  assert.deepEqual(own.message.feedback, [{ rule: "X" }]); // private feedback, author only
  const got = await bob.next("message");
  assert.equal(got.message.text, "こんにちは");
  assert.equal(got.message.author, "partner");
  assert.deepEqual(got.message.feedback, []);
  // Bob gets the partner view Django prepared, never Alice's own view, and no extra request.
  assert.ok(!django.calls.some((c) => c[0] === "messages"));
});

test("FR_LIVE_02 typing is forwarded but never stored", async () => {
  const django = await start();
  const { c: alice } = await joined("alice");
  const { c: bob } = await joined("bob");
  alice.send({ type: "typing" });
  await bob.next("typing");
  assert.equal(django.rooms.get(1).msgs.length, 0);
  assert.ok(!django.calls.some((c) => c[0] === "post"));
});

test("FR_LIVE_02 a first join does not replay old history", async () => {
  const django = await start();
  django.add(1, "alice", "old 1");
  django.add(1, "alice", "old 2");
  const { j } = await joined("bob");
  assert.equal(j.last_seq, 2);
  assert.deepEqual(j.messages, []);
});

test("FR_LIVE_02 reconnect with after= gets exactly the gap, no duplicates", async () => {
  const django = await start();
  const { c: alice } = await joined("alice");
  let { c: bob } = await joined("bob");
  for (let i = 1; i <= 3; i++) {
    alice.send({ type: "send", text: `m${i}`, client_msg_id: `a${i}` });
    await bob.next("message", (m) => m.message.seq === i);
  }
  bob.ws.close();
  await bob.closed;
  for (let i = 4; i <= 6; i++) {
    alice.send({ type: "send", text: `m${i}`, client_msg_id: `a${i}` });
    await alice.next("ack", (m) => m.seq === i);
  }
  const again = await joined("bob", 3);
  assert.deepEqual(again.j.messages.map((m) => m.seq), [4, 5, 6]);
  bob = again.c;
  alice.send({ type: "send", text: "m7", client_msg_id: "a7" });
  const live = await bob.next("message");
  assert.equal(live.message.seq, 7);
  await new Promise((r) => setTimeout(r, 100));
  const seqs = bob.inbox.filter((m) => m.type === "message").map((m) => m.message.seq);
  assert.deepEqual(seqs, []); // nothing delivered twice
});

test("FR_LIVE_02 a gap is filled from Django with the member's own token", async () => {
  const django = await start();
  const { c: alice } = await joined("alice");
  const { c: bob } = await joined("bob");
  django.add(1, "alice", "posted elsewhere"); // seq 1 never pushed to Bob
  alice.send({ type: "send", text: "seq 2", client_msg_id: "a2" });
  assert.equal((await bob.next("message")).message.seq, 1);
  assert.equal((await bob.next("message")).message.seq, 2);
  assert.ok(django.calls.some((c) => c[0] === "messages" && c[1] === "bob" && c[3] === 0));
});

test("FR_LIVE_02 nudge delivers a push-to-talk message posted over HTTP", async () => {
  const django = await start();
  const { c: alice } = await joined("alice");
  const { c: bob } = await joined("bob");
  django.add(1, "alice", "（音声）こんにちは"); // what POST .../voice/ stored
  alice.send({ type: "nudge" });
  assert.equal((await bob.next("message")).message.seq, 1);
  assert.equal((await alice.next("message")).message.author, "me");
});

test("FR_LIVE_02 the socket closes when the token expires", async () => {
  await start();
  const c = client();
  await c.open();
  c.send({ type: "auth", token: "soon" });
  await c.next("ready");
  assert.equal(await c.closed, CLOSE.EXPIRED);
});

test("FR_LIVE_02 a refused send is reported with Django's code", async () => {
  const django = await start();
  django.post = async () => ({ status: 409, data: { code: "not_active", detail: "x" } });
  const { c: alice } = await joined("alice");
  alice.send({ type: "send", text: "hi", client_msg_id: "a1" });
  const err = await alice.next("error");
  assert.equal(err.code, "not_active");
  assert.equal(err.client_msg_id, "a1");
});

test("FR_LIVE_02 frames over 64 KB are refused", async () => {
  await start();
  const c = client();
  await c.open();
  c.send({ type: "auth", token: "x".repeat(70 * 1024) });
  assert.equal(await c.closed, 1009); // message too big
});
