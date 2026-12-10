/**
 * Camera AR API (FR-AR-01..03, ADR-016). Snapshots are uploaded once, processed in memory on the
 * laptop and never stored (NFR-PRIV-02); the phone deletes its cache copy after each upload.
 */
import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";
import { Platform } from "react-native";

import { apiFetch } from "./api";
import type { Box } from "./ar-geometry";
import { audioFileName, filePart, releaseUri } from "./upload";
import { deviceInfo, type WordFeedback } from "./voice";

const FRAME_TIMEOUT_MS = 8_000;
const SAY_TIMEOUT_MS = 60_000;
const IDENTIFY_TIMEOUT_MS = 30_000; // the first What's this? loads CLIP on the laptop

export type ArStatus = "new" | "learning" | "known";
export type ArItem = {
  id: number;
  expression: string;
  reading: string;
  meaning: string;
  english: string; // the object's English name, e.g. "tablet"
  concept: string;
  language: string; // e.g. "Japanese"
  level: string; // e.g. "N5"
  source: "course" | "around_me"; // exam-list word, or an "Around me" extra (ADR-017)
};

export type ArTag = {
  class_id: number;
  concept: string;
  english: string;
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

/** One "What's this?" answer (FR-AR-04): the best match first, then "or maybe" alternatives. */
export type Candidate = {
  concept: string;
  english: string;
  score: number;
  loose: boolean;
  item: ArItem;
  status: ArStatus;
  card_id: number | null;
};

export type IdentifyResult = {
  frame_id: number;
  model: string;
  candidates: Candidate[];
  timings: { decode_ms?: number; infer_ms?: number; server_ms: number };
};

/** A crop of the snapshot, normalised to 0-1. */
export type Crop = { x: number; y: number; w: number; h: number };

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
  if (Platform.OS === "web") return releaseUri(uri); // browser snapshots live in memory only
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
/** Snapshot settings for every AR frame: small JPEGs (the web default would be PNG, which the
 * server refuses). `imageType` only applies on the web. */
export const SNAPSHOT_OPTIONS = { quality: 0.5, shutterSound: false, imageType: "jpg" } as const;

export async function detectFrame(uri: string, previous?: { frameId: number; clientMs: number }) {
  const form = new FormData();
  form.append("frame", await filePart(uri), "frame.jpg");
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

/** FR-AR-04: ask what the object in `crop` is (CLIP on the laptop; first call loads it). */
export async function identifyFrame(uri: string, crop: Crop | null) {
  const form = new FormData();
  form.append("frame", await filePart(uri), "frame.jpg");
  form.append("device", JSON.stringify(deviceInfo()));
  if (crop) for (const [k, v] of Object.entries(crop)) form.append(k, v.toFixed(4));
  try {
    return await apiFetch<IdentifyResult>("/api/ar/identify/", {
      method: "POST",
      body: form,
      timeoutMs: IDENTIFY_TIMEOUT_MS,
    });
  } finally {
    discardSnapshot(uri);
  }
}

/** FR-AR-01: add the learner's card for a word from the word sheet (never a duplicate). */
/** One object the on-device detector can name, with the learner's word (ADR-030). */
export type ArWord = {
  class_id: number;
  concept: string;
  english: string;
  names: string[]; // every name the detector may use for it, lower case
  item: ArItem;
  status: ArStatus;
  card_id: number | null;
};

export const getArVocabulary = () =>
  apiFetch<{ language: string; words: ArWord[] }>("/api/ar/vocabulary/");

/** {detector name: word} for quick lookup on every frame. */
export function wordsByName(words: ArWord[]): Map<string, ArWord> {
  const map = new Map<string, ArWord>();
  for (const word of words) for (const name of word.names) if (!map.has(name)) map.set(name, word);
  return map;
}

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
export async function sayIt(itemId: number, uri: string) {
  const form = new FormData();
  const audio = await filePart(uri);
  form.append("audio", audio, audioFileName(audio.type));
  form.append("device", JSON.stringify(deviceInfo()));
  return apiFetch<SayResult>(`/api/ar/say/${itemId}/`, {
    method: "POST",
    body: form,
    timeoutMs: SAY_TIMEOUT_MS,
  });
}

/** What Lotl says about a Say it score (0-100, from the character error rate). */
export function sayVerdict(score: number): { title: string; good: boolean } {
  if (score >= 85) return { title: "Spot on!", good: true };
  if (score >= 60) return { title: "Close! Try once more", good: false };
  return { title: "Not quite. Listen and try again", good: false };
}

export const STATUS_TEXT: Record<ArStatus, string> = { new: "New", learning: "Learning", known: "Known" };

/** Screen-reader text for a tag. */
export function tagLabel(tag: ArTag, hidden: boolean): string {
  if (hidden) return "Hidden word. Double tap, then say it.";
  const status = { new: "New word", learning: "Learning", known: "Known" }[tag.status];
  const reading = tag.item.reading && tag.item.reading !== tag.item.expression ? `, ${tag.item.reading}` : "";
  return `${tag.item.expression}${reading}, ${tag.english}. ${status}. Double tap for details.`;
}

/** What the word sheet shows (FR-AR-01/04); pure, so it is unit-tested. */
export function wordSheetModel(item: ArItem, status: ArStatus, saving = false) {
  const showReading = Boolean(item.reading) && item.reading !== item.expression;
  return {
    title: item.expression,
    reading: showReading ? item.reading : null,
    // The English course is glossed in Malay; every other course in English.
    meaningLabel: item.language === "English" ? "Meaning (Malay)" : "Meaning",
    meaning: item.meaning,
    english: item.english,
    language: item.language,
    badge: item.source === "around_me" ? "Around me · beyond the exam list" : `Exam list · ${item.level}`,
    canSave: status === "new",
    saveLabel: saving ? "Saving…" : status === "new" ? "Save to my review deck" : `In your deck · ${STATUS_TEXT[status]}`,
  };
}
