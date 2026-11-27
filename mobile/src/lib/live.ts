/** Live rooms (FR-LIVE-01..04, ADR-020): REST calls to Django. Messages go over live-socket.ts. */
import { Platform } from "react-native";

import { apiFetch } from "./api";
import type { Finding } from "./chat";
import { config } from "./config";
import { deviceInfo, recordingForm } from "./voice";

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
  topic: TopicCard;
  hint_after_seconds: number;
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

export type SuggestedWord = { expression: string; reading: string; meaning: string; from_partner: boolean };

export type Summary = {
  messages: number;
  voice_messages: number;
  partner_messages: number;
  minutes: number;
  words_used: { expression: string; reading: string }[];
  findings: Finding[];
  suggested: SuggestedWord[];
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

export const joinRoom = (code: string) =>
  apiFetch<RoomState>("/api/live/rooms/join/", { method: "POST", body: JSON.stringify({ code }) });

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

export const tutorPanel =(id: number) => apiFetch<Record<string, unknown>>(`/api/live/rooms/${id}/tutor-panel/`);

/** Push-to-talk: the server recognises the recording in the room's language (FR-LIVE-02). */
export async function sendVoice(id: number, uri: string, clientMsgId: string) {
  const body =
    Platform.OS === "web"
      ? await webRecordingForm(uri, clientMsgId)
      : recordingForm(uri, { client_msg_id: clientMsgId });
  return apiFetch<{ message: LiveMessage; attempt: { id: number } | null }>(`/api/live/rooms/${id}/voice/`, {
    method: "POST",
    body,
    timeoutMs: VOICE_TIMEOUT_MS,
  });
}

/** In a browser the recorder gives a blob: URL; upload its bytes. */
async function webRecordingForm(uri: string, clientMsgId: string): Promise<FormData> {
  const blob = await (await fetch(uri)).blob();
  const form = new FormData();
  form.append("audio", blob, blob.type.includes("webm") ? "recording.webm" : "recording.m4a");
  form.append("device", JSON.stringify(deviceInfo()));
  form.append("client_msg_id", clientMsgId);
  return form;
}

/** The realtime endpoint behind the relay: same host as the API (ADR-020). */
export function liveSocketUrl(apiBaseUrl: string = config.apiBaseUrl): string {
  return `${apiBaseUrl.replace(/^http/, "ws").replace(/\/+$/, "")}/live/ws`;
}
