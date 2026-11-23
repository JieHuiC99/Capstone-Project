/**
 * Lotl's hunt (FR-AR-02) as a pure reducer, so every transition is unit-tested.
 *
 *   loading -> prompting (or empty) -> hinted -> submitting -> result -> next target ... -> done
 *
 * Seeing the target on camera submits "found" (or "found_after_hint" once a hint was shown).
 * "Give up" submits gave_up (Again); "Skip" records no review, for when the object is not around
 * or the detector misses it. The server re-checks that the object was really seen.
 */
import type { HuntOutcome, HuntTarget } from "./ar";

export type HuntPhase = "loading" | "empty" | "prompting" | "submitting" | "result" | "done";

export type HuntState = {
  phase: HuntPhase;
  targets: HuntTarget[];
  index: number;
  hinted: boolean;
  outcome: HuntOutcome | null;
  error: string | null;
  found: number;
};

export type HuntAction =
  | { type: "loaded"; targets: HuntTarget[] }
  | { type: "hint" }
  | { type: "detected"; itemIds: number[] }
  | { type: "giveUp" }
  | { type: "skip" }
  | { type: "submitted" }
  | { type: "failed"; message: string }
  | { type: "next" }
  | { type: "restart" };

export const initialHunt: HuntState = {
  phase: "loading",
  targets: [],
  index: 0,
  hinted: false,
  outcome: null,
  error: null,
  found: 0,
};

export const currentTarget = (s: HuntState): HuntTarget | null => s.targets[s.index] ?? null;

function submit(s: HuntState, outcome: HuntOutcome): HuntState {
  return { ...s, phase: "submitting", outcome, error: null };
}

export function huntReducer(s: HuntState, a: HuntAction): HuntState {
  switch (a.type) {
    case "loaded":
      return { ...initialHunt, targets: a.targets, phase: a.targets.length ? "prompting" : "empty" };
    case "restart":
      return initialHunt;
    case "hint":
      return s.phase === "prompting" ? { ...s, hinted: true } : s;
    case "detected": {
      const target = currentTarget(s);
      if (s.phase !== "prompting" || !target || !a.itemIds.includes(target.item.id)) return s;
      return submit(s, s.hinted ? "found_after_hint" : "found");
    }
    case "giveUp":
      return s.phase === "prompting" ? submit(s, "gave_up") : s;
    case "skip":
      return s.phase === "prompting" ? submit(s, "skip") : s;
    case "submitted": {
      if (s.phase !== "submitting") return s;
      const found = s.outcome === "found" || s.outcome === "found_after_hint";
      return { ...s, phase: "result", found: s.found + (found ? 1 : 0) };
    }
    case "failed":
      // e.g. the server had not seen the object (409): keep hunting the same target.
      return s.phase === "submitting" ? { ...s, phase: "prompting", outcome: null, error: a.message } : s;
    case "next": {
      if (s.phase !== "result") return s;
      const index = s.index + 1;
      const done = index >= s.targets.length;
      return { ...s, index, hinted: false, outcome: null, error: null, phase: done ? "done" : "prompting" };
    }
  }
}
