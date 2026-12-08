import { completionKind, parseTags, sessionProgress, type DeckCounts } from "../decks";

jest.mock("../api", () => ({ apiFetch: jest.fn() }));

const base: DeckCounts = {
  total: 10,
  new: 0,
  learning: 0,
  review: 10,
  due_now: 0,
  due_today: 0,
  studied_today: 5,
  learned: 10,
  progress: 1,
};

describe("FR-FSRS-16 study sessions", () => {
  test("test_FR_FSRS_16_progress_counts_completed_left_position_and_percent", () => {
    expect(sessionProgress(12, 18)).toEqual({ done: 12, left: 18, total: 30, position: 13, percent: 40 });
    expect(sessionProgress(0, 5).position).toBe(1);
    expect(sessionProgress(5, 0)).toMatchObject({ total: 5, percent: 100, position: 5 });
  });

  test("test_FR_FSRS_16_the_three_endings_are_told_apart", () => {
    // More due now, or new cards still allowed today: the session can continue.
    expect(completionKind({ ...base, due_now: 3, learned: 7 }, 0)).toBe("more");
    expect(completionKind({ ...base, new: 4, learned: 6 }, 2)).toBe("more");
    // New cards left but today's new-card limit is used up: done for today, not complete.
    expect(completionKind({ ...base, new: 4, learned: 6 }, 0)).toBe("done-today");
    // Every card has reached review: the whole deck is learnt.
    expect(completionKind(base, 10)).toBe("deck-complete");
    // An empty deck is never "complete".
    expect(completionKind({ ...base, total: 0, learned: 0 }, 10)).toBe("done-today");
  });

  test("test_FR_FSRS_15_tags_are_split_and_deduplicated", () => {
    expect(parseTags("food, travel  verbs,food")).toEqual(["food", "travel", "verbs"]);
    expect(parseTags("   ")).toEqual([]);
  });
});
