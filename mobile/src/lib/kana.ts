import { apiFetch } from "./api";

/** FR-CONT-02: one kana with the learner's own card state (null = not started). */
export type Kana = {
  id: number;
  char: string;
  romaji: string;
  /** hiragana / katakana (Japanese), hangul (Korean), ... */
  script: string;
  row: string;
  group: "basic" | "dakuten" | "yoon" | "extra";
  example: { word: string; meaning: string } | null;
  /** An original one-line memory hint (basic kana and the extra marks). */
  hint: string | null;
  /** What the voice should say when it differs from the letter (Korean ㄱ is said 가). */
  say?: string | null;
  state: 1 | 2 | 3 | null;
};

export const getKana = () => apiFetch<{ kana: Kana[] }>("/api/kana/").then((r) => r.kana);

/** FR-CONT-03: one guided lesson (a row of kana) and the learner's status for it. */
export type KanaLesson = {
  id: string;
  script: string;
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

/** How each alphabet is introduced on the chart screen. */
export const SCRIPTS: Record<string, { label: string; native: string; glyph: string; blurb: string }> = {
  hiragana: { label: "Hiragana", native: "ひらがな", glyph: "あ", blurb: "The basic alphabet for Japanese words. Learn it first." },
  katakana: { label: "Katakana", native: "カタカナ", glyph: "ア", blurb: "Used for foreign words and names, like コーヒー (coffee)." },
  hangul: {
    label: "Hangul",
    native: "한글",
    glyph: "한",
    blurb: "The Korean alphabet: consonants and vowels that join into one block per syllable.",
  },
  pinyin: {
    label: "Pinyin",
    native: "拼音",
    glyph: "ā",
    blurb: "How Chinese characters are spelt in Latin letters: start sounds, vowels and the four tones.",
  },
};

export const scriptInfo = (script: string) =>
  SCRIPTS[script] ?? { label: script, native: script, glyph: script.slice(0, 1), blurb: "" };

/** The sound to speak for a letter: its own `say` (Korean ㄱ is said 가), else the letter. */
export const soundOf = (kana: Kana) => kana.say || kana.char;

/** The word for one letter in this script, for instructions ("Tap a kana", "Tap a letter"). */
export const letterWord = (script: string) =>
  script === "hiragana" || script === "katakana" ? "kana" : script === "pinyin" ? "sound" : "letter";

/** Row label for the chart, e.g. "ka" -> "K row"; yoon rows are labelled by their base kana. */
export function rowLabel(kana: Kana): string {
  if (kana.script !== "hiragana" && kana.script !== "katakana") {
    return kana.row.replace(/-\d+$/, "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  }
  if (kana.group === "yoon") return `${kana.row} + ゃゅょ`;
  return kana.row === "a" ? "Vowels" : kana.row === "n" ? "N" : `${kana.row.toUpperCase()} row`;
}
