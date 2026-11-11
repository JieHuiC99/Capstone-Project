import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";

import { ApiError } from "./api";
import { answerDuration } from "./answer-time";
import { submitReview, type Rating, type ReviewCard } from "./reviews";

/**
 * Offline review (FR-FSRS-05).
 *
 * - The last due queue is cached on the device, so cards can be reviewed with
 *   no connection.
 * - Ratings made offline are queued with a client-generated id and the time
 *   they happened. When the connection returns they are sent in order; the
 *   server applies each id at most once, so a resend after a dropped
 *   response cannot double-count a rating.
 *
 * Only card text and ratings are stored; no tokens.
 */
const QUEUE_KEY = "offline.dueQueue.v1";
const PENDING_KEY = "offline.pendingRatings.v1";

export type PendingRating = {
  clientReviewId: string;
  cardId: number;
  rating: Rating;
  durationMs: number | null;
  reviewedAt: string;
};

async function read<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const cacheQueue = (cards: ReviewCard[]) =>
  AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(cards));

/** Cached due cards, minus those already rated offline. */
export async function cachedQueue(): Promise<ReviewCard[]> {
  const [cards, pending] = await Promise.all([
    read<ReviewCard[]>(QUEUE_KEY, []),
    read<PendingRating[]>(PENDING_KEY, []),
  ]);
  const rated = new Set(pending.map((p) => p.cardId));
  return cards.filter((card) => !rated.has(card.id));
}

export const pendingRatings = () => read<PendingRating[]>(PENDING_KEY, []);

export function newRating(cardId: number, rating: Rating, durationMs: number): PendingRating {
  return {
    clientReviewId: Crypto.randomUUID(),
    cardId,
    rating,
    durationMs: answerDuration(durationMs),
    reviewedAt: new Date().toISOString(),
  };
}

export async function queueRating(rating: PendingRating) {
  const pending = await pendingRatings();
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify([...pending, rating]));
}

/** True when the request failed because the server could not be reached (not a 4xx/5xx). */
export const isOffline = (error: unknown) => error instanceof ApiError && error.status === 0;

/**
 * Send queued ratings in order. Stops at the first network failure (still
 * offline) and keeps the rest; ratings the server rejects (e.g. a card that
 * no longer exists) are dropped so they cannot block the queue.
 */
export async function syncPending(): Promise<{ sent: number; remaining: number }> {
  const pending = await pendingRatings();
  let sent = 0;
  for (const item of pending) {
    try {
      await submitReview(item.cardId, item.rating, item.durationMs, {
        clientReviewId: item.clientReviewId,
        reviewedAt: item.reviewedAt,
      });
      sent += 1;
    } catch (error) {
      if (isOffline(error)) break;
      sent += 1; // rejected by the server: drop it rather than retry forever
    }
  }
  const remaining = pending.slice(sent);
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(remaining));
  return { sent, remaining: remaining.length };
}
