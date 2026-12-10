/**
 * The live-room connection (FR-LIVE-02, ADR-031: Supabase Realtime replaces services/realtime).
 *
 * Django stays the authority: every join, send and catch-up is an HTTP call with the member's
 * own token, so membership and deleted accounts are checked on every action. A Supabase Realtime
 * broadcast channel, whose name only members get from Django, carries two signals and nothing
 * else: "changed" (pull from Django now) and "typing". No message text ever crosses the channel,
 * so grammar feedback stays private to its author. If Realtime is unreachable, the room still
 * works by polling Django.
 *
 * - The first join starts at the room's current position; a reconnect asks only for the gap.
 * - Pulls are serialised, so a burst of signals can never deliver a message twice.
 * - Network failures retry with backoff (0.5 s up to 8 s); "not a member" stops for good.
 */
import { ApiError } from "./api";
import type { LiveMessage } from "./live";

export type SocketEvent =
  | { type: "status"; connection: "connecting" | "open" | "closed" | "stopped" }
  | { type: "joined"; status: string; last_seq: number; messages: LiveMessage[] }
  | { type: "message"; message: LiveMessage }
  | { type: "ack"; client_msg_id: string; seq: number }
  | { type: "typing" }
  | { type: "room_status"; status: string }
  | { type: "error"; code: string; client_msg_id?: string; detail?: string };

export type Signal = "changed" | "typing";

/** What the channel needs from Django (lib/live.ts in the app, fakes in tests). */
export type LiveApi = {
  room(id: number): Promise<{ status: string; last_seq: number; channel: string | null }>;
  messages(id: number, after: number): Promise<{ status: string; last_seq: number; messages: LiveMessage[] }>;
  post(id: number, text: string, clientMsgId: string): Promise<LiveMessage & { partner?: LiveMessage }>;
};

/** A broadcast channel (Supabase Realtime in the app, a fake in tests). */
export type Transport = {
  /** Returns an unsubscribe function. `onOpen(false)` when the channel drops. */
  subscribe(name: string, onSignal: (s: Signal) => void, onOpen: (open: boolean) => void): () => void;
  broadcast(name: string, signal: Signal): void;
};

export type ChannelOptions = {
  room: number;
  api: LiveApi;
  transport: Transport | null;
  /** The last sequence number the screen already has (undefined before the first join). */
  getLastSeq: () => number | undefined;
  onEvent: (event: SocketEvent) => void;
  backoffMs?: number[];
  /** Catch-up poll while the channel is open, and while it is not. */
  pollMs?: { open: number; closed: number };
};

const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];
const POLL_MS = { open: 15_000, closed: 3_000 };

