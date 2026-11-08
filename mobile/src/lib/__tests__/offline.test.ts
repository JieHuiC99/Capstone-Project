jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-crypto", () => {
  let n = 0;
  return { randomUUID: () => `uuid-${++n}` };
});
jest.mock("../config", () => ({ config: { apiBaseUrl: "http://api", supabaseUrl: "x", supabasePublishableKey: "x" } }));
jest.mock("../supabase", () => ({ supabase: { auth: { getSession: jest.fn(), signOut: jest.fn() } } }));
jest.mock("../reviews", () => ({ submitReview: jest.fn() }));

import AsyncStorage from "@react-native-async-storage/async-storage";

import { ApiError } from "../api";
import { cachedQueue, cacheQueue, newRating, pendingRatings, queueRating, syncPending } from "../offline";
import { submitReview } from "../reviews";

const submit = submitReview as jest.Mock;
const card = (id: number) => ({
  id,
  expression: `w${id}`,
  reading: "r",
  meaning: "m",
  level: "N5",
  state: 1 as const,
  due: "2026-11-20T00:00:00Z",
  last_review: null,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  submit.mockReset();
});

describe("FR-FSRS-05 offline review", () => {
  test("test_FR_FSRS_05_cached_queue_excludes_cards_rated_offline", async () => {
    await cacheQueue([card(1), card(2), card(3)]);
    await queueRating(newRating(2, 3, 1500));
    expect((await cachedQueue()).map((c) => c.id)).toEqual([1, 3]);
  });

  test("test_FR_FSRS_05_each_rating_gets_a_unique_client_id_and_time", () => {
    const a = newRating(1, 3, 1234.6);
    const b = newRating(1, 3, 10);
    expect(a.clientReviewId).not.toEqual(b.clientReviewId);
    expect(a.durationMs).toBe(1235);
    expect(new Date(a.reviewedAt).toString()).not.toBe("Invalid Date");
  });

  test("test_FR_FSRS_05_sync_sends_in_order_with_ids_and_clears_the_queue", async () => {
    const first = newRating(1, 3, 100);
    const second = newRating(2, 1, 200);
    await queueRating(first);
    await queueRating(second);
    submit.mockResolvedValue({});

    expect(await syncPending()).toEqual({ sent: 2, remaining: 0 });
    expect(submit.mock.calls.map((call) => call[0])).toEqual([1, 2]);
    expect(submit.mock.calls[0][3]).toEqual({
      clientReviewId: first.clientReviewId,
      reviewedAt: first.reviewedAt,
    });
    expect(await pendingRatings()).toEqual([]);
  });

  test("test_FR_FSRS_05_still_offline_keeps_the_rest_for_later", async () => {
    await queueRating(newRating(1, 3, 100));
    await queueRating(newRating(2, 3, 100));
    submit.mockResolvedValueOnce({}).mockRejectedValueOnce(new ApiError(0, "offline"));

    expect(await syncPending()).toEqual({ sent: 1, remaining: 1 });
    expect((await pendingRatings()).map((p) => p.cardId)).toEqual([2]);
  });

  test("test_FR_FSRS_05_server_rejection_is_dropped_not_retried_forever", async () => {
    await queueRating(newRating(99, 3, 100));
    submit.mockRejectedValueOnce(new ApiError(404, "Not found"));
    expect(await syncPending()).toEqual({ sent: 1, remaining: 0 });
  });
});
