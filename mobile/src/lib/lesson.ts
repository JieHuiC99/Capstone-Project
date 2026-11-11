import type { Kana } from "./kana";

/**
 * The steps of a guided kana lesson (FR-CONT-03): meet each kana, match kana to sounds,
 * pick the kana you hear, then a short mixed check that includes earlier lessons.
 */
export type LessonStep = "meet" | "match" | "listen" | "check" | "done";

/** Lessons of special marks (small っ, long ー) have no single sound to match or quiz. */
export const isMarksLesson = (kana: Kana[]) => kana.every((k) => k.group === "extra");

export function nextStep(step: LessonStep, kana: Kana[]): LessonStep {
  if (isMarksLesson(kana)) return step === "meet" ? "done" : "done";
  const order: LessonStep[] = ["meet", "match", "listen", "check", "done"];
  return order[Math.min(order.indexOf(step) + 1, order.length - 1)];
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Split the lesson into match rounds of at most `size` pairs (combination lessons have 9-12). */
export function matchRounds(kana: Kana[], size = 5): Kana[][] {
  const rounds: Kana[][] = [];
  for (let i = 0; i < kana.length; i += size) rounds.push(kana.slice(i, i + size));
  return rounds;
}

/** A tap pairs a kana with a sound; true when they belong together. */
export const isPair = (kana: Kana, romaji: string) => kana.romaji === romaji;

export type ListenQuestion = { kana: Kana; options: Kana[] };

/**
 * "Hear it, pick it": up to `count` of the lesson's kana, each with three other kana of the
 * same script as options (lesson kana first, then the wider pool), never two with one sound.
 */
export function listenQuestions(
  lesson: Kana[],
  pool: Kana[],
  count = 5,
  random: () => number = Math.random,
): ListenQuestion[] {
  const candidates = [...lesson, ...pool.filter((k) => !lesson.includes(k))].filter(
    (k) => k.group !== "extra",
  );
  return shuffle(lesson, random)
    .slice(0, count)
    .map((kana) => {
      const others: Kana[] = [];
      for (const k of [...shuffle(lesson, random), ...shuffle(candidates, random)]) {
        if (k.id !== kana.id && k.romaji !== kana.romaji && !others.some((o) => o.romaji === k.romaji)) {
          others.push(k);
        }
        if (others.length === 3) break;
      }
      return { kana, options: shuffle([kana, ...others], random) };
    });
}
