import { buildQuiz, rowLabel, type Kana } from "../kana";

jest.mock("../api", () => ({ apiFetch: jest.fn() }));

const k = (char: string, romaji: string, row = "a", group: Kana["group"] = "basic"): Kana => ({
  id: char.charCodeAt(0),
  char,
  romaji,
  script: "hiragana",
  row,
  group,
  example: null,
  hint: null,
  state: null,
});

const POOL = [k("あ", "a"), k("い", "i"), k("う", "u"), k("え", "e"), k("お", "o"), k("じ", "ji", "za", "dakuten"), k("ぢ", "ji", "da", "dakuten")];

function seeded(seed = 1) {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

describe("FR-CONT-02 kana quiz", () => {
  test("test_FR_CONT_02_every_question_has_its_answer_and_no_duplicate_options", () => {
    for (let seed = 1; seed < 40; seed++) {
      for (const q of buildQuiz(POOL, 7, seeded(seed))) {
        expect(q.options).toContain(q.answer);
        expect(new Set(q.options).size).toBe(q.options.length);
        expect(q.options.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  test("test_FR_CONT_02_directions_alternate_between_kana_and_romaji", () => {
    const quiz = buildQuiz(POOL, 4, seeded(3));
    expect(quiz.map((q) => q.direction)).toEqual(["kana", "romaji", "kana", "romaji"]);
    expect(quiz[0].prompt).toBe(quiz[0].kana.char);
    expect(quiz[0].answer).toBe(quiz[0].kana.romaji);
    expect(quiz[1].answer).toBe(quiz[1].kana.char);
  });

  test("test_FR_CONT_02_quiz_never_longer_than_the_pool", () => {
    expect(buildQuiz(POOL.slice(0, 3), 10)).toHaveLength(3);
    expect(buildQuiz([], 10)).toEqual([]);
  });

  test("test_FR_CONT_02_row_labels", () => {
    expect(rowLabel(k("あ", "a"))).toBe("Vowels");
    expect(rowLabel(k("か", "ka", "ka"))).toBe("KA row");
    expect(rowLabel(k("きゃ", "kya", "き", "yoon"))).toBe("き + ゃゅょ");
  });
});
