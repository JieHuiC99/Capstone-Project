/**
 * Anki-style study tools (FR-FSRS-07, 09, 11, 12; FR-DASH-04; ADR-013): deck options, the card
 * browser and card info, custom study, import/export and the review heatmap.
 */
import type { DocumentPickerAsset } from "expo-document-picker";
import { File } from "expo-file-system";
import { Platform } from "react-native";

import { accessToken, apiFetch, ApiError } from "./api";
import { config } from "./config";
import type { LanguageCode } from "./profile";
import type { ReviewCard } from "./reviews";
import { deviceTimeZone } from "./stats";

export type DeckSettings = {
  language: LanguageCode;
  new_per_day: number;
  max_reviews_per_day: number;
  learning_steps: number[]; // minutes; [] = FSRS defaults (1m, 10m)
  relearning_steps: number[]; // minutes; [] = FSRS default (10m)
  desired_retention: number | null; // null = the Profile's value
  maximum_interval_days: number;
  leech_threshold: number; // 0 = off
  new_order: "sequence" | "random";
  exam_date: string | null; // YYYY-MM-DD (FR-CERT-04)
  card_types: ("reverse" | "listening" | "cloze")[];
  profile_retention?: number;
};

export const getDeckSettings = (language: LanguageCode) =>
  apiFetch<DeckSettings>(`/api/decks/${language}/settings/`);

export const saveDeckSettings = (language: LanguageCode, changes: Partial<DeckSettings>) =>
  apiFetch<DeckSettings>(`/api/decks/${language}/settings/`, {
    method: "PUT",
    body: JSON.stringify(changes),
  });

export type CardFilter = {
  q?: string;
  state?: "new" | "learning" | "review" | "relearning";
  tag?: string;
  suspended?: boolean;
  page?: number;
};

export type CardPage = { count: number; page: number; pages: number; tags: string[]; cards: ReviewCard[] };

export function listCards(filter: CardFilter = {}) {
  const params = new URLSearchParams();
  if (filter.q) params.set("q", filter.q);
  if (filter.state) params.set("state", filter.state);
  if (filter.tag) params.set("tag", filter.tag);
  if (filter.suspended) params.set("suspended", "1");
  if (filter.page) params.set("page", String(filter.page));
  return apiFetch<CardPage>(`/api/cards/?${params.toString()}`);
}

export type CardInfo = {
  card: ReviewCard;
  stability: number | null;
  difficulty: number | null;
  recall_now: number | null;
  reviews: number;
  curve: { day: number; recall: number }[] | null;
  history: { reviewed_at: string; rating: 1 | 2 | 3 | 4; recall_before: number | null; due_after: string }[];
  source: string;
  scheduler: "fsrs" | "leitner";
};

export const getCardInfo = (id: number) => apiFetch<CardInfo>(`/api/cards/${id}/`);

export type CardAction = "suspend" | "unsuspend" | "bury" | "unbury" | "reset";

export const cardAction = (id: number, action: CardAction) =>
  apiFetch<{ card: ReviewCard }>(`/api/cards/${id}/action/`, {
    method: "POST",
    body: JSON.stringify({ action, tz: deviceTimeZone() }),
  });

export type CustomMode = "ahead" | "forgotten" | "tag" | "new";

export const customStudy = (mode: CustomMode, options: { days?: number; tag?: string; limit?: number } = {}) =>
  apiFetch<{ mode: CustomMode; count: number; cards: ReviewCard[] }>("/api/study/custom/", {
    method: "POST",
    body: JSON.stringify({ mode, ...options, tz: deviceTimeZone() }),
  });

export type ImportResult = { notes: number; created: number; already_imported: number; tag: string };

/** Upload a picked .apkg/.csv. Web gives a File; native needs expo-file-system's File (a Blob). */
export function importDeck(asset: DocumentPickerAsset) {
  const form = new FormData();
  if (Platform.OS === "web" && asset.file) form.append("file", asset.file, asset.name);
  else form.append("file", new File(asset.uri), asset.name);
  return apiFetch<ImportResult>("/api/import/", { method: "POST", body: form, timeoutMs: 60_000 });
}

/** The learner's cards as CSV text (FR-FSRS-12), fetched with the signed-in token. */
export async function exportCsv(): Promise<string> {
  const token = await accessToken();
  const response = await fetch(`${config.apiBaseUrl}/api/export/cards.csv`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new ApiError(response.status, "The export failed. Please try again.");
  return response.text();
}

export type Heatmap = {
  days: { date: string; count: number }[];
  current_streak: number;
  longest_streak: number;
  active_days: number;
  total_reviews: number;
  max_per_day: number;
};

export const getHeatmap = (days = 365) =>
  apiFetch<Heatmap>(`/api/stats/heatmap/?days=${days}&tz=${encodeURIComponent(deviceTimeZone())}`);

/** 0 (no reviews) .. 4 (the busiest days): the shade of a heatmap square. */
export function heatLevel(count: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || max <= 0) return 0;
  const share = count / max;
  return share > 0.75 ? 4 : share > 0.5 ? 3 : share > 0.25 ? 2 : 1;
}
