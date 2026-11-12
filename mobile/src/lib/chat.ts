import { apiFetch } from "./api";

/** Calls that wait on the local dialogue model; a cold start can take ~15 s (ADR-003). */
const MODEL_TIMEOUT_MS = 60_000;

export type Finding = {
  rule: string;
  category: string;
  severity: "error" | "hint";
  span: string;
  fix: string;
  explain: string;
  source: "rule" | "llm";
  start: number;
  end: number;
};

export type Token = {
  surface: string;
  base: string;
  reading: string; // reading of the dictionary form (used for flashcards)
  surface_reading?: string; // reading of the word as written (used for furigana)
  pos: string;
  addable: boolean;
  space: boolean;
};

export type LearnerMessage = {
  role: "user";
  text: string;
  feedback: Finding[];
  via?: "text" | "voice";
  deleted?: boolean; // a voice transcript erased on request (FR-PRIV-01)
  created_at: string;
};

export type PartnerMessage = {
  role: "assistant";
  text: string;
  model: string;
  latency_ms: number;
  filter: string;
  tokens?: Token[];
  created_at: string;
  /** FR-CHAT-05: weak words the partner was asked to reuse, and those it used. */
  targets?: string[];
  targets_used?: string[];
  // Roleplay only
  state?: string;
  hint?: string;
  completed?: boolean;
  vocabulary_added?: string[];
};

export type Message = LearnerMessage | PartnerMessage;

export type Scenario = {
  id: number;
  slug: string;
  title: string;
  level: string;
  description: string;
  version: number;
};

export type Conversation = {
  id: number;
  mode: "chat" | "roleplay" | "voice";
  scenario: Scenario | null;
  state: string;
  completed_at: string | null;
  transcript: Message[];
  created_at: string;
  updated_at: string;
};

export type TurnResult = {
  conversation: Conversation;
  first_new_index: number;
  messages: Message[];
};

/**
 * FR-CHAT-01: open a free conversation. By default the learner's latest chat is
 * reopened; `{ fresh: true }` always starts a new one.
 */
export const startChat = ({ fresh = false }: { fresh?: boolean } = {}) =>
  apiFetch<Conversation>("/api/conversations/", {
    method: "POST",
    body: JSON.stringify({ mode: "chat", resume: !fresh }),
  });

export const getConversation = (id: number) =>
  apiFetch<Conversation>(`/api/conversations/${id}/`);

/** FR-CHAT-01/02, FR-RP-01: send a message; returns feedback and the partner's reply. */
export const sendMessage = (conversationId: number, text: string) =>
  apiFetch<TurnResult>(`/api/conversations/${conversationId}/messages/`, {
    method: "POST",
    body: JSON.stringify({ text }),
    timeoutMs: MODEL_TIMEOUT_MS,
  });

/** FR-CHAT-04: report a partner message as wrong or unhelpful. */
export const reportMessage = (conversationId: number, messageIndex: number, note: string) =>
  apiFetch<{ id: number }>(`/api/conversations/${conversationId}/reports/`, {
    method: "POST",
    body: JSON.stringify({ message_index: messageIndex, note }),
  });

/** FR-CHAT-03: add a word to the learner's flashcards. */
export const addWord = (expression: string, reading: string) =>
  apiFetch<{ created: boolean; from_bank: boolean; card: { meaning: string } }>(
    "/api/cards/from-word/",
    { method: "POST", body: JSON.stringify({ expression, reading }) },
  );

/** FR-RP-01: the authored roleplay scenarios. */
export const listScenarios = () => apiFetch<Scenario[]>("/api/scenarios/");

export const startScenario = (scenarioId: number) =>
  apiFetch<Conversation>(`/api/scenarios/${scenarioId}/start/`, { method: "POST" });
