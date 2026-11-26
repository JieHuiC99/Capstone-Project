/**
 * The live-room connection to services/realtime through the relay (FR-LIVE-02, ADR-020).
 *
 * - The access token goes in the first frame, never in the URL.
 * - The first join starts at the room's current position; a reconnect sends the last sequence
 *   number it has, and the service replays exactly the gap.
 * - Dropped connections reconnect with backoff (0.5 s up to 8 s). A close for an expired token
 *   reconnects at once with a fresh token; "not a member" stops.
 */
import type { LiveMessage } from "./live";

export type SocketEvent =
  | { type: "status"; connection: "connecting" | "open" | "closed" | "stopped" }
  | { type: "joined"; status: string; last_seq: number; messages: LiveMessage[] }
  | { type: "message"; message: LiveMessage }
  | { type: "ack"; client_msg_id: string; seq: number }
  | { type: "typing" }
  | { type: "room_status"; status: string }
  | { type: "error"; code: string; client_msg_id?: string; detail?: string };

type WebSocketLike = {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: { code: number }) => void) | null;
  onerror: ((e: unknown) => void) | null;
};

export type SocketOptions = {
  url: string;
  room: number;
  getToken: () => Promise<string | null>;
  /** The last sequence number the screen already has (undefined before the first join). */
  getLastSeq: () => number | undefined;
  onEvent: (event: SocketEvent) => void;
  WebSocketImpl?: new (url: string) => WebSocketLike;
  backoffMs?: number[];
};

export const CLOSE = { AUTH: 4001, EXPIRED: 4002, NOT_MEMBER: 4004 } as const;
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];
const OPEN = 1;

export class LiveSocket {
  private ws: WebSocketLike | null = null;
  private stopped = false;
  private attempt = 0;
  private joined = false;
  private authFailures = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: SocketOptions) {}

  get isJoined() {
    return this.joined;
  }

  start() {
    this.stopped = false;
    void this.connect();
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close(1000, "left");
    this.ws = null;
    this.opts.onEvent({ type: "status", connection: "stopped" });
  }

  /** Returns false when not joined; the caller keeps the message in its outbox. */
  send(text: string, clientMsgId: string): boolean {
    return this.frame({ type: "send", text, client_msg_id: clientMsgId });
  }

  typing() {
    this.frame({ type: "typing" });
  }

  /** After a push-to-talk upload over HTTP: ask the service to deliver it. */
  nudge() {
    this.frame({ type: "nudge" });
  }

  private frame(body: object): boolean {
    if (!this.ws || this.ws.readyState !== OPEN || !this.joined) return false;
    this.ws.send(JSON.stringify(body));
    return true;
  }

  private async connect() {
    if (this.stopped) return;
    this.joined = false;
    this.opts.onEvent({ type: "status", connection: "connecting" });
    const Impl = this.opts.WebSocketImpl ?? (globalThis.WebSocket as unknown as new (url: string) => WebSocketLike);
    const token = await this.opts.getToken();
    if (this.stopped) return;
    const ws = new Impl(this.opts.url);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token }));
    ws.onmessage = (e) => this.onFrame(ws, e.data);
    ws.onerror = () => undefined; // onclose follows and schedules the retry
    ws.onclose = (e) => this.onClose(ws, e.code);
  }

  private onFrame(ws: WebSocketLike, data: unknown) {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    switch (msg.type) {
      case "ready": {
        const after = this.opts.getLastSeq();
        ws.send(JSON.stringify({ type: "join", room: this.opts.room, ...(after === undefined ? {} : { after }) }));
        return;
      }
      case "joined":
        this.joined = true;
        this.attempt = 0;
        this.authFailures = 0;
        this.opts.onEvent({ type: "status", connection: "open" });
        this.opts.onEvent({
          type: "joined",
          status: String(msg.status),
          last_seq: Number(msg.last_seq),
          messages: (msg.messages as LiveMessage[]) ?? [],
        });
        return;
      case "message":
        this.opts.onEvent({ type: "message", message: msg.message as LiveMessage });
        return;
      case "ack":
        this.opts.onEvent({ type: "ack", client_msg_id: String(msg.client_msg_id), seq: Number(msg.seq) });
        return;
      case "typing":
        this.opts.onEvent({ type: "typing" });
        return;
      case "status":
        this.opts.onEvent({ type: "room_status", status: String(msg.status) });
        return;
      case "error":
        this.opts.onEvent({
          type: "error",
          code: String(msg.code),
          client_msg_id: msg.client_msg_id as string | undefined,
          detail: msg.detail as string | undefined,
        });
        return;
    }
  }

  private onClose(ws: WebSocketLike, code: number) {
    if (ws !== this.ws) return; // an old socket
    this.joined = false;
    this.ws = null;
    this.opts.onEvent({ type: "status", connection: "closed" });
    if (this.stopped) return;
    if (code === CLOSE.NOT_MEMBER) {
      this.stopped = true;
      this.opts.onEvent({ type: "status", connection: "stopped" });
      return;
    }
    if (code === CLOSE.AUTH && ++this.authFailures > 2) {
      this.stopped = true; // the token keeps failing: sign in again
      this.opts.onEvent({ type: "error", code: "auth_failed" });
      this.opts.onEvent({ type: "status", connection: "stopped" });
      return;
    }
    const steps = this.opts.backoffMs ?? BACKOFF_MS;
    const delay = code === CLOSE.EXPIRED ? 0 : steps[Math.min(this.attempt, steps.length - 1)];
    this.attempt++;
    this.timer = setTimeout(() => void this.connect(), delay);
  }
}
