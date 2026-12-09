import AsyncStorage from "@react-native-async-storage/async-storage";

import type { AttemptSummary, MockResult, Question } from "./cert";

/**
 * Helpers for the timed mock exam (Phase 6, FR-CERT-01): the countdown, the question navigator,
 * the section grouping, and a small saved copy of the run so a reload does not lose the timer or
 * the answers. All pure except the three `*Run` functions.
 */

/** The clock turns urgent under this many seconds. */
export const WARN_SECONDS = 60;

export type Answers = Record<string, number | string>;

export const isAnswered = (value: number | string | undefined): boolean =>
  value !== undefined && !(typeof value === "string" && value.trim() === "");

/** Whole seconds left until `deadline` (never negative), rounded up so "0:01" lasts a full second. */
export const remainingSeconds = (deadline: number, now: number): number =>
  Math.max(0, Math.ceil((deadline - now) / 1000));

export const deadlineFor = (beganAt: number, minutes: number): number => beganAt + minutes * 60_000;

export type SectionGroup = { id: string; name: string; indexes: number[] };

/** The questions grouped by section, in order of appearance (indexes into `questions`). */
export function sectionGroups(questions: Question[], names: Record<string, string> = {}): SectionGroup[] {
  const groups: SectionGroup[] = [];
  questions.forEach((q, index) => {
    let group = groups.find((g) => g.id === q.section);
    if (!group) {
      group = { id: q.section, name: names[q.section] ?? q.section[0].toUpperCase() + q.section.slice(1), indexes: [] };
      groups.push(group);
    }
    group.indexes.push(index);
  });
  return groups;
}

/** Where a question sits in its section: "Grammar, question 3 of 10". */
export function sectionPosition(groups: SectionGroup[], index: number) {
  const group = groups.find((g) => g.indexes.includes(index));
  return group ? { group, position: group.indexes.indexOf(index) + 1, total: group.indexes.length } : null;
}

export type NavState = "current" | "answered" | "open";

export function navState(questions: Question[], answers: Answers, index: number, current: number): NavState {
  if (index === current) return "current";
  return isAnswered(answers[questions[index].id]) ? "answered" : "open";
}

export const unansweredCount = (questions: Question[], answers: Answers): number =>
  questions.filter((q) => !isAnswered(answers[q.id])).length;

/** The next unanswered question after `from`, wrapping round; null when everything is answered. */
export function nextUnanswered(questions: Question[], answers: Answers, from: number): number | null {
  for (let step = 1; step <= questions.length; step++) {
    const index = (from + step) % questions.length;
    if (!isAnswered(answers[questions[index].id])) return index;
  }
  return null;
}

export type Verdict = { title: string; line: string; tone: "pass" | "fail" | "plain" };

/** The headline of a result: pass, not yet, or just the score when the exam has no pass mark. */
export function verdict(result: MockResult): Verdict {
  if (result.passed === true) {
    return { title: "You passed", line: `${result.percent}% right: the pass mark is ${result.pass_percent}%.`, tone: "pass" };
  }
  if (result.passed === false) {
    return {
      title: "Not there yet",
      line: `${result.percent}% right: the pass mark is ${result.pass_percent}%. A few more reviews and try again.`,
      tone: "fail",
    };
  }
  return { title: "Your result", line: `${result.percent}% right. This exam has no published pass mark.`, tone: "plain" };
}

/** Points for the score-history line chart: submitted attempts only, oldest first. */
export function scoreHistory(attempts: AttemptSummary[]): { date: string; percent: number }[] {
  return attempts
    .filter((a) => a.submitted_at && a.percent !== null && a.percent !== undefined)
    .sort((a, b) => new Date(a.submitted_at!).getTime() - new Date(b.submitted_at!).getTime())
    .map((a) => ({ date: a.submitted_at!, percent: a.percent as number }));
}

/** The exam in progress, kept on the device (answers only; the questions come from the server). */
export type Run = { beganAt: number; answers: Answers };
const runKey = (id: number) => `mock.run.v1.${id}`;

export async function loadRun(id: number): Promise<Run | null> {
  try {
    const raw = await AsyncStorage.getItem(runKey(id));
    const run = raw ? (JSON.parse(raw) as Run) : null;
    return run && typeof run.beganAt === "number" ? { beganAt: run.beganAt, answers: run.answers ?? {} } : null;
  } catch {
    return null;
  }
}

export const saveRun = (id: number, run: Run) => AsyncStorage.setItem(runKey(id), JSON.stringify(run)).catch(() => undefined);

export const clearRun = (id: number) => AsyncStorage.removeItem(runKey(id)).catch(() => undefined);
