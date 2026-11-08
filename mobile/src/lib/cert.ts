import { apiFetch } from "./api";

/** Scoring free text may load the similarity model on first use. */
const SUBMIT_TIMEOUT_MS = 120_000;

export type Question =
  | { id: string; type: "vocab_reading" | "vocab_meaning" | "grammar"; prompt: string; options: string[] }
  | { id: string; type: "free_text"; prompt: string };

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

export type CertAttempt = {
  id: number;
  level: string;
  score: string | null;
  max_score: string | null;
  started_at: string;
  submitted_at: string | null;
  questions: Question[];
  breakdown?: ResultItem[];
};

export type AttemptSummary = Omit<CertAttempt, "questions" | "breakdown">;

/** FR-CERT-01: start a new mock test at the learner's level. */
export const startTest = () =>
  apiFetch<CertAttempt>("/api/cert/attempts/", { method: "POST", body: JSON.stringify({}) });

export const getTest = (id: number) => apiFetch<CertAttempt>(`/api/cert/attempts/${id}/`);

export const testHistory = () => apiFetch<AttemptSummary[]>("/api/cert/attempts/");

/** FR-CERT-01/02: submit once; the server scores objective and free-text answers. */
export const submitTest = (id: number, answers: Record<string, number | string>) =>
  apiFetch<CertAttempt>(`/api/cert/attempts/${id}/submit/`, {
    method: "POST",
    body: JSON.stringify({ answers }),
    timeoutMs: SUBMIT_TIMEOUT_MS,
  });
