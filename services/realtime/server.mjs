// Live-room realtime service (FR-LIVE-02, ADR-020). Localhost only; the phone reaches it through
// scripts/api-relay.mjs on /live/ws.
//
// Django is the authority. This service holds no durable state and never touches the database:
// every join, send and replay is an HTTP call to Django carrying the member's own token, so
// Django re-checks the token (including deleted accounts) and the membership on every action.
// Messages are viewer-specific (grammar feedback is for the author only), so a new message is
// never copied from one member to the other: each socket pulls it from Django with its own token.
//
// Protocol (JSON text frames, at most 64 KB):
//   client -> {type:"auth", token}                 must be the first frame, within 5 s
//   client -> {type:"join", room, after?}          after = last seq seen (reconnect), else 0
//   client -> {type:"send", text, client_msg_id}   stored by Django, then fanned out
//   client -> {type:"typing"}                      forwarded to the partner, never stored
//   client -> {type:"nudge"}                       after a push-to-talk upload over HTTP
//   server -> {type:"ready"} | {type:"joined", room, status, last_seq, messages}
//           | {type:"message", message} | {type:"ack", client_msg_id, seq}
//           | {type:"typing"} | {type:"status", status} | {type:"error", code, detail?}

import { WebSocketServer } from "ws";
import { TokenError, verifyToken } from "./jwt.mjs";

export const MAX_PAYLOAD = 64 * 1024;
export const AUTH_TIMEOUT_MS = 5000;
export const CLOSE = { AUTH: 4001, EXPIRED: 4002, NOT_MEMBER: 4004, PROTOCOL: 4000 };

function send(ws, body) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(body));
}

