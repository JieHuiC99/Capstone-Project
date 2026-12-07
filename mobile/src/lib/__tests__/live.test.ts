// FR-LIVE-01..03 client logic: ordering, duplicates, outbox, codes, hints, reconnects.
import { liveSocketUrl, type LiveMessage } from "../live";
import { emptyLog, fail, hintDue, newClientId, parseRoomCode, queue, receive, retry, toResend } from "../live-room";
import { CLOSE, LiveSocket, type SocketEvent } from "../live-socket";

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
    expect(parseRoomCode(" ab2cd3 ")).toBe("AB2CD3");
    expect(parseRoomCode("ab2-cd3")).toBe("AB2CD3");
  });

  test("wrong length and ambiguous letters are rejected", () => {
    expect(parseRoomCode("AB2CD")).toBeNull();
    expect(parseRoomCode("AB2CD0")).toBeNull(); // 0 is never used
    expect(parseRoomCode("https://example.com")).toBeNull();
  });

  test("the socket URL is the relay's /live/ws on the API host", () => {
    expect(liveSocketUrl()).toBe("ws://192.168.0.101:8000/live/ws");
    expect(liveSocketUrl("https://api.test/")).toBe("wss://api.test/live/ws");
    // ADR-027: the Vercel front end names the socket host explicitly.
    expect(liveSocketUrl("https://lotl.vercel.app", "wss://lotl-demo.onrender.com/")).toBe(
      "wss://lotl-demo.onrender.com/live/ws",
    );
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

// A scripted fake of the realtime service.
class FakeWs {
  static all: FakeWs[] = [];
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(readonly url: string) {
    FakeWs.all.push(this);
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  push(body: object) {
    this.onmessage?.({ data: JSON.stringify(body) });
  }
  close() {
    this.drop(1000);
  }
  drop(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("FR_LIVE_02 socket", () => {
  beforeEach(() => {
    FakeWs.all = [];
  });

  function socket(lastSeq: () => number | undefined) {
    const events: SocketEvent[] = [];
    const s = new LiveSocket({
      url: "ws://x/live/ws",
      room: 7,
      getToken: async () => "tok",
      getLastSeq: lastSeq,
      onEvent: (e) => events.push(e),
      WebSocketImpl: FakeWs,
      backoffMs: [0],
    });
    return { s, events };
  }

  test("token in the first frame, first join without after, reconnect with after", async () => {
    let last: number | undefined;
    const { s, events } = socket(() => last);
    s.start();
    await flush();
    const first = FakeWs.all[0];
    first.open();
    expect(first.sent[0]).toEqual({ type: "auth", token: "tok" });
    expect(first.url).not.toContain("tok");
    first.push({ type: "ready" });
    expect(first.sent[1]).toEqual({ type: "join", room: 7 });
    first.push({ type: "joined", status: "active", last_seq: 4, messages: [] });
    expect(s.send("hi", "c1")).toBe(true);
    last = 4;
    first.drop(1006);
    expect(s.send("offline", "c2")).toBe(false); // stays in the screen's outbox
    await new Promise((r) => setTimeout(r, 5));
    const second = FakeWs.all[1];
    second.open();
    second.push({ type: "ready" });
    expect(second.sent[1]).toEqual({ type: "join", room: 7, after: 4 });
    expect(events.filter((e) => e.type === "status").map((e) => (e as { connection: string }).connection)).toContain(
      "closed",
    );
    s.stop();
  });

  test("not a member stops for good", async () => {
    const { s, events } = socket(() => undefined);
    s.start();
    await flush();
    FakeWs.all[0].open();
    FakeWs.all[0].drop(CLOSE.NOT_MEMBER);
    await new Promise((r) => setTimeout(r, 5));
    expect(FakeWs.all).toHaveLength(1);
    expect(events.at(-1)).toEqual({ type: "status", connection: "stopped" });
  });

  test("an expired token reconnects at once", async () => {
    const { s } = socket(() => 2);
    s.start();
    await flush();
    FakeWs.all[0].open();
    FakeWs.all[0].drop(CLOSE.EXPIRED);
    await new Promise((r) => setTimeout(r, 5));
    expect(FakeWs.all).toHaveLength(2);
    s.stop();
  });
});
