import { File } from "expo-file-system";
import { Platform } from "react-native";

import { accessToken, apiFetch } from "./api";
import type { TurnResult } from "./chat";
import { config } from "./config";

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

export type VoiceTurnResult = TurnResult & { attempt: Attempt };

/** Device details stored with each attempt, so latency can be reported per phone (NFR-PERF-01). */
export function deviceInfo(): Record<string, string | number> {
  const constants = Platform.constants as Record<string, unknown>;
  return {
    os: Platform.OS,
    os_version: String(Platform.Version),
    model: String(constants.Model ?? constants.model ?? "unknown"),
    brand: String(constants.Brand ?? ""),
  };
}

export function recordingForm(uri: string, extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  // Expo's fetch (the global fetch since SDK 54) rejects React Native's { uri, name, type }
  // descriptor ("Unsupported FormDataPart implementation"); expo-file-system's File is a Blob.
  form.append("audio", new File(uri), "recording.m4a");
  form.append("device", JSON.stringify(deviceInfo()));
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  return form;
}

/** FR-VOICE-03: practice sentences for the learner's level. */
export const listSentences = () => apiFetch<PracticeSentence[]>("/api/voice/sentences/");

/** FR-VOICE-01/03: score a recording of a practice sentence. */
export const practise = (sentenceId: number, uri: string, mode: "practice" | "shadowing" = "practice") =>
  apiFetch<PracticeResult>("/api/voice/practice/", {
    method: "POST",
    body: recordingForm(uri, { sentence_id: String(sentenceId), mode }),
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
export const speakTurn = (conversationId: number, uri: string) =>
  apiFetch<VoiceTurnResult>(`/api/conversations/${conversationId}/voice/`, {
    method: "POST",
    body: recordingForm(uri),
    timeoutMs: VOICE_TIMEOUT_MS,
  });

/** NFR-PERF-01: report the end-to-end time measured on the phone. */
export const reportTiming = (attemptId: number, clientTotalMs: number) =>
  apiFetch<Attempt>(`/api/voice/attempts/${attemptId}/`, {
    method: "PATCH",
    body: JSON.stringify({ client_total_ms: Math.round(clientTotalMs), device: deviceInfo() }),
  });

/** An authenticated audio source for expo-audio (it supports request headers). */
export async function authedAudio(path: string) {
  const token = await accessToken();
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
