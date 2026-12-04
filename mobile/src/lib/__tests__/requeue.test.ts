jest.mock("../api", () => ({ apiFetch: jest.fn() }));
jest.mock("../stats", () => ({ deviceTimeZone: () => "UTC" }));

import { requeue, type ReviewCard } from "../reviews";

const NOW = Date.parse("2026-12-06T09:00:00Z");
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

function card(id: number, state: 1 | 2 | 3, dueInMinutes: number): ReviewCard {
  return {
    id,
    expression: `w${id}`,
    reading: "",
    meaning: "",
    level: "N5",
    state,
    due: at(dueInMinutes),
    last_review: null,
  };
}

describe("FR-FSRS-01/02 learning cards come back in the same session (Anki learn-ahead)", () => {
  const queue = [card(1, 1, -5), card(2, 2, -3), card(3, 2, -1)];

  test("test_FR_FSRS_02_hard_card_is_shown_again_after_the_due_cards", () => {
    const next = requeue(queue, 0, card(1, 1, 5), NOW);
    expect(next.map((c) => c.id)).toEqual([1, 2, 3, 1]);
  });

  test("test_FR_FSRS_02_card_due_soon_goes_before_later_learning_cards", () => {
    const withLater = [...queue, card(4, 1, 10)];
    const next = requeue(withLater, 0, card(1, 1, 1), NOW);
    expect(next.map((c) => c.id)).toEqual([1, 2, 3, 1, 4]);
  });

  test("test_FR_FSRS_02_graduated_card_is_not_requeued", () => {
    expect(requeue(queue, 0, card(1, 2, 60 * 24 * 8), NOW)).toBe(queue);
  });

  test("test_FR_FSRS_02_learning_card_beyond_learn_ahead_waits", () => {
    expect(requeue(queue, 0, card(1, 1, 60), NOW)).toBe(queue);
  });

  test("test_FR_FSRS_02_last_card_rated_hard_keeps_the_session_open", () => {
    const one = [card(7, 1, 0)];
    expect(requeue(one, 0, card(7, 1, 5), NOW).map((c) => c.id)).toEqual([7, 7]);
  });
});
