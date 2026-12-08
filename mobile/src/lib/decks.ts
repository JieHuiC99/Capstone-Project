import { apiFetch } from "./api";
import { deviceTimeZone } from "./stats";
import type { ReviewCard } from "./reviews";

/** FR-FSRS-14..18 (ADR-029): the learner's decks, own cards and study sessions. */
export type DeckCounts = {
  total: number;
  new: number;
  learning: number;
  review: number;
  due_now: number;
  due_today: number;
  studied_today: number;
  learned: number;
  progress: number; // learned / total, 0..1
};

export type Deck = {
  id: number; // 0 = the built-in course deck
  name: string;
  description: string;
  builtin: boolean;
  language: string;
  counts: DeckCounts;
};

export type DeckCard = ReviewCard & { notes?: string; deck?: number; own?: boolean };

export type Session = {
  deck: Deck;
  total: number;
  parts: { review: number; learning: number; new: number };
  new_left_today: number;
  cards: DeckCard[];
};

export type DeckStats = {
  deck: Deck;
  reviews_total: number;
  again_total: number;
  streak: number;
  activity: { date: string; reviews: number }[];
};

export type CardFields = {
  front: string;
  back: string;
  reading?: string;
  notes?: string;
  example?: string;
  tags?: string[];
};

const tz = () => `tz=${encodeURIComponent(deviceTimeZone())}`;

export const listDecks = () => apiFetch<{ decks: Deck[] }>(`/api/decks/?${tz()}`).then((r) => r.decks);
export const getDeck = (id: number) => apiFetch<Deck>(`/api/decks/${id}/?${tz()}`);
export const createDeck = (name: string, description = "") =>
  apiFetch<Deck>(`/api/decks/?${tz()}`, { method: "POST", body: JSON.stringify({ name, description }) });
export const updateDeck = (id: number, changes: { name?: string; description?: string }) =>
  apiFetch<Deck>(`/api/decks/${id}/?${tz()}`, { method: "PATCH", body: JSON.stringify(changes) });
export const deleteDeck = (id: number, deleteCards: boolean) =>
  apiFetch<void>(`/api/decks/${id}/${deleteCards ? "?delete_cards=1" : ""}`, { method: "DELETE" });
export const deckCards = (id: number, filters: { q?: string; state?: string; tag?: string } = {}) => {
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
  return apiFetch<{ cards: DeckCard[] }>(`/api/decks/${id}/cards/?${query}`).then((r) => r.cards);
};
export const addCard = (deckId: number, fields: CardFields) =>
  apiFetch<DeckCard>(`/api/decks/${deckId}/cards/`, { method: "POST", body: JSON.stringify(fields) });
export const editCard = (cardId: number, changes: Partial<CardFields> & { deck?: number }) =>
  apiFetch<DeckCard>(`/api/deck-cards/${cardId}/`, { method: "PATCH", body: JSON.stringify(changes) });
export const deleteCard = (cardId: number) => apiFetch<void>(`/api/deck-cards/${cardId}/`, { method: "DELETE" });
export const getSession = (id: number) => apiFetch<Session>(`/api/decks/${id}/session/?${tz()}`);
export const getDeckStats = (id: number) => apiFetch<DeckStats>(`/api/decks/${id}/stats/?${tz()}`);

/** Tags typed as "food, travel  verbs" → ["food", "travel", "verbs"]. */
export function parseTags(text: string): string[] {
  return [...new Set(text.split(/[,\s]+/).map((t) => t.trim()).filter(Boolean))].slice(0, 10);
}

/**
 * FR-FSRS-16: the numbers above the study card. `done` counts cards rated and finished for this
 * session; a card that comes back (Again or Hard in learning) is still "left".
 */
export function sessionProgress(done: number, left: number) {
  const total = done + left;
  return {
    done,
    left,
    total,
    position: Math.min(done + 1, total),
    percent: total ? Math.round((done / total) * 100) : 100,
  };
}

export type SessionResult = { reviewed: number; again: number; correct: number; seconds: number };

/**
 * FR-FSRS-16: which of the three endings applies once the session queue is empty, from the deck's
 * fresh counts. Never says the deck is complete just because one session ended.
 */
export function completionKind(counts: DeckCounts, newLeftToday: number): "more" | "done-today" | "deck-complete" {
  if (counts.due_now > 0 || (counts.new > 0 && newLeftToday > 0)) return "more";
  if (counts.total > 0 && counts.learned === counts.total) return "deck-complete";
  return "done-today";
}
