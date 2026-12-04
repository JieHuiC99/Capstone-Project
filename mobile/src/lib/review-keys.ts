import type { Rating } from "@/lib/reviews";

export type ReviewKeyState = { revealed: boolean; busy: boolean; hasCard: boolean };
export type ReviewKeyAction = { type: "reveal" } | { type: "rate"; rating: Rating } | { type: "help" } | null;

/**
 * Web keyboard shortcuts for Review (HCI: flexibility and efficiency of use): Space or Enter shows
 * the answer, 1-4 rate it, "?" toggles the list. Pure, so it is tested without a browser.
 */
export function reviewKeyAction(key: string, state: ReviewKeyState): ReviewKeyAction {
  if (key === "?") return { type: "help" };
  if (!state.hasCard || state.busy) return null;
  if (!state.revealed && (key === " " || key === "Enter")) return { type: "reveal" };
  if (state.revealed && /^[1-4]$/.test(key)) return { type: "rate", rating: Number(key) as Rating };
  return null;
}
