import type { Kana } from "../kana";
import { isPair, listenQuestions, matchRounds, nextStep, type LessonStep } from "../lesson";

const k = (id: number, char: string, romaji: string, group: Kana["group"] = "basic"): Kana => ({
  id,
  char,
  romaji,
  script: "hiragana",
  row: "a",
  group,
  example: null,
  hint: null,
  state: null,
});

const VOWELS = [k(1, "あ", "a"), k(2, "い", "i"), k(3, "う", "u"), k(4, "え", "e"), k(5, "お", "o")];
const POOL = [...VOWELS, k(6, "か", "ka"), k(7, "き", "ki"), k(8, "じ", "ji"), k(9, "ぢ", "ji")];

describe("FR-CONT-03 kana lesson steps", () => {
  test("test_FR_CONT_03_steps_go_meet_match_listen_check_done", () => {
    let step: LessonStep = "meet";
    const seen: LessonStep[] = [step];
    while (step !== "done") {
      step = nextStep(step, VOWELS);
      seen.push(step);
    }
    expect(seen).toEqual(["meet", "match", "listen", "check", "done"]);
  });

  test("test_FR_CONT_03_marks_lesson_skips_the_quizzes", () => {
    expect(nextStep("meet", [k(10, "っ", "(double)", "extra")])).toBe("done");
  });

  test("test_FR_CONT_03_match_rounds_hold_at_most_five_pairs", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => k(100 + i, `x${i}`, `r${i}`));
    expect(matchRounds(twelve).map((r) => r.length)).toEqual([5, 5, 2]);
    expect(isPair(VOWELS[0], "a")).toBe(true);
    expect(isPair(VOWELS[0], "i")).toBe(false);
  });

  test("test_FR_CONT_03_listen_options_contain_the_answer_and_no_same_sound_twice", () => {
    for (let seed = 1; seed < 30; seed++) {
      let x = seed;
      const random = () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
      for (const q of listenQuestions(VOWELS, POOL, 5, random)) {
        expect(q.options.map((o) => o.id)).toContain(q.kana.id);
        expect(new Set(q.options.map((o) => o.romaji)).size).toBe(q.options.length);
        expect(q.options).toHaveLength(4);
      }
    }
  });
});
