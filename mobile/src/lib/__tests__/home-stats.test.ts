// Phase 1.5 (FR-UI-02, FR-DASH-02): Home figures that mean something for a brand-new learner.
jest.mock("../api", () => ({ apiFetch: jest.fn() }));

import { homeFigures, readinessHelp, type Stats } from "../stats";

function stats(overrides: Partial<Stats> = {}): Stats {
  const empty = { n: 0, recalled: 0, rate: null, ci95: null, predicted_recall: null };
  return {
    generated_at: "",
    days: 7,
    time_zone: "UTC",
    streak: 0,
    today: { reviews: 0, conversation_turns: 0, practice_attempts: 0, goal: { reviews: 10, speaking_or_chat: 1 }, goal_met: false },
    badges: [],
    reviews_per_day: [],
    retention: empty,
    retention_recent: empty,
    desired_retention: 0.9,
    cards: { total: 0, due_now: 0, learning: 0, review: 0, relearning: 0 },
    coverage: { level: "N5", items: 680, in_review: 0, rate: 0 },
    voice_practice: { n: 0, mean_score: null },
    mock_tests: [],
    readiness: {
      value: 0,
      components: { coverage: 0, retention: null, mock: null },
      weights: { coverage: 0.4, retention: 0.3, mock: 0.3 },
      formula: "",
    },
    ...overrides,
  };
}

describe("Home figures", () => {
  test("test_FR_UI_02_new_learner_sees_real_zeros_not_recall", () => {
    expect(homeFigures(stats(), 10)).toEqual({ streak: "0", words: "0/680", due: "10", ready: "0%" });
  });

  test("test_FR_UI_02_words_learned_is_in_review_over_level_items", () => {
    const f = homeFigures(stats({ streak: 4, coverage: { level: "N5", items: 680, in_review: 42, rate: 0.06 } }), 3);
    expect(f.words).toBe("42/680");
    expect(f.streak).toBe("4");
  });

  test("test_FR_UI_02_due_today_falls_back_to_the_stats_count", () => {
    const s = stats({ cards: { total: 20, due_now: 7, learning: 2, review: 18, relearning: 0 } });
    expect(homeFigures(s, null).due).toBe("7");
  });

  test("test_FR_UI_02_placeholders_only_while_loading", () => {
    expect(homeFigures(null, null)).toEqual({ streak: "–", words: "–", due: "–", ready: "–" });
  });

  test("test_FR_DASH_02_readiness_tooltip_names_the_exam_and_weights", () => {
    const text = readinessHelp("ko", "TOPIK I · level 1", stats());
    expect(text).toContain("TOPIK");
    expect(text).toContain("words learned (40%)");
    expect(text).toContain("10 reviews");
    expect(text).toContain("not a pass prediction");
  });
});
