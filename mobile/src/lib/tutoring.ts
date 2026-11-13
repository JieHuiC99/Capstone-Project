/** Tutors without payments (FR-TUTOR-01..03, ADR-015). */
import { apiFetch } from "./api";

export type Scopes = { progress: boolean; weak_points: boolean; exam_results: boolean };

export type TutorLink = {
  id: number;
  code: string | null;
  scopes: Scopes;
  tutor: string | null;
  learner: string | null;
  language: string | null;
  level: string | null;
  status: "waiting" | "active" | "revoked";
  created_at: string;
  accepted_at: string | null;
};

export type Word = { expression: string; reading?: string; meaning?: string };
export type Assignment = { id: number; title: string; tutor: string; words: Word[]; accepted: boolean; created_at: string };

export type Tutor = {
  id: number;
  name: string;
  languages: string[];
  levels: string[];
  rate_myr: string;
  bio: string;
  availability: string;
  is_demo: boolean;
};

export type Booking = {
  id: number;
  tutor: Tutor;
  learner: string;
  slot: string;
  minutes: number;
  fee_myr: string;
  message: string;
  share_report: boolean;
  status: "requested" | "accepted" | "declined";
  created_at: string;
};

// learner side
export const myLinks = () => apiFetch<{ links: TutorLink[] }>("/api/tutor-links/").then((r) => r.links);
export const createLink = (scopes: Partial<Scopes> = {}) =>
  apiFetch<TutorLink>("/api/tutor-links/", { method: "POST", body: JSON.stringify(scopes) });
export const updateScopes = (id: number, scopes: Partial<Scopes>) =>
  apiFetch<TutorLink>(`/api/tutor-links/${id}/`, { method: "PATCH", body: JSON.stringify(scopes) });
export const revokeLink = (id: number) => apiFetch<TutorLink>(`/api/tutor-links/${id}/`, { method: "DELETE" });
export const myAssignments = () =>
  apiFetch<{ assignments: Assignment[] }>("/api/assignments/").then((r) => r.assignments);
export const acceptAssignment = (id: number) =>
  apiFetch<{ added: number; already: boolean }>(`/api/assignments/${id}/accept/`, { method: "POST" });

// directory and bookings (no payments)
export const findTutors = (language?: string) =>
  apiFetch<{ tutors: Tutor[] }>(`/api/tutors/${language ? `?language=${language}` : ""}`).then((r) => r.tutors);
export const requestBooking = (b: { tutor: number; slot: string; minutes: number; message: string; share_report: boolean }) =>
  apiFetch<Booking>("/api/bookings/", { method: "POST", body: JSON.stringify(b) });
export const myBookings = () => apiFetch<{ requested: Booking[]; incoming: Booking[] }>("/api/bookings/");
export const respondBooking = (id: number, accept: boolean) =>
  apiFetch<Booking>(`/api/bookings/${id}/respond/`, { method: "POST", body: JSON.stringify({ accept }) });

// tutor side
export const joinWithCode = (code: string) =>
  apiFetch<TutorLink>("/api/tutor/join/", { method: "POST", body: JSON.stringify({ code }) });
export const myLearners = () => apiFetch<{ learners: TutorLink[] }>("/api/tutor/learners/").then((r) => r.learners);
export type LearnerSummary = {
  link: TutorLink;
  progress?: {
    streak: number;
    retention: { rate: number | null; n: number };
    cards: { total: number; due_now: number };
    learner_model: { expected_recall: number | null; at_risk: { expression: string; recall: number }[] };
  };
  weak_points?: { grammar: { rule: string; count: number }[]; words: { surface: string; misses: number }[] };
  exam_results?: {
    mock_tests: { date: string; level: string; score: number; max: number }[];
    past_papers: { label: string; exam: string; total: number; total_max: number; passed?: boolean }[];
  };
};
export const learnerSummary = (id: number) => apiFetch<LearnerSummary>(`/api/tutor/learners/${id}/`);
export const assignWords = (id: number, title: string, words: Word[]) =>
  apiFetch<{ id: number }>(`/api/tutor/learners/${id}/assign/`, { method: "POST", body: JSON.stringify({ title, words }) });
export const ownTutorProfile = () => apiFetch<Tutor | null>("/api/tutor/profile/");
export type TutorProfileChanges = {
  display_name?: string;
  languages?: string[];
  levels?: string[];
  rate_myr?: string;
  bio?: string;
  availability?: string;
  listed?: boolean;
};
export const saveTutorProfile = (p: TutorProfileChanges) =>
  apiFetch<Tutor>("/api/tutor/profile/", { method: "PUT", body: JSON.stringify(p) });

/** "犬 - dog" lines (one word per line, optional " - meaning") into a word list. */
export function parseWordList(text: string): Word[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [expression, ...rest] = line.split(/\s+[-–:]\s+/);
      return { expression: expression.trim(), meaning: rest.join(" - ").trim() };
    })
    .filter((w) => w.expression);
}