export class LiveChannel {
  private stopped = false;
  private joined = false;
  private attempt = 0;
  private lastSeq = 0;
  private status: string | null = null;
  private channel: string | null = null;
  private channelOpen = false;
  private unsubscribe: (() => void) | null = null;
  private chain: Promise<void> = Promise.resolve();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: ChannelOptions) {}

  get isJoined() {
    return this.joined;
  }

  start() {
    this.stopped = false;
    void this.join();
  }

  stop() {
    this.stopped = true;
    this.joined = false;
    this.clearTimers();
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.opts.onEvent({ type: "status", connection: "stopped" });
  }

  /** Returns false when not joined; the caller keeps the message in its outbox. */
  send(text: string, clientMsgId: string): boolean {
    if (!this.joined) return false;
    void this.opts.api.post(this.opts.room, text, clientMsgId).then(
      (res) => {
        this.emit({ type: "ack", client_msg_id: clientMsgId, seq: res.seq });
        const { partner: _partner, ...own } = res;
        this.deliver(own);
        this.signal("changed");
      },
      (e: unknown) => {
        if (this.isNotMember(e)) return this.notMember();
        const code = e instanceof ApiError && e.status > 0 && e.status < 500 ? (e.code ?? "send_rejected") : "send_failed";
        this.emit({
          type: "error",
          code,
          client_msg_id: clientMsgId,
          detail: e instanceof Error ? e.message : undefined,
        });
      },
    );
    return true;
  }

  typing() {
    if (this.joined) this.signal("typing");
  }

  /** After a push-to-talk upload over HTTP: fetch it and tell the partner. */
  nudge() {
    if (!this.joined) return;
    void this.pull();
    this.signal("changed");
  }

  private emit(e: SocketEvent) {
    if (!this.stopped) this.opts.onEvent(e);
  }

  private signal(s: Signal) {
    if (this.channel && this.opts.transport) this.opts.transport.broadcast(this.channel, s);
  }

  private isNotMember(e: unknown) {
    return e instanceof ApiError && e.status === 404;
  }

  private notMember() {
    this.emit({ type: "error", code: "not_member" });
    this.stop();
  }

  private async join() {
    if (this.stopped) return;
    this.emit({ type: "status", connection: "connecting" });
    try {
      const room = await this.opts.api.room(this.opts.room);
      if (this.stopped) return;
      const after = this.opts.getLastSeq() ?? room.last_seq;
      let missed: LiveMessage[] = [];
      if (after < room.last_seq) {
        const page = await this.opts.api.messages(this.opts.room, after);
        missed = page.messages.filter((m) => m.seq > after);
      }
      if (this.stopped) return;
      this.lastSeq = missed.length ? missed[missed.length - 1].seq : after;
      this.status = room.status;
      this.joined = true;
      this.attempt = 0;
      this.listen(room.channel);
      this.emit({ type: "status", connection: "open" });
      this.emit({ type: "joined", status: room.status, last_seq: this.lastSeq, messages: missed });
      this.schedulePoll();
    } catch (e) {
      if (this.isNotMember(e)) return this.notMember();
      this.retry();
    }
  }

  private listen(name: string | null) {
    if (!name || !this.opts.transport || name === this.channel) return;
    this.unsubscribe?.();
    this.channel = name;
    this.unsubscribe = this.opts.transport.subscribe(
      name,
      (s) => {
        if (s === "typing") this.emit({ type: "typing" });
        else void this.pull();
      },
      (open) => {
        const reopened = open && !this.channelOpen;
        this.channelOpen = open;
        if (reopened) void this.pull(); // catch up on anything signalled while it was down
        this.schedulePoll();
      },
    );
  }

  private retry() {
    this.joined = false;
    this.emit({ type: "status", connection: "closed" });
    if (this.stopped) return;
    const steps = this.opts.backoffMs ?? BACKOFF_MS;
    const delay = steps[Math.min(this.attempt, steps.length - 1)];
    this.attempt++;
    this.retryTimer = setTimeout(() => void this.join(), delay);
  }

  private schedulePoll() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.stopped || !this.joined) return;
    const poll = this.opts.pollMs ?? POLL_MS;
    this.pollTimer = setTimeout(
      () => void this.pull().then(() => this.schedulePoll()),
      this.channelOpen ? poll.open : poll.closed,
    );
  }

  /** In order: show it now; after a gap: pull the gap; already seen: drop it. */
  private deliver(message: LiveMessage) {
    this.chain = this.chain.then(async () => {
      if (message.seq <= this.lastSeq) return;
      if (message.seq === this.lastSeq + 1) {
        this.lastSeq = message.seq;
        this.emit({ type: "message", message });
        return;
      }
      await this.fetchNew();
    });
  }

  private pull(): Promise<void> {
    this.chain = this.chain.then(() => this.fetchNew());
    return this.chain;
  }

  private async fetchNew() {
    if (this.stopped || !this.joined) return;
    try {
      const page = await this.opts.api.messages(this.opts.room, this.lastSeq);
      for (const message of page.messages) {
        if (message.seq <= this.lastSeq) continue;
        this.lastSeq = message.seq;
        this.emit({ type: "message", message });
      }
      if (page.status !== this.status) {
        this.status = page.status;
        this.emit({ type: "room_status", status: page.status });
      }
    } catch (e) {
      if (this.isNotMember(e)) this.notMember();
      // Otherwise the next poll or signal tries again.
    }
  }

  private clearTimers() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.retryTimer = this.pollTimer = null;
  }
}
