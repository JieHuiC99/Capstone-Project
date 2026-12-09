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
import {
  cachedQueue,
  cacheQueue,
  isRetryable,
  newRating,
  pendingRatings,
  queueRating,
  rateOrQueue,
  syncPending,
} from "../offline";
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

  test("test_FR_FSRS_05_validation_error_is_dropped_and_the_next_rating_still_sent", async () => {
    await queueRating(newRating(1, 3, 100));
    await queueRating(newRating(2, 3, 100));
    submit.mockRejectedValueOnce(new ApiError(400, "Please correct the highlighted fields.")).mockResolvedValueOnce({});
    expect(await syncPending()).toEqual({ sent: 2, remaining: 0 });
    expect(submit).toHaveBeenCalledTimes(2);
  });

  test.each([
    [500, "server error"],
    [502, "Render waking up"],
    [503, "unavailable"],
    [504, "gateway timeout"],
    [401, "signed out"],
    [408, "request timeout"],
    [429, "rate limited"],
  ])("test_FR_FSRS_05_http_%i_%s_keeps_the_rating_for_retry", async (status) => {
    const first = newRating(1, 3, 100);
    await queueRating(first);
    await queueRating(newRating(2, 3, 100));
    submit.mockRejectedValueOnce(new ApiError(status, "failed"));

    expect(await syncPending()).toEqual({ sent: 0, remaining: 2 });
    expect(submit).toHaveBeenCalledTimes(1); // stops, so ratings stay in order
    expect((await pendingRatings())[0].clientReviewId).toBe(first.clientReviewId);
  });

  test("test_FR_FSRS_05_unknown_error_keeps_the_rating", async () => {
    await queueRating(newRating(1, 3, 100));
    submit.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await syncPending()).toEqual({ sent: 0, remaining: 1 });
  });

  test("test_FR_FSRS_05_same_rating_is_never_queued_twice", async () => {
    const rating = newRating(1, 3, 100);
    await queueRating(rating);
    await queueRating(rating);
    expect(await pendingRatings()).toHaveLength(1);
  });

  test("test_FR_FSRS_05_concurrent_syncs_send_each_rating_once", async () => {
    await queueRating(newRating(1, 3, 100));
    submit.mockResolvedValue({});
    const [a, b] = await Promise.all([syncPending(), syncPending()]);
    expect(a).toEqual(b);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  test("test_FR_FSRS_05_rating_queued_during_a_sync_is_kept", async () => {
    await queueRating(newRating(1, 3, 100));
    const late = newRating(2, 3, 100);
    submit.mockImplementationOnce(async () => {
      await queueRating(late); // the learner rates another card while the sync is sending
      return {};
    });
    expect(await syncPending()).toEqual({ sent: 1, remaining: 1 });
    expect((await pendingRatings()).map((p) => p.clientReviewId)).toEqual([late.clientReviewId]);
  });
});

describe("FR-FSRS-05 rateOrQueue (Review and deck study)", () => {
  test("test_FR_FSRS_05_online_rating_is_sent_with_its_client_id", async () => {
    const rating = newRating(7, 3, 900);
    submit.mockResolvedValueOnce({ card: card(7), next_due: "2026-11-21T00:00:00Z" });
    const out = await rateOrQueue(rating);
    expect(out.status).toBe("sent");
    expect(submit.mock.calls[0][3]).toEqual({ clientReviewId: rating.clientReviewId, reviewedAt: rating.reviewedAt });
    expect(await pendingRatings()).toEqual([]);
  });

  test("test_FR_FSRS_05_backend_down_then_recovered_syncs_once_without_duplicates", async () => {
    const rating = newRating(7, 4, 900);
    submit.mockRejectedValueOnce(new ApiError(503, "Service unavailable"));
    expect((await rateOrQueue(rating)).status).toBe("queued");
    expect(await pendingRatings()).toEqual([rating]);

    // Still down: the rating stays queued.
    submit.mockRejectedValueOnce(new ApiError(502, "Bad gateway"));
    expect(await syncPending()).toEqual({ sent: 0, remaining: 1 });

    // Recovered: sent once, with the same client id, so the server cannot count it twice.
    submit.mockResolvedValueOnce({});
    expect(await syncPending()).toEqual({ sent: 1, remaining: 0 });
    const ids = submit.mock.calls.map((call) => call[3].clientReviewId);
    expect(new Set(ids)).toEqual(new Set([rating.clientReviewId]));
    expect(await syncPending()).toEqual({ sent: 0, remaining: 0 });
    expect(submit).toHaveBeenCalledTimes(3);
  });

  test("test_FR_FSRS_05_permanent_rejection_is_reported_not_queued", async () => {
    submit.mockRejectedValueOnce(new ApiError(404, "Not found"));
    await expect(rateOrQueue(newRating(7, 3, 100))).rejects.toThrow("Not found");
    expect(await pendingRatings()).toEqual([]);
  });

  test.each([
    [0, true],
    [401, true],
    [408, true],
    [429, true],
    [500, true],
    [503, true],
    [400, false],
    [403, false],
    [404, false],
  ])("test_FR_FSRS_05_status_%i_retryable_%s", (status, expected) => {
    expect(isRetryable(new ApiError(status, "x"))).toBe(expected);
  });
});
