// Phase 6 (FR-FSRS-01/11/16): where a study session's cards come from, and how it ends.
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("../api", () => {
  class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }
  return { ApiError, apiFetch: jest.fn() };
});
jest.mock("../reviews", () => ({ getDueQueue: jest.fn(), submitReview: jest.fn() }));
jest.mock("../deck-tools", () => ({ customStudy: jest.fn() }));
jest.mock("../decks", () => ({
  ...jest.requireActual("../decks"),
  getSession: jest.fn(),
}));

import AsyncStorage from "@react-native-async-storage/async-storage";

import { ApiError } from "../api";
import { customStudy } from "../deck-tools";
import { getSession, type DeckCounts } from "../decks";
import { cacheQueue, newRating, queueRating } from "../offline";
import { getDueQueue, submitReview } from "../reviews";
import { deckSource, dueSource, endingFor, endingText } from "../study-sources";
import { dueTotal } from "../deck-picker";

const card = (id: number) => ({ id, expression: `w${id}`, reading: "", meaning: "m", level: "N5", state: 2 as const, due: "2026-12-01T00:00:00Z", last_review: null });
const counts = (over: Partial<DeckCounts> = {}): DeckCounts => ({
  total: 20, new: 0, learning: 0, review: 20, due_now: 0, due_today: 0, studied_today: 0, learned: 10, progress: 0.5, ...over,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe("dueSource", () => {
  test("test_FR_FSRS_01_loads_everything_due_and_keeps_a_copy_for_offline_use", async () => {
    (getDueQueue as jest.Mock).mockResolvedValue({ cards: [card(1), card(2)] });
    const batch = await dueSource().load();
    expect(batch.cards.map((c) => c.id)).toEqual([1, 2]);
    expect(batch.offline).toBeUndefined();
    expect(batch.banner).toBeUndefined();
    expect(await AsyncStorage.getItem("offline.dueQueue.v1")).toContain('"id":1');
  });

  test("test_FR_FSRS_11_custom_study_has_its_own_banner_and_is_not_cached", async () => {
    (customStudy as jest.Mock).mockResolvedValue({ cards: [card(7)] });
    const batch = await dueSource({ custom: "tag", tag: "mistake" }).load();
    expect(customStudy).toHaveBeenCalledWith("tag", { days: undefined, tag: "mistake" });
    expect(batch.banner).toMatch(/Custom study/);
    expect(getDueQueue).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem("offline.dueQueue.v1")).toBeNull();
  });

  test("test_FR_FSRS_05_without_a_connection_the_cached_queue_is_used_minus_cards_rated_offline", async () => {
    await cacheQueue([card(1), card(2), card(3)] as never);
    await queueRating(newRating(2, 3, 1000)); // card 2 was already rated offline
    // Offline: neither the queued rating nor the queue itself can reach the server.
    (submitReview as jest.Mock).mockRejectedValue(new ApiError(0, "offline"));
    (getDueQueue as jest.Mock).mockRejectedValue(new ApiError(0, "offline"));
    const batch = await dueSource().load();
    expect(batch.offline).toBe(true);
    expect(batch.cards.map((c) => c.id)).toEqual([1, 3]);
  });

  test("test_FR_FSRS_05_a_real_server_error_is_not_mistaken_for_being_offline", async () => {
    (getDueQueue as jest.Mock).mockRejectedValue(new ApiError(500, "boom"));
    await expect(dueSource().load()).rejects.toThrow("boom");
  });

  test("test_FR_FSRS_11_each_custom_request_is_its_own_session", () => {
    const ids = [dueSource().id, dueSource({ custom: "ahead", days: 3 }).id, dueSource({ custom: "ahead", days: 7 }).id, dueSource({ custom: "tag", tag: "x" }).id];
    expect(new Set(ids).size).toBe(4);
  });
});

describe("deckSource", () => {
  test("test_FR_FSRS_16_loads_one_decks_session_with_its_counts", async () => {
    (getSession as jest.Mock).mockResolvedValue({
      deck: { id: 5, name: "Food", counts: counts({ due_now: 3 }) },
      cards: [card(1)],
      new_left_today: 4,
    });
    const batch = await deckSource(5).load();
    expect(getSession).toHaveBeenCalledWith(5);
    expect(batch.cards).toHaveLength(1);
    expect(batch.deck).toMatchObject({ name: "Food", newLeftToday: 4 });
    expect(batch.deck?.counts.due_now).toBe(3);
  });

  test("test_FR_FSRS_16_each_deck_is_its_own_session", () => {
    expect(deckSource(1).id).not.toBe(deckSource(2).id);
  });
});

describe("how a session ends", () => {
  test("test_FR_FSRS_16_more_cards_waiting_means_continue", () => {
    expect(endingFor({ cards: [card(1)] })).toEqual({ kind: "more", counts: undefined });
    const deck = { name: "d", counts: counts({ due_now: 2 }), newLeftToday: 0 };
    expect(endingFor({ cards: [card(1)], deck }).kind).toBe("more");
  });

  test("test_FR_FSRS_16_an_empty_deck_is_done_today_or_fully_learnt", () => {
    const today = { name: "d", counts: counts({ learned: 10, total: 20 }), newLeftToday: 0 };
    expect(endingFor({ cards: [], deck: today }).kind).toBe("done-today");
    const all = { name: "d", counts: counts({ learned: 20, total: 20 }), newLeftToday: 0 };
    expect(endingFor({ cards: [], deck: all }).kind).toBe("deck-complete");
    const unlockable = { name: "d", counts: counts({ new: 5, learned: 10 }), newLeftToday: 5 };
    expect(endingFor({ cards: [], deck: unlockable }).kind).toBe("more"); // new cards still to introduce
  });

  test("test_FR_FSRS_01_the_due_queue_just_says_nothing_more_is_due", () => {
    expect(endingFor({ cards: [] })).toEqual({ kind: "done-today" });
  });

  test("test_FR_FSRS_16_the_ending_screen_wording", () => {
    expect(endingText({ kind: "deck-complete" }, 5, true).headline).toBe("Every card in this deck is learnt");
    expect(endingText({ kind: "more" }, 5, false).headline).toBe("Session finished");
    expect(endingText({ kind: "done-today", counts: counts({ due_today: 2 }) }, 5, true).line).toContain("2 cards come back later today");
    expect(endingText({ kind: "done-today", counts: counts({ due_today: 1 }) }, 5, true).line).toContain("1 card come back");
    expect(endingText({ kind: "done-today", counts: counts() }, 5, true).line).toContain("New cards unlock tomorrow");
    expect(endingText({ kind: "done-today" }, 5, false).headline).toBe("Session complete!");
    expect(endingText({ kind: "done-today" }, 0, false).headline).toBe("Nothing due right now");
  });
});

describe("the deck picker", () => {
  test("test_FR_FSRS_14_due_total_adds_every_decks_due_cards", () => {
    const deck = (id: number, due: number) => ({ id, name: "d", description: "", builtin: false, language: "ja", counts: counts({ due_now: due }) });
    expect(dueTotal([deck(0, 12), deck(1, 3), deck(2, 0)])).toBe(15);
    expect(dueTotal([])).toBe(0);
  });
});
