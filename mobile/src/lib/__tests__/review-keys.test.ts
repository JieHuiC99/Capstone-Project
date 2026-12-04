// FR-FSRS-02 on the web: keyboard shortcuts for showing and rating a card (docs/hci-review.md).
import { reviewKeyAction } from "@/lib/review-keys";

const card = { revealed: false, busy: false, hasCard: true };

describe("FR_FSRS_02 review keyboard shortcuts", () => {
  test("Space or Enter shows the answer; numbers do nothing before it is shown", () => {
    expect(reviewKeyAction(" ", card)).toEqual({ type: "reveal" });
    expect(reviewKeyAction("Enter", card)).toEqual({ type: "reveal" });
    expect(reviewKeyAction("3", card)).toBeNull();
  });

  test("1-4 rate a shown card with the matching FSRS rating", () => {
    const shown = { ...card, revealed: true };
    expect(reviewKeyAction("1", shown)).toEqual({ type: "rate", rating: 1 });
    expect(reviewKeyAction("4", shown)).toEqual({ type: "rate", rating: 4 });
    expect(reviewKeyAction("5", shown)).toBeNull();
    expect(reviewKeyAction(" ", shown)).toBeNull();
  });

  test("no rating while a rating is being saved or when no card is left", () => {
    expect(reviewKeyAction("3", { ...card, revealed: true, busy: true })).toBeNull();
    expect(reviewKeyAction(" ", { ...card, hasCard: false })).toBeNull();
  });

  test("? always toggles the shortcut list", () => {
    expect(reviewKeyAction("?", { ...card, busy: true })).toEqual({ type: "help" });
  });
});