/** A small client for the Django live endpoints, always with the member's own token. */
export function djangoClient(baseUrl, fetchImpl = fetch) {
  async function call(token, method, path, body) {
    const res = await fetchImpl(`${baseUrl}/api/live/rooms/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { status: res.status, data };
  }
  return {
    room: (token, id) => call(token, "GET", `${id}/`),
    messages: (token, id, after) => call(token, "GET", `${id}/messages/?after=${after}`),
    post: (token, id, text, clientMsgId) =>
      call(token, "POST", `${id}/messages/`, { text, client_msg_id: clientMsgId }),
  };
}

/**
 * @param {{port?: number, host?: string, verify: (token: string) => Promise<object>,
 *          django: ReturnType<typeof djangoClient>, quiet?: boolean}} opts
 */
export function createRealtime({
  port = 0,
  host = "127.0.0.1",
  verify,
  django,
  quiet = false,
  authTimeoutMs = AUTH_TIMEOUT_MS,
}) {
  const rooms = new Map(); // room id -> Set of sockets (memory only, for fan-out)
  const log = (...a) => quiet || console.log(new Date().toISOString(), ...a);
  const wss = new WebSocketServer({ port, host, maxPayload: MAX_PAYLOAD });

  function leave(ws) {
    const set = rooms.get(ws.ctx.room);
    if (set) {
      set.delete(ws);
      if (!set.size) rooms.delete(ws.ctx.room);
    }
    ws.ctx.room = null;
  }

  // Pull what this socket has not seen yet, with its own token; serialised per socket so a
  // burst of notifications can never deliver a message twice.
  function pull(ws) {
    ws.ctx.chain = ws.ctx.chain.then(async () => {
      const { room } = ws.ctx;
      if (!room) return;
      const res = await django.messages(ws.ctx.token, room, ws.ctx.lastSeq);
      if (res.status !== 200) {
        send(ws, { type: "error", code: res.status === 404 ? "not_member" : "pull_failed" });
        if (res.status === 404 || res.status === 401) ws.close(CLOSE.NOT_MEMBER, "not a member");
        return;
      }
      for (const message of res.data.messages) {
        if (message.seq <= ws.ctx.lastSeq) continue;
        ws.ctx.lastSeq = message.seq;
        send(ws, { type: "message", message });
      }
      if (res.data.status !== ws.ctx.status) {
        ws.ctx.status = res.data.status;
        send(ws, { type: "status", status: res.data.status });
      }
    }).catch((err) => log("pull failed:", err.message));
    return ws.ctx.chain;
  }

  function fanOut(roomId, except) {
    for (const other of rooms.get(roomId) ?? []) if (other !== except) pull(other);
  }

  // Deliver a message Django returned for this socket's member. In order: send it now; after
  // a gap: pull the gap from Django with the member's own token; already seen: drop it.
  function deliver(ws, message) {
    ws.ctx.chain = ws.ctx.chain.then(() => {
      if (message.seq <= ws.ctx.lastSeq) return;
      if (message.seq === ws.ctx.lastSeq + 1) {
        ws.ctx.lastSeq = message.seq;
        send(ws, { type: "message", message });
        return;
      }
      pull(ws);
    });
  }

  async function onAuth(ws, msg) {
    let claims;
    try {
      claims = await verify(msg.token);
    } catch (err) {
      send(ws, { type: "error", code: "auth_failed" });
      ws.close(CLOSE.AUTH, err instanceof TokenError ? "auth failed" : "auth unavailable");
      return;
    }
    clearTimeout(ws.ctx.authTimer);
    ws.ctx.token = msg.token;
    ws.ctx.user = claims.sub;
    // Close when the token expires; the app reconnects with a fresh one.
    const ms = Math.max(0, claims.exp * 1000 - Date.now());
    ws.ctx.expiryTimer = setTimeout(() => ws.close(CLOSE.EXPIRED, "token expired"), Math.min(ms, 2 ** 31 - 1));
    send(ws, { type: "ready" });
  }

  async function onJoin(ws, msg) {
    const roomId = Number(msg.room);
    if (!Number.isInteger(roomId) || roomId < 1) return send(ws, { type: "error", code: "bad_room" });
    const res = await django.room(ws.ctx.token, roomId);
    if (res.status !== 200) {
      send(ws, { type: "error", code: res.status === 404 ? "not_member" : "join_failed" });
      if (res.status === 404 || res.status === 401) ws.close(CLOSE.NOT_MEMBER, "not a member");
      return;
    }
    leave(ws);
    ws.ctx.room = roomId;
    ws.ctx.status = res.data.status;
    // A first join starts from the room's current position (no history replay); a reconnect
    // sends the last seq it saw and gets exactly the gap.
    const after = Number.isInteger(msg.after) && msg.after >= 0 ? msg.after : res.data.last_seq;
    ws.ctx.lastSeq = after;
    if (!rooms.has(roomId)) rooms.set(roomId, new Set());
    rooms.get(roomId).add(ws);
    const missed = [];
    if (after < res.data.last_seq) {
      const page = await django.messages(ws.ctx.token, roomId, after);
      if (page.status === 200) {
        for (const m of page.data.messages) if (m.seq > ws.ctx.lastSeq) missed.push(m);
        if (missed.length) ws.ctx.lastSeq = missed.at(-1).seq;
      }
    }
    send(ws, { type: "joined", room: roomId, status: res.data.status, last_seq: ws.ctx.lastSeq, messages: missed });
  }

  async function onSend(ws, msg) {
    const { room } = ws.ctx;
    if (!room) return send(ws, { type: "error", code: "not_joined" });
    const res = await django.post(ws.ctx.token, room, msg.text, msg.client_msg_id);
    if (res.status !== 200 && res.status !== 201) {
      return send(ws, {
        type: "error",
        code: res.data?.code ?? (res.status === 404 ? "not_member" : "send_failed"),
        detail: res.data?.detail,
        client_msg_id: msg.client_msg_id,
      });
    }
    // The ack only confirms the seq; the message itself arrives through the same sequenced
    // delivery as everything else, so never twice.
    send(ws, { type: "ack", client_msg_id: msg.client_msg_id, seq: res.data.seq });
    const { partner, ...own } = res.data;
    deliver(ws, own);
    // The partner gets the view Django prepared for them (no private feedback), without a
    // second request on the delivery path (NFR-PERF-05). Their membership was checked by
    // Django with their own token when they joined.
    for (const other of rooms.get(room) ?? []) {
      if (other === ws) continue;
      if (partner && other.ctx.user !== ws.ctx.user) deliver(other, partner);
      else pull(other); // the same person on a second device: their own view
    }
  }

  wss.on("connection", (ws) => {
    ws.ctx = { token: null, user: null, room: null, lastSeq: 0, status: null, chain: Promise.resolve() };
    ws.ctx.authTimer = setTimeout(() => ws.close(CLOSE.AUTH, "no auth"), authTimeoutMs);
    ws.isAlive = true;
    ws.on("pong", () => (ws.isAlive = true));
    // e.g. a frame over 64 KB: ws closes the socket with 1009; never crash the service.
    ws.on("error", (err) => log("socket error:", err.code ?? err.message));
    ws.on("message", async (raw, isBinary) => {
      let msg;
      try {
        msg = isBinary ? null : JSON.parse(raw.toString("utf8"));
      } catch {
        msg = null;
      }
      if (!msg || typeof msg.type !== "string") return ws.close(CLOSE.PROTOCOL, "bad frame");
      try {
        if (!ws.ctx.token) {
          if (msg.type !== "auth") return ws.close(CLOSE.AUTH, "auth first");
          return await onAuth(ws, msg);
        }
        switch (msg.type) {
          case "join":
            return await onJoin(ws, msg);
          case "send":
            return await onSend(ws, msg);
          case "typing":
            for (const other of rooms.get(ws.ctx.room) ?? []) if (other !== ws) send(other, { type: "typing" });
            return;
          case "nudge":
            if (ws.ctx.room) {
              pull(ws);
              fanOut(ws.ctx.room, ws);
            }
            return;
          default:
            return send(ws, { type: "error", code: "unknown_type" });
        }
      } catch (err) {
        log("error:", err.message);
        send(ws, { type: "error", code: "server_error" });
      }
    });
    ws.on("close", () => {
      clearTimeout(ws.ctx.authTimer);
      clearTimeout(ws.ctx.expiryTimer);
      leave(ws);
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  wss.on("close", () => clearInterval(heartbeat));

  const ready = new Promise((resolve) => wss.on("listening", resolve));
  return {
    wss,
    ready,
    port: () => wss.address().port,
    rooms,
    close: () =>
      new Promise((resolve) => {
        for (const ws of wss.clients) ws.terminate();
        wss.close(() => resolve());
      }),
  };
}
