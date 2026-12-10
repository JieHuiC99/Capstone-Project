// FR-LIVE-01..03 client logic: ordering, duplicates, outbox, codes, hints, reconnects.
import { ApiError } from "../api";
import type { LiveMessage } from "../live";
import { emptyLog, fail, hintDue, newClientId, parseRoomCode, queue, receive, retry, toResend } from "../live-room";
import { LiveChannel, type LiveApi, type Signal, type SocketEvent, type Transport } from "../live-socket";

jest.mock("../supabase", () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock("../config", () => ({ config: { apiBaseUrl: "http://192.168.0.101:8000" } }));

const msg = (seq: number, extra: Partial<LiveMessage> = {}): LiveMessage => ({
  seq,
  author: "partner",
  text: `m${seq}`,
  via: "text",
  deleted: false,
  client_msg_id: null,
  feedback: [],
  created_at: "2026-11-26T00:00:00Z",
  ...extra,
});

describe("FR_LIVE_02 room log", () => {
  test("keeps messages sorted and never shows one twice", () => {
    let log = receive(emptyLog(), [msg(2), msg(1)]);
    log = receive(log, [msg(2), msg(3)]);
    expect(log.messages.map((m) => m.seq)).toEqual([1, 2, 3]);
    expect(log.lastSeq).toBe(3);
  });

  test("a delivered own message leaves the outbox", () => {
    let log = queue(emptyLog(), "hello", "c1");
    log = queue(log, "again", "c2");
    log = receive(log, [msg(1, { author: "me", client_msg_id: "c1" })]);
    expect(log.outbox.map((o) => o.clientMsgId)).toEqual(["c2"]);
  });

  test("unsent and network-failed messages are resent with the same id; refusals are not", () => {
    let log = queue(queue(queue(emptyLog(), "a", "c1"), "b", "c2"), "c", "c3");
    log = fail(log, "c2", "send_failed");
    log = fail(log, "c3", "not_active");
    expect(toResend(log).map((o) => o.clientMsgId)).toEqual(["c1", "c2"]);
    log = retry(log, "c3");
    expect(toResend(log).map((o) => o.clientMsgId)).toEqual(["c1", "c2", "c3"]);
  });

  test("a deleted (voice-data erased) message replaces its old text", () => {
    let log = receive(emptyLog(), [msg(1, { text: "spoken", via: "voice" })]);
    log = receive(log, [msg(1, { text: "", via: "voice", deleted: true })]);
    expect(log.messages[0]).toMatchObject({ text: "", deleted: true });
  });

  test("client ids are 20 letters or digits, accepted by the server's pattern", () => {
    expect(newClientId()).toMatch(/^[a-z0-9]{20}$/);
    expect(newClientId()).not.toBe(newClientId());
  });
});

describe("FR_LIVE_01 room codes", () => {
  test("QR text and typed codes are accepted", () => {
    expect(parseRoomCode("LOTL-LIVE:AB2CD3")).toBe("AB2CD3");
    expect(parseRoomCode("https://lotl-cp.vercel.app/live?code=ab2cd3")).toBe("AB2CD3"); // QR join link
    expect(parseRoomCode(" ab2cd3 ")).toBe("AB2CD3");
    expect(parseRoomCode("ab2-cd3")).toBe("AB2CD3");
  });

  test("wrong length and ambiguous letters are rejected", () => {
    expect(parseRoomCode("AB2CD")).toBeNull();
    expect(parseRoomCode("AB2CD0")).toBeNull(); // 0 is never used
    expect(parseRoomCode("https://example.com")).toBeNull();
  });
});

describe("FR_LIVE_03 hints", () => {
  test("due after the silence, once per silence", () => {
    expect(hintDue(0, -1, 19_999, 20)).toBe(false);
    expect(hintDue(0, -1, 20_000, 20)).toBe(true);
    expect(hintDue(0, 20_000, 45_000, 20)).toBe(false); // already shown for this silence
    expect(hintDue(30_000, 20_000, 50_000, 20)).toBe(true); // new activity, new silence
  });
});

// --- FR-LIVE-02 channel (ADR-031): Django is the authority, Realtime only signals -----------

const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeRoom(state = { status: "active", last_seq: 2 }) {
  let seq = state.last_seq;
  const stored: LiveMessage[] = [msg(1), msg(2)];
  const calls: string[] = [];
  const api: LiveApi = {
    room: async () => {
      calls.push("room");
      return { status: state.status, last_seq: seq, channel: "live-abc" };
    },
    messages: async (_id, after) => {
      calls.push(`messages>${after}`);
      return { status: state.status, last_seq: seq, messages: stored.filter((m) => m.seq > after) };
    },
    post: async (_id, text, cid) => {
      calls.push(`post ${text}`);
      const own = msg(++seq, { author: "me", text, client_msg_id: cid });
      stored.push({ ...own, author: "partner", client_msg_id: null });
      return { ...own, partner: { ...own, author: "partner" } };
    },
  };
  const partnerSays = (text: string) => stored.push(msg(++seq, { text }));
  return { api, calls, partnerSays, state };
}

function fakeTransport() {
  const sent: Signal[] = [];
  let deliver: ((s: Signal) => void) | null = null;
  let setOpen: ((open: boolean) => void) | null = null;
  const transport: Transport = {
    subscribe(name, onSignal, onOpen) {
      expect(name).toBe("live-abc");
      deliver = onSignal;
      setOpen = onOpen;
      return () => (deliver = null);
    },
    broadcast: (_name, s) => sent.push(s),
  };
  return { transport, sent, signal: (s: Signal) => deliver?.(s), open: (o: boolean) => setOpen?.(o) };
}

function channel(room: ReturnType<typeof fakeRoom>, t: Transport | null, lastSeq: () => number | undefined) {
  const events: SocketEvent[] = [];
  const c = new LiveChannel({
    room: 7,
    api: room.api,
    transport: t,
    getLastSeq: lastSeq,
    onEvent: (e) => events.push(e),
    backoffMs: [0],
    pollMs: { open: 60_000, closed: 60_000 },
  });
  const texts = () => events.flatMap((e) => (e.type === "message" ? [e.message.text] : []));
  return { c, events, texts };
}

describe("FR_LIVE_02 channel", () => {
  test("first join starts at the room's position; a rejoin replays exactly the gap", async () => {
    const room = fakeRoom();
    const first = channel(room, null, () => undefined);
    first.c.start();
    await flush();
    expect(first.events).toContainEqual({ type: "joined", status: "active", last_seq: 2, messages: [] });
    first.c.stop();

    const again = channel(room, null, () => 1);
    again.c.start();
    await flush();
    const joined = again.events.find((e) => e.type === "joined") as { messages: LiveMessage[] };
    expect(joined.messages.map((m) => m.seq)).toEqual([2]);
    again.c.stop();
  });

  test("send goes to Django, is acked once, and signals the partner without the text", async () => {
    const room = fakeRoom();
    const t = fakeTransport();
    const { c, events, texts } = channel(room, t.transport, () => undefined);
    expect(c.send("early", "c0")).toBe(false); // not joined yet: stays in the outbox
    c.start();
    await flush();
    expect(c.send("hi", "c1")).toBe(true);
    await flush();
    await flush();
    expect(events).toContainEqual({ type: "ack", client_msg_id: "c1", seq: 3 });
    expect(texts()).toEqual(["hi"]);
    expect(t.sent).toEqual(["changed"]); // a signal only: no message text on the channel
    t.signal("changed"); // an echo of our own change delivers nothing twice
    await flush();
    expect(texts()).toEqual(["hi"]);
    c.stop();
  });

  test("a partner's signal pulls new messages in order with the member's own view", async () => {
    const room = fakeRoom();
    const t = fakeTransport();
    const { c, events, texts } = channel(room, t.transport, () => undefined);
    c.start();
    await flush();
    room.partnerSays("konnichiwa");
    room.partnerSays("genki?");
    t.signal("changed");
    t.signal("changed"); // a burst never delivers twice
    await flush();
    await flush();
    expect(texts()).toEqual(["konnichiwa", "genki?"]);
    t.signal("typing");
    expect(events.at(-1)).toEqual({ type: "typing" });
    room.state.status = "ended";
    t.signal("changed");
    await flush();
    expect(events.at(-1)).toEqual({ type: "room_status", status: "ended" });
    c.stop();
  });

  test("without Realtime the room still updates by polling Django", async () => {
    jest.useFakeTimers();
    try {
      const room = fakeRoom();
      const events: SocketEvent[] = [];
      const c = new LiveChannel({
        room: 7,
        api: room.api,
        transport: null,
        getLastSeq: () => undefined,
        onEvent: (e) => events.push(e),
        pollMs: { open: 15_000, closed: 3_000 },
      });
      c.start();
      await jest.advanceTimersByTimeAsync(0);
      room.partnerSays("polled");
      await jest.advanceTimersByTimeAsync(3_000);
      expect(events.some((e) => e.type === "message" && e.message.text === "polled")).toBe(true);
      c.stop();
    } finally {
      jest.useRealTimers();
    }
  });

  test("a failed join retries; not a member stops for good", async () => {
    const room = fakeRoom();
    let failures = 1;
    const flaky: LiveApi = {
      ...room.api,
      room: async (id) => {
        if (failures-- > 0) throw new ApiError(0, "offline");
        return room.api.room(id);
      },
    };
    const events: SocketEvent[] = [];
    const c = new LiveChannel({ room: 7, api: flaky, transport: null, getLastSeq: () => undefined, onEvent: (e) => events.push(e), backoffMs: [0] });
    c.start();
    await new Promise((r) => setTimeout(r, 5));
    const states = events.flatMap((e) => (e.type === "status" ? [e.connection] : []));
    expect(states).toEqual(["connecting", "closed", "connecting", "open"]);
    c.stop();

    const stranger: LiveApi = { ...room.api, room: async () => Promise.reject(new ApiError(404, "Not found.")) };
    const seen: SocketEvent[] = [];
    const s = new LiveChannel({ room: 7, api: stranger, transport: null, getLastSeq: () => undefined, onEvent: (e) => seen.push(e) });
    s.start();
    await flush();
    expect(seen).toContainEqual({ type: "error", code: "not_member" });
    expect(seen.at(-1)).toEqual({ type: "status", connection: "stopped" });
  });

  test("a refused send fails that message with Django's reason", async () => {
    const room = fakeRoom();
    const refusing: LiveApi = {
      ...room.api,
      post: async () => Promise.reject(new ApiError(409, "The room has ended.", {}, "room_ended")),
    };
    const { c, events } = channel({ ...room, api: refusing }, null, () => undefined);
    c.start();
    await flush();
    c.send("late", "c9");
    await flush();
    expect(events.at(-1)).toMatchObject({ type: "error", code: "room_ended", client_msg_id: "c9" });
    c.stop();
  });
});
