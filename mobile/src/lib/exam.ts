/** Exam preparation: official past papers on the learner's own copy (FR-CERT-03) and the
 * exam-date planner (FR-CERT-04). */
import { apiFetch } from "./api";
import { deviceTimeZone } from "./stats";

export type ExamSection = { id: string; name: string; minutes: number; questions: number };

export type ExamLayout = {
  id: string;
  name: string;
  levels: string[];
  url: string;
  url_label: string;
  sections: ExamSection[];
  scoring: {
    groups: { name: string; sections: string[]; max: number; min: number }[];
    total_max: number;
    total_pass?: number;
    grades?: { name: string; min: number }[];
  };
  note: string;
};

export type Answer = 1 | 2 | 3 | 4 | null;

export type PaperResult = {
  sections: Record<string, { correct: number; questions: number }>;
  groups: { name: string; correct: number; questions: number; score: number; max: number; min: number; meets_min: boolean }[];
  total: number;
  total_max: number;
  percent: number;
  wrong: { section: string; question: number; chosen: Answer; answer: number }[];
  pass_mark?: number;
  passed?: boolean;
  grade?: string | null;
  estimate: boolean;
};

export type PaperAttempt = {
  id: number;
  exam: string;
  exam_name: string;
  label: string;
  sections: ExamSection[];
  answers: Record<string, Answer[]>;
  seconds: Record<string, number>;
  answer_key: Record<string, number[]>;
  result: PaperResult | null;
  note: string;
  url: string;
  created_at: string;
  marked_at: string | null;
};

export const getExams = () => apiFetch<{ exams: ExamLayout[] }>("/api/papers/exams/").then((r) => r.exams);
export const listPapers = () => apiFetch<{ attempts: PaperAttempt[] }>("/api/papers/").then((r) => r.attempts);
export const getPaper = (id: number) => apiFetch<PaperAttempt>(`/api/papers/${id}/`);

export const startPaper = (exam: string, label: string, questions?: Record<string, number>) =>
  apiFetch<PaperAttempt>("/api/papers/", { method: "POST", body: JSON.stringify({ exam, label, questions }) });

export const savePaper = (id: number, changes: { answers?: Record<string, Answer[]>; seconds?: Record<string, number> }) =>
  apiFetch<PaperAttempt>(`/api/papers/${id}/`, { method: "PATCH", body: JSON.stringify(changes) });

export const markPaper = (id: number, key: Record<string, string>) =>
  apiFetch<PaperAttempt>(`/api/papers/${id}/mark/`, { method: "POST", body: JSON.stringify({ key }) });

export const noteToCard = (id: number, section: string, question: number, note: string) =>
  apiFetch<{ card_id: number; created: boolean }>(`/api/papers/${id}/notes/`, {
    method: "POST",
    body: JSON.stringify({ section, question, note }),
  });

export type Plan = {
  language: string;
  level: string;
  exam_date: string | null;
  new_per_day: number;
  desired_retention: number;
  words_in_level: number;
  words_started: number;
  words_remaining: number;
  workload: { date: string; reviews: number; new: number }[];
  days_left?: number;
  coverage_on_exam_day?: number | null;
  recall_if_you_keep_reviewing?: number;
  recall_if_you_stop_today?: number | null;
  predicted_known_on_exam_day?: number | null;
  new_per_day_needed?: number;
  message?: string;
};

export const getPlan = () => apiFetch<Plan>(`/api/plan/?tz=${encodeURIComponent(deviceTimeZone())}`);

/** How many weak grammar rules and words the learner has to work on (the Exam centre's third step). */
export const weakPointCount = () =>
  apiFetch<{ grammar: unknown[]; words: unknown[] }>("/api/weak-points/").then((r) => r.grammar.length + r.words.length);

/** "mm:ss" for the section timer (negative = over time, shown with a minus). */
export function clock(seconds: number): string {
  const sign = seconds < 0 ? "-" : "";
  const s = Math.abs(Math.round(seconds));
  return `${sign}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** How many questions of a section are answered. */
export const answeredCount = (answers: Answer[] | undefined) => (answers ?? []).filter((a) => a !== null).length;
