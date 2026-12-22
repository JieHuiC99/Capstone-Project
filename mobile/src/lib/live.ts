/** Live rooms (FR-LIVE-01..04, ADR-020): REST calls to Django; live-socket.ts keeps the room current (ADR-031). */
import { ApiError, apiFetch } from "./api";
import type { Finding } from "./chat";
import { recordingForm } from "./voice";
import type { LearnerSummary } from "./tutoring";

export type TopicCard = {
  kind: "topic" | "roleplay";
  slug: string;
  title: string;
  title_en?: string;
  opener?: string;
  opener_en?: string;
  roles?: string;
  vocabulary?: { expression: string; reading?: string; meaning?: string }[];
};

export type Member = { role: "host" | "guest"; name: string; you: boolean; consented: boolean };

export type RoomState = {
  id: number;
  code: string | null;
  qr_text: string | null;
  status: "waiting" | "active" | "ended";
  mode: "peer" | "tutor";
  language: string;
  level: string;
  expires_at: string;
  last_seq: number;
  /** The Supabase Realtime channel for this room (ADR-031); members only. */
  channel: string | null;
  topic: TopicCard;
  hint_after_seconds: number;
  /** The speech service can recognise this room's language (ja, zh). */
  voice_available: boolean;
  me: "host" | "guest" | null;
  members: Member[];
  tutor_panel: boolean;
};

export type LiveMessage = {
  seq: number;
  author: "me" | "partner";
  text: string;
  via: "text" | "voice";
  deleted: boolean;
  client_msg_id: string | null;
  feedback: Finding[];
  created_at: string;
};

export type Hint = { text: string; en: string; index: number; count: number; after_seconds: number };

/** A word from the chat: `mine` if you used it, `in_deck` if you already have a card for it. */
export type ChatWord = { expression: string; reading: string; meaning: string; mine: boolean; in_deck: boolean };

export type Summary = {
  messages: number;
  voice_messages: number;
  partner_messages: number;
  minutes: number;
  /** Every word from the chat, both sides (FR-LIVE-03). */
  words: ChatWord[];
  findings: Finding[];
  accepted_at?: string | null;
};

export type TopicsResponse = {
  level: string;
  topics: TopicCard[];
  roleplays: { slug: string; title: string }[];
};

const VOICE_TIMEOUT_MS = 60_000;

export const listTopics = () => apiFetch<TopicsResponse>("/api/live/topics/");

export const createRoom = (body: { topic?: string; scenario?: string; mode?: "peer" | "tutor"; tutor_link?: number }) =>
  apiFetch<RoomState>("/api/live/rooms/", { method: "POST", body: JSON.stringify(body) });

export async function joinRoom(code: string): Promise<RoomState> {
  const call = () =>
    apiFetch<RoomState>("/api/live/rooms/join/", { method: "POST", body: JSON.stringify({ code }), timeoutMs: 40_000 });
  try {
    return await call();
  } catch (e) {
    // Slow start or a dropped reply: joining again is harmless for the partner (Django keeps one seat).
    if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) return call();
    throw e;
  }
}

export const getRoom = (id: number) => apiFetch<RoomState>(`/api/live/rooms/${id}/`);

export const consent = (id: number) => apiFetch<RoomState>(`/api/live/rooms/${id}/consent/`, { method: "POST" });

export const getHint = (id: number, index: number) => apiFetch<Hint>(`/api/live/rooms/${id}/hint/?index=${index}`);

export const endRoom = (id: number) => apiFetch<Summary>(`/api/live/rooms/${id}/end/`, { method: "POST" });

export const getSummary = (id: number) => apiFetch<Summary>(`/api/live/rooms/${id}/summary/`);

export const acceptWords = (id: number, words: string[]) =>
  apiFetch<{ created: number }>(`/api/live/rooms/${id}/summary/accept/`, {
    method: "POST",
    body: JSON.stringify({ words }),
  });

/** NFR-PERF-05: store a measure-mode run (round-trip timings only). */
export const postLatency = (
  id: number,
  run: { samples_ms: number[]; sent: number; lost: number; path: string; device: Record<string, string | number> },
) => apiFetch<{ id: number; n: number }>(`/api/live/rooms/${id}/latency/`, { method: "POST", body: JSON.stringify(run) });

export const tutorPanel = (id: number) => apiFetch<LearnerSummary>(`/api/live/rooms/${id}/tutor-panel/`);

/**
 * Push-to-talk, step 1 (FR-LIVE-02): the server recognises the recording in the room's language
 * and returns what it heard. Nothing is sent to the partner yet.
 */
export async function recogniseVoice(id: number, uri: string) {
  const body = await recordingForm(uri); // WAV on web (ADR-022)
  return apiFetch<{ transcript: string; attempt: { id: number } }>(`/api/live/rooms/${id}/voice/`, {
    method: "POST",
    body,
    timeoutMs: VOICE_TIMEOUT_MS,
  });
}

/** Push-to-talk, step 2: send what was heard, exactly as recognised. */
export const sendVoiceTurn = (id: number, attemptId: number, clientMsgId: string) =>
  apiFetch<LiveMessage>(`/api/live/rooms/${id}/voice/send/`, {
    method: "POST",
    body: JSON.stringify({ attempt_id: attemptId, client_msg_id: clientMsgId }),
  });

/** The Django calls the live channel makes (lib/live-socket.ts). */
export const liveApi = {
  room: getRoom,
  messages: (id: number, after: number) =>
    apiFetch<{ status: string; last_seq: number; messages: LiveMessage[] }>(
      `/api/live/rooms/${id}/messages/?after=${after}`,
    ),
  post: (id: number, text: string, clientMsgId: string) =>
    apiFetch<LiveMessage & { partner?: LiveMessage }>(`/api/live/rooms/${id}/messages/`, {
      method: "POST",
      body: JSON.stringify({ text, client_msg_id: clientMsgId }),
    }),
};
