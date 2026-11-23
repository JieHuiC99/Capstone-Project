/**
 * Camera AR API (FR-AR-01..03, ADR-016). Snapshots are uploaded once, processed in memory on the
 * laptop and never stored (NFR-PRIV-02); the phone deletes its cache copy after each upload.
 */
import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";

import { apiFetch } from "./api";
import type { Box } from "./ar-geometry";
import { deviceInfo, type WordFeedback } from "./voice";

const FRAME_TIMEOUT_MS = 8_000;
const SAY_TIMEOUT_MS = 60_000;

export type ArStatus = "new" | "learning" | "known";
export type ArItem = { id: number; expression: string; reading: string; meaning: string };

export type ArTag = {
  class_id: number;
  score: number;
  box: Box;
  item: ArItem;
  status: ArStatus;
  card_id: number | null;
};

export type DetectResult = {
  frame_id: number;
  width: number;
  height: number;
  model: string;
  tags: ArTag[];
  timings: { decode_ms?: number; infer_ms?: number; server_ms: number };
};

export type HuntTarget = {
  card_id: number;
  item: ArItem;
  hint: string;
  reason: "due" | "at_risk";
  recall: number | null;
};

export type HuntOutcome = "found" | "found_after_hint" | "gave_up" | "skip";

export type SayResult = {
  item: ArItem;
  transcript: string;
  score: number;
  cer: number;
  words: WordFeedback[];
};

/** Delete the snapshot from the phone's cache; it is never kept (NFR-PRIV-02). */
export function discardSnapshot(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // already gone: nothing to do
  }
}

/**
 * Upload one snapshot. `previous` reports how long the last frame took on the phone (capture
 * finished -> tags received), so latency can be measured end to end (NFR-PERF-04).
 */
export async function detectFrame(uri: string, previous?: { frameId: number; clientMs: number }) {
  const form = new FormData();
  form.append("frame", new File(uri), "frame.jpg");
  form.append("device", JSON.stringify(deviceInfo()));
  if (previous) {
    form.append("previous_frame_id", String(previous.frameId));
    form.append("previous_client_ms", String(Math.round(previous.clientMs)));
  }
  try {
    return await apiFetch<DetectResult>("/api/ar/detect/", {
      method: "POST",
      body: form,
      timeoutMs: FRAME_TIMEOUT_MS,
    });
  } finally {
    discardSnapshot(uri);
  }
}

/** FR-AR-01: add the learner's card for a tapped tag (never a duplicate). */
export const addArCard = (itemId: number) =>
  apiFetch<{ card_id: number; created: boolean; status: ArStatus }>("/api/ar/cards/", {
    method: "POST",
    body: JSON.stringify({ item_id: itemId }),
  });

/** FR-AR-02: due and least-remembered words that the camera can find. */
export const getHunt = () =>
  apiFetch<{ targets: HuntTarget[]; seen_seconds: number }>("/api/ar/hunt/");

/** FR-AR-02: one hunt outcome becomes one FSRS review (skip: none). */
export const sendHuntResult = (cardId: number, outcome: HuntOutcome) =>
  apiFetch<{ reviewed: boolean; rating?: number }>(`/api/ar/hunt/${cardId}/result/`, {
    method: "POST",
    body: JSON.stringify({ outcome, client_review_id: Crypto.randomUUID() }),
  });

/** FR-AR-03: score the learner saying a hidden word. */
export function sayIt(itemId: number, uri: string) {
  const form = new FormData();
  form.append("audio", new File(uri), "recording.m4a");
  form.append("device", JSON.stringify(deviceInfo()));
  return apiFetch<SayResult>(`/api/ar/say/${itemId}/`, {
    method: "POST",
    body: form,
    timeoutMs: SAY_TIMEOUT_MS,
  });
}

/** Screen-reader text for a tag. */
export function tagLabel(tag: ArTag, hidden: boolean): string {
  if (hidden) return "Hidden word. Double tap, then say it.";
  const status = { new: "New word", learning: "Learning", known: "Known" }[tag.status];
  const reading = tag.item.reading && tag.item.reading !== tag.item.expression ? `, ${tag.item.reading}` : "";
  return `${tag.item.expression}${reading}, ${tag.item.meaning}. ${status}. Double tap to hear it and save it.`;
}
