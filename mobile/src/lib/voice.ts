import { Platform } from "react-native";

import { accessToken, apiFetch } from "./api";
import type { TurnResult } from "./chat";
import { config } from "./config";
import { audioFileName, filePart } from "./upload";

/** Spoken turns wait on ASR, the dialogue model and TTS; a cold start can be slow. */
const VOICE_TIMEOUT_MS = 90_000;

export type PracticeSentence = { id: number; level: string; text: string; meaning: string };

export type WordFeedback = { surface: string; reading: string; ok: boolean; wrong: number[] };

export type Attempt = {
  id: number;
  kind: "practice" | "conversation";
  transcript: string;
  score: number | null;
  asr_ms: number | null;
  dialogue_ms: number | null;
  tts_ms: number | null;
  server_ms: number | null;
  client_total_ms: number | null;
  has_audio: boolean;
};

export type PracticeResult = {
  attempt: Attempt;
  sentence: PracticeSentence;
  transcript: string;
  score: number;
  cer: number;
  words: WordFeedback[];
  extra: string;
};

/** `attempt` is null when a retry returned a turn that was already saved. */
export type VoiceTurnResult = TurnResult & { attempt: Attempt | null };

/** Device details stored with each attempt, so latency can be reported per phone (NFR-PERF-01). */
export function deviceInfo(): Record<string, string | number> {
  // A web browser has no Platform.constants (undefined), so fall back to the browser's name.
  const constants = (safely(() => Platform.constants) ?? {}) as Record<string, unknown>;
  const browser = typeof navigator !== "undefined" ? navigator.userAgent : "";
  return {
    os: Platform.OS,
    os_version: String(safely(() => Platform.Version) ?? ""),
    model: String(constants.Model ?? constants.model ?? (Platform.OS === "web" ? browserName(browser) : "unknown")),
    brand: String(constants.Brand ?? ""),
  };
}

function safely<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** A short browser label for latency reports (NFR-PERF-05), e.g. "Edge 131" or "Chrome 131". */
export function browserName(userAgent: string): string {
  // Order matters: Edge and Opera also say "Chrome", and Chrome also says "Safari".
  const brands: [RegExp, string][] = [
    [/Edg\/(\d+)/, "Edge"],
    [/OPR\/(\d+)/, "Opera"],
    [/Firefox\/(\d+)/, "Firefox"],
    [/Chrome\/(\d+)/, "Chrome"],
    [/Version\/(\d+).*Safari/, "Safari"],
  ];
  for (const [pattern, name] of brands) {
    const match = pattern.exec(userAgent);
    if (match) return `${name} ${match[1]}`;
  }
  return "browser";
}

/** A recording as multipart form data: m4a from the phone, WAV from the web recorder (ADR-022). */
export async function recordingForm(
  uri: string,
  extra: Record<string, string> = {},
): Promise<FormData> {
  const form = new FormData();
  const audio = await filePart(uri);
  form.append("audio", audio, audioFileName(audio.type));
  form.append("device", JSON.stringify(deviceInfo()));
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  return form;
}

/** FR-VOICE-03: practice sentences for the learner's level. */
export const listSentences = () => apiFetch<PracticeSentence[]>("/api/voice/sentences/");

/** FR-VOICE-01/03: score a recording of a practice sentence. */
export const practise = async (
  sentenceId: number,
  uri: string,
  mode: "practice" | "shadowing" = "practice",
) =>
  apiFetch<PracticeResult>("/api/voice/practice/", {
    method: "POST",
    body: await recordingForm(uri, { sentence_id: String(sentenceId), mode }),
    timeoutMs: VOICE_TIMEOUT_MS,
  });

export type ListeningResult = Omit<PracticeResult, "transcript"> & { answer: string };

/** FR-VOICE-05: score what the learner typed after hearing a sentence. */
export const listen = (sentenceId: number, answer: string) =>
  apiFetch<ListeningResult>("/api/voice/listening/", {
    method: "POST",
    body: JSON.stringify({ sentence_id: sentenceId, answer }),
  });

/** FR-VOICE-01/02: send a spoken message to a chat or roleplay. */
export const speakTurn = async (conversationId: number, uri: string, turnId?: string) =>
  apiFetch<VoiceTurnResult>(`/api/conversations/${conversationId}/voice/`, {
    method: "POST",
    body: await recordingForm(uri, turnId ? { turn_id: turnId } : {}),
    timeoutMs: VOICE_TIMEOUT_MS,
  });

export type RepeatResult = Omit<PracticeResult, "sentence"> & { reference: string };

/** FR-VOICE-08: score the learner saying a sentence of their conversation again. */
export const repeatTurn = async (conversationId: number, text: string, uri: string) =>
  apiFetch<RepeatResult>(`/api/conversations/${conversationId}/repeat/`, {
    method: "POST",
    body: await recordingForm(uri, { text }),
    timeoutMs: VOICE_TIMEOUT_MS,
  });

/** NFR-PERF-01: report the end-to-end time measured on the phone. */
export const reportTiming = (attemptId: number, clientTotalMs: number) =>
  apiFetch<Attempt>(`/api/voice/attempts/${attemptId}/`, {
    method: "PATCH",
    body: JSON.stringify({ client_total_ms: Math.round(clientTotalMs), device: deviceInfo() }),
  });

/**
 * An authenticated audio source. expo-audio on the phone sends request headers; a browser's
 * audio element cannot, so the web build fetches the audio with the token and plays it from an
 * object URL (released by useApiAudio).
 */
export async function authedAudio(path: string) {
  const token = await accessToken();
  if (Platform.OS === "web") {
    const response = await fetch(`${config.apiBaseUrl}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!response.ok) throw new Error(`Audio could not be loaded (${response.status}).`);
    return { uri: URL.createObjectURL(await response.blob()) };
  }
  return {
    uri: `${config.apiBaseUrl}${path}`,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  };
}

export const replyAudioPath = (attemptId: number) => `/api/voice/attempts/${attemptId}/audio/`;
export const sentenceAudioPath = (sentenceId: number) =>
  `/api/voice/sentences/${sentenceId}/audio/`;

/** FR-PRIV-01: erase all voice data. */
export const deleteVoiceData = () =>
  apiFetch<{ attempts: number; audio_files: number; transcripts: number }>("/api/me/voice-data/", {
    method: "DELETE",
  });

/** FR-PRIV-01: delete the whole account (Supabase Auth user and all data). */
export const deleteAccount = () => apiFetch<null>("/api/me/", { method: "DELETE" });

/**
 * FR-VOICE-06: how long to record a shadowing repeat: about 0.35 s per character, at least 3 s,
 * times 1.5 for breathing room, capped at the recorder's 15 s limit.
 */
export function shadowSeconds(text: string): number {
  const spoken = Math.max(3, text.replace(/[\s。、.,!?！？]/g, "").length * 0.35);
  return Math.min(15, Math.round(spoken * 1.5 * 10) / 10);
}
