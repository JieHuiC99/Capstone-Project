/**
 * Pure live-room logic (FR-LIVE-02, FR-LIVE-03), kept free of React so it can be unit-tested.
 *
 * Every message has a per-room sequence number from Django. The client keeps them sorted,
 * never shows one twice, and remembers the last number it has, so a reconnect asks only for
 * what it missed. Messages typed while offline wait in the outbox and are resent with the
 * same client id, which Django stores once.
 */
import type { LiveMessage } from "./live";

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const QR_PREFIX = "LOTL-LIVE:";

export type Outgoing = { clientMsgId: string; text: string; queuedAt: number; status: "sending" | "failed"; error?: string };

export type RoomLog = { lastSeq: number; messages: LiveMessage[]; outbox: Outgoing[] };

export const emptyLog = (lastSeq = 0): RoomLog => ({ lastSeq, messages: [], outbox: [] });

/** Add messages from the server: sorted by seq, no duplicates; own sent messages leave the outbox. */
export function receive(log: RoomLog, incoming: LiveMessage[]): RoomLog {
  if (!incoming.length) return log;
  const bySeq = new Map(log.messages.map((m) => [m.seq, m]));
  for (const m of incoming) bySeq.set(m.seq, { ...bySeq.get(m.seq), ...m });
  const messages = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
  const delivered = new Set(incoming.map((m) => m.client_msg_id).filter(Boolean));
  return {
    lastSeq: Math.max(log.lastSeq, ...incoming.map((m) => m.seq)),
    messages,
    outbox: log.outbox.filter((o) => !delivered.has(o.clientMsgId)),
  };
}

export function queue(log: RoomLog, text: string, clientMsgId: string, now = Date.now()): RoomLog {
  return { ...log, outbox: [...log.outbox, { clientMsgId, text, queuedAt: now, status: "sending" }] };
}

export function fail(log: RoomLog, clientMsgId: string, error: string): RoomLog {
  return {
    ...log,
    outbox: log.outbox.map((o) => (o.clientMsgId === clientMsgId ? { ...o, status: "failed", error } : o)),
  };
}

/** What to send again after a reconnect: everything not yet confirmed, oldest first. */
export function toResend(log: RoomLog): Outgoing[] {
  return log.outbox.filter((o) => o.status === "sending" || o.error === "send_failed");
}

export function retry(log: RoomLog, clientMsgId: string): RoomLog {
  return {
    ...log,
    outbox: log.outbox.map((o) => (o.clientMsgId === clientMsgId ? { ...o, status: "sending", error: undefined } : o)),
  };
}

/** Errors worth retrying automatically (network or server trouble), not refusals. */
export const RETRYABLE = new Set(["send_failed", "server_error", "pull_failed"]);

/** A room code from what was typed or scanned: "LOTL-LIVE:AB12CD", "ab12cd" -> "AB12CD". */
export function parseRoomCode(input: string): string | null {
  let text = (input || "").trim();
  // A join link from the room's QR code: https://…/live?code=AB12CD
  const linked = /[?&]code=([A-Za-z0-9-]+)/.exec(text);
  if (linked) text = linked[1];
  text = text.toUpperCase();
  if (text.startsWith(QR_PREFIX)) text = text.slice(QR_PREFIX.length);
  text = text.replace(/[\s-]/g, "");
  if (text.length !== 6) return null;
  for (const ch of text) if (!CODE_ALPHABET.includes(ch)) return null;
  return text;
}

/** A random id for a message, so a resend is recognised (letters and digits, 20 chars). */
export function newClientId(random: () => number = Math.random): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  for (let i = 0; i < 20; i++) out += chars[Math.floor(random() * chars.length)];
  return out;
}

/**
 * Lotl's hint (FR-LIVE-03): due when nobody has written or spoken for `afterSeconds`, and at
 * most once per silence.
 */
export function hintDue(lastActivityAt: number, lastHintAt: number, now: number, afterSeconds: number): boolean {
  const quietFor = now - lastActivityAt;
  return quietFor >= afterSeconds * 1000 && lastHintAt < lastActivityAt;
}
