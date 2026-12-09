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
  if (pending.some((p) => p.clientReviewId === rating.clientReviewId)) return; // already queued
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify([...pending, rating]));
}

/** True when the request failed because the server could not be reached (not a 4xx/5xx). */
export const isOffline = (error: unknown) => error instanceof ApiError && error.status === 0;

/**
 * True when a rating should be kept and sent again later: no connection or a timeout (0), the
 * server failing or waking up (5xx; Render's free tier sleeps, ADR-023), a signed-out session
 * (401: the rating is still the learner's and goes through after signing in again), a request
 * timeout (408) or rate limiting (429). Any other 4xx means the server will never accept it.
 */
export function isRetryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true; // unknown failure: keep it, never lose a rating
  const s = error.status;
  return s === 0 || s === 401 || s === 408 || s === 429 || s >= 500;
}

type Submitted = Awaited<ReturnType<typeof submitReview>>;

/**
 * FR-FSRS-05: rate a card online when possible, otherwise queue it. Used by both the Review
 * screen and deck study, so the two cannot drift apart. The rating carries its client id and
 * time from the start, so a request that reached the server but lost its response is not
 * counted twice when the queued copy is sent.
 *
 * Returns the server's result, or `queued` when it was saved on the device. Throws only when
 * the server rejected the rating for good (e.g. the card no longer exists).
 */
export async function rateOrQueue(
  pending: PendingRating,
): Promise<{ status: "sent"; result: Submitted } | { status: "queued" }> {
  try {
    const result = await submitReview(pending.cardId, pending.rating, pending.durationMs, {
      clientReviewId: pending.clientReviewId,
      reviewedAt: pending.reviewedAt,
    });
    return { status: "sent", result };
  } catch (error) {
    if (!isRetryable(error)) throw error;
    await queueRating(pending);
    return { status: "queued" };
  }
}

let syncing: Promise<{ sent: number; remaining: number }> | null = null;

/**
 * Send queued ratings in order. Stops at the first failure worth retrying (offline, server
 * down or waking, signed out) and keeps that rating and the rest; ratings the server rejects
 * for good (other 4xx, e.g. a card that no longer exists) are dropped so they cannot block the
 * queue. Concurrent calls share one run, and ratings queued during a run are kept.
 */
export function syncPending(): Promise<{ sent: number; remaining: number }> {
  syncing ??= runSync().finally(() => {
    syncing = null;
  });
  return syncing;
}

async function runSync(): Promise<{ sent: number; remaining: number }> {
  const pending = await pendingRatings();
  const done = new Set<string>();
  for (const item of pending) {
    try {
      await submitReview(item.cardId, item.rating, item.durationMs, {
        clientReviewId: item.clientReviewId,
        reviewedAt: item.reviewedAt,
      });
    } catch (error) {
      if (isRetryable(error)) break;
      // rejected by the server for good: drop it rather than retry forever
    }
    done.add(item.clientReviewId);
  }
  // Re-read, so a rating queued while this run was sending is not overwritten.
  const remaining = (await pendingRatings()).filter((p) => !done.has(p.clientReviewId));
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(remaining));
  return { sent: done.size, remaining: remaining.length };
}
