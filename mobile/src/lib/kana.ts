import { apiFetch } from "./api";

/** FR-CONT-02: one kana with the learner's own card state (null = not started). */
export type Kana = {
  id: number;
  char: string;
  romaji: string;
  script: "hiragana" | "katakana";
  row: string;
  group: "basic" | "dakuten" | "yoon" | "extra";
  example: { word: string; meaning: string } | null;
  /** An original one-line memory hint (basic kana and the extra marks). */
  hint: string | null;
  state: 1 | 2 | 3 | null;
};

export const getKana = () => apiFetch<{ kana: Kana[] }>("/api/kana/").then((r) => r.kana);

/** FR-CONT-03: one guided lesson (a row of kana) and the learner's status for it. */
export type KanaLesson = {
  id: string;
  script: "hiragana" | "katakana";
  title: string;
  kana: string[];
  order: number;
  status: "locked" | "available" | "completed";
  learnt: number;
  total: number;
};

export const getLessons = () =>
  apiFetch<{ lessons: KanaLesson[] }>("/api/kana/lessons/").then((r) => r.lessons);

export const completeLesson = (id: string) =>
  apiFetch<{ lesson: KanaLesson; added: string[] }>(`/api/kana/lessons/${id}/complete/`, {
    method: "POST",
  });

export type QuizQuestion = {
  prompt: string;
  /** "kana" shows a kana and asks for romaji; "romaji" the other way round. */
  direction: "kana" | "romaji";
  options: string[];
  answer: string;
  kana: Kana;
};

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Build a multiple-choice quiz from the chosen kana: alternating directions, four options with
 * no duplicates (two kana can share a romaji, e.g. じ/ぢ "ji"), and the answer always included.
 */
export function buildQuiz(pool: Kana[], count = 10, random: () => number = Math.random): QuizQuestion[] {
  if (pool.length === 0) return [];
  const picks = shuffle(pool, random).slice(0, Math.min(count, pool.length));
  return picks.map((kana, i) => {
    const direction: QuizQuestion["direction"] = i % 2 === 0 ? "kana" : "romaji";
    const value = (k: Kana) => (direction === "kana" ? k.romaji : k.char);
    const answer = value(kana);
    const distractors: string[] = [];
    for (const other of shuffle(pool, random)) {
      const v = value(other);
      if (v !== answer && !distractors.includes(v)) distractors.push(v);
      if (distractors.length === 3) break;
    }
    return {
      prompt: direction === "kana" ? kana.char : kana.romaji,
      direction,
      options: shuffle([answer, ...distractors], random),
      answer,
      kana,
    };
  });
}

/** Row label for the chart, e.g. "ka" -> "K row"; yoon rows are labelled by their base kana. */
export function rowLabel(kana: Kana): string {
  if (kana.group === "yoon") return `${kana.row} + ゃゅょ`;
  return kana.row === "a" ? "Vowels" : kana.row === "n" ? "N" : `${kana.row.toUpperCase()} row`;
}
