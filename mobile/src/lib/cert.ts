import { apiFetch } from "./api";

/** Scoring free text may load the similarity model on first use. */
const SUBMIT_TIMEOUT_MS = 120_000;

/** The exam sections of a mock test (Phase 6), in the order they are sat. */
export type SectionId = "vocabulary" | "grammar" | "reading" | "writing";

export type Question =
  | {
      id: string;
      type: "vocab_reading" | "vocab_word" | "vocab_meaning" | "grammar" | "reading";
      section: SectionId;
      prompt: string;
      options: string[];
      /** Reading questions: the passage to read first (one of the course's stories). */
      passage?: string;
    }
  | { id: string; type: "free_text"; section: SectionId; prompt: string };

export type ResultItem = {
  id: string;
  type: Question["type"];
  points: number;
  given: number | string | null;
  answer?: number;
  explain?: string;
  similarity?: number;
  reference?: string;
};

/** The cover page: the real exam's name, the test's sections, time limit and pass mark. */
export type ExamInfo = {
  id: string | null;
  name: string;
  minutes: number;
  sections: { id: SectionId; name: string; questions: number }[];
  /** Share of questions that passes; null when the exam publishes no pass rule. */
  pass_percent: number | null;
  note: string;
};

export type MockResult = {
  sections: { id: SectionId; name: string; points: number; max: number; percent: number }[];
  points: number;
  max: number;
  percent: number;
  pass_percent: number | null;
  /** null: the exam has no published pass mark, so no verdict is given. */
  passed: boolean | null;
};

export type CertAttempt = {
  id: number;
  level: string;
  score: string | null;
  max_score: string | null;
  percent?: number | null;
  passed?: boolean | null;
  started_at: string;
  submitted_at: string | null;
  questions: Question[];
  exam: ExamInfo;
  breakdown?: ResultItem[];
  result?: MockResult;
};

export type AttemptSummary = Omit<CertAttempt, "questions" | "breakdown" | "exam" | "result"> & {
  percent: number | null;
  passed: boolean | null;
};

/** FR-CERT-01: start a new mock test at the learner's level. */
export const startTest = () =>
  apiFetch<CertAttempt>("/api/cert/attempts/", { method: "POST", body: JSON.stringify({}) });

export const getTest = (id: number) => apiFetch<CertAttempt>(`/api/cert/attempts/${id}/`);

export const testHistory = () => apiFetch<AttemptSummary[]>("/api/cert/attempts/");

/** What a mock test is like at the learner's level, for the cover page. */
export const getExamInfo = () => apiFetch<ExamInfo & { level: string }>("/api/cert/exam/");

/** FR-CERT-01/02: submit once; the server scores objective and free-text answers. */
export const submitTest = (id: number, answers: Record<string, number | string>) =>
  apiFetch<CertAttempt>(`/api/cert/attempts/${id}/submit/`, {
    method: "POST",
    body: JSON.stringify({ answers }),
    timeoutMs: SUBMIT_TIMEOUT_MS,
  });

/** "Review the ones you missed": cards for every question missed (once; safe to repeat). */
export const addMissedCards = (id: number) =>
  apiFetch<{ missed: number; added: number; already: number }>(`/api/cert/attempts/${id}/missed/`, {
    method: "POST",
  });
