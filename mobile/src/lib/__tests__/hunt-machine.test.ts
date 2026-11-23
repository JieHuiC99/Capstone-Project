import type { HuntTarget } from "../ar";
import { currentTarget, huntReducer, initialHunt, type HuntState } from "../hunt-machine";

const target = (id: number): HuntTarget => ({
  card_id: 100 + id,
  item: {
    id,
    expression: `w${id}`,
    reading: "",
    meaning: `m${id}`,
    english: `e${id}`,
    concept: `c${id}`,
    language: "Japanese",
    level: "N5",
    source: "course",
  },
  hint: `m${id}`,
  reason: "due",
  recall: null,
});

const loaded = (n = 2): HuntState => huntReducer(initialHunt, { type: "loaded", targets: [1, 2, 3].slice(0, n).map(target) });

describe("FR-AR-02 Lotl's hunt state machine", () => {
  test("test_FR_AR_02_no_targets_means_empty", () => {
    expect(huntReducer(initialHunt, { type: "loaded", targets: [] }).phase).toBe("empty");
  });

  test("test_FR_AR_02_seeing_the_target_submits_found", () => {
    const s = huntReducer(loaded(), { type: "detected", itemIds: [7, 1] });
    expect(s.phase).toBe("submitting");
    expect(s.outcome).toBe("found");
  });

  test("test_FR_AR_02_other_objects_do_not_count", () => {
    const s = loaded();
    expect(huntReducer(s, { type: "detected", itemIds: [2, 9] })).toBe(s);
  });

  test("test_FR_AR_02_found_after_a_hint_is_found_after_hint", () => {
    let s = huntReducer(loaded(), { type: "hint" });
    expect(s.hinted).toBe(true);
    s = huntReducer(s, { type: "detected", itemIds: [1] });
    expect(s.outcome).toBe("found_after_hint");
  });

  test("test_FR_AR_02_give_up_and_skip", () => {
    expect(huntReducer(loaded(), { type: "giveUp" }).outcome).toBe("gave_up");
    expect(huntReducer(loaded(), { type: "skip" }).outcome).toBe("skip");
  });

  test("test_FR_AR_02_detections_are_ignored_while_submitting", () => {
    const submitting = huntReducer(loaded(), { type: "giveUp" });
    expect(huntReducer(submitting, { type: "detected", itemIds: [1] })).toBe(submitting);
    expect(huntReducer(submitting, { type: "skip" })).toBe(submitting);
  });

  test("test_FR_AR_02_not_seen_409_goes_back_to_hunting_the_same_target", () => {
    let s = huntReducer(loaded(), { type: "detected", itemIds: [1] });
    s = huntReducer(s, { type: "failed", message: "not seen" });
    expect(s.phase).toBe("prompting");
    expect(s.error).toBe("not seen");
    expect(currentTarget(s)?.item.id).toBe(1);
  });

  test("test_FR_AR_02_results_advance_and_count_finds_until_done", () => {
    let s = huntReducer(loaded(2), { type: "detected", itemIds: [1] });
    s = huntReducer(s, { type: "submitted" });
    expect(s.phase).toBe("result");
    expect(s.found).toBe(1);
    s = huntReducer(s, { type: "next" });
    expect(currentTarget(s)?.item.id).toBe(2);
    expect(s.hinted).toBe(false);
    s = huntReducer(huntReducer(s, { type: "giveUp" }), { type: "submitted" });
    expect(s.found).toBe(1);
    s = huntReducer(s, { type: "next" });
    expect(s.phase).toBe("done");
  });

  test("test_FR_AR_02_restart_resets", () => {
    const s = huntReducer(loaded(), { type: "hint" });
    expect(huntReducer(s, { type: "restart" })).toEqual(initialHunt);
  });
});
