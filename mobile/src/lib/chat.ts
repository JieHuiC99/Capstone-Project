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
  /** 13 Dec: what an AI fix means, in the learner's own language (English; Malay for English). */
  meaning?: string;
  source: "rule" | "llm";
  start: number;
  end: number;
};

export type Token = {
  surface: string;
  base: string;
  reading: string; // reading of the dictionary form (used for flashcards)
  surface_reading?: string; // reading of the word as written (used for furigana)
  /** Romaji (Japanese) or romaja (Korean) of the word as written, for the romanization line. */
  romanized?: string;
  pos: string;
  addable: boolean;
  space: boolean;
  /** FR-CHAT-07: set on a word above the learner's level, with its meaning when known. */
  level?: string;
  gloss?: string;
};

/** FR-CHAT-09: a listed word the learner used; `stretch` when it is above their level. */
export type LearnerWord = { surface: string; level: string; label: string; stretch?: boolean; gloss?: string };

/** FR-CHAT-07: a word or grammar point of a reply that was above the learner's level. */
export type OutOfLevel = {
  surface: string;
  kind: "word" | "grammar";
  level: string;
  gloss?: string;
  label?: string;
};

/** How the level check treated a reply (FR-CHAT-07). */
export type LevelCheck = "ok" | "retried" | "fallback" | "glossed" | "reported" | "off";

export type LearnerMessage = {
  role: "user";
  text: string;
  feedback: Finding[];
  via?: "text" | "voice";
  deleted?: boolean; // a voice transcript erased on request (FR-PRIV-01)
  created_at: string;
  /** FR-CHAT-02: "rules" when the AI check could not run (rate limit, model down). */
  checked_by?: "rules" | "rules+ai";
  /** FR-CHAT-09: a more natural wording at the learner's level, from the same AI check. */
  natural?: string;
  /** 13 Dec: the meaning of `natural`, in the learner's own language. */
  natural_meaning?: string;
  /** FR-CHAT-09: listed words the learner used, stretch words first. */
  words?: LearnerWord[];
  /** FR-FSRS-06: "Fix the sentence" cards made from this message. */
  mistake_cards?: number;
  turn_id?: string;
  /** 15 Dec: what the learner typed in their own language, when `text` is Lotl's version of it. */
  original?: string;
};

export type PartnerMessage = {
  role: "assistant";
  text: string;
  model: string;
  latency_ms: number;
  filter: string;
  tokens?: Token[];
  created_at: string;
  /** FR-VOICE-07: the English (Malay for the English course) of an authored opening question. */
  translation?: string;
  /** 13 Dec: the topic of an authored opening question (see TALK_TOPICS). */
  topic?: string;
  /** FR-CHAT-05: weak words the partner was asked to reuse, and those it used. */
  targets?: string[];
  targets_used?: string[];
  /** FR-CHAT-07: the level check of this reply. */
  level?: string | null;
  level_check?: LevelCheck;
  out_of_level?: OutOfLevel[];
  level_retries?: number;
  // Roleplay only
  state?: string;
  hint?: string;
  completed?: boolean;
  vocabulary_added?: string[];
  /** Guided café (FR-RP-01): the English (Malay for English) of the line, and the step's goal. */
  line_meaning?: string;
  goal?: string;
  /** 1-based step along the scenario's main path, out of `steps`. */
  step?: number;
  steps?: number;
  /** Phrases the learner could say now, with their meaning. */
  examples?: RoleplayExample[];
  /** Opening line only: every state's guide, looked up by `state` for later lines. */
  guides?: Record<string, RoleplayGuide>;
};

export type RoleplayExample = { text: string; meaning: string };

export type RoleplayGuide = {
  line_meaning: string;
  goal: string;
  step: number;
  steps: number;
  examples: RoleplayExample[];
  line: string;
  redirect: string;
  redirect_meaning: string;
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
  language?: string;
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

/** Guided mode (14 Dec): an easy reply the learner could say next. */
export type Suggestion = { text: string; meaning: string; tokens?: Token[] };

export const suggestReplies = (conversationId: number) =>
  apiFetch<{ replies: Suggestion[] }>(`/api/conversations/${conversationId}/suggest/`, { method: "POST", body: "{}" });

/** The topics Lotl can open a spoken practice with (keys match the server's TOPICS). */
export const TALK_TOPICS = [
  { key: "today", label: "Your day" },
  { key: "food", label: "Food" },
  { key: "weekend", label: "Weekends" },
  { key: "family", label: "Family" },
  { key: "hobby", label: "Hobbies" },
  { key: "shopping", label: "Shopping" },
  { key: "weather", label: "Weather" },
  { key: "travel", label: "Travel" },
  { key: "school_work", label: "School & work" },
  { key: "drinks", label: "Drinks" },
] as const;

/**
 * FR-VOICE-07: a new spoken practice conversation; Lotl's question is already in it. Without a
 * topic the server picks one the learner has not had recently (13 Dec).
 */
export const startVoicePractice = (topic?: string) =>
  apiFetch<Conversation>("/api/conversations/", {
    method: "POST",
    body: JSON.stringify(topic ? { mode: "voice", topic } : { mode: "voice" }),
  });

/** FR-CHAT-11: the translation of Lotl's message `index` (translated once, then stored). */
export const translateMessage = (id: number, index: number) =>
  apiFetch<{ index: number; translation: string }>(`/api/conversations/${id}/translate/`, {
    method: "POST",
    body: JSON.stringify({ index }),
  });

export const getConversation = (id: number) =>
  apiFetch<Conversation>(`/api/conversations/${id}/`);

/** FR-CHAT-01/02, FR-RP-01: send a message; returns feedback and the partner's reply. */
export const sendMessage = (conversationId: number, text: string, turnId?: string) =>
  apiFetch<TurnResult>(`/api/conversations/${conversationId}/messages/`, {
    method: "POST",
    body: JSON.stringify(turnId ? { text, turn_id: turnId } : { text }),
    timeoutMs: MODEL_TIMEOUT_MS,
  });

/** A fresh id for one send, so a retry after a timeout is not saved twice (FR-CHAT-01). */
export function newTurnId(): string {
  const random = globalThis.crypto?.randomUUID?.();
  return random ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Whether the conversation already holds the learner message sent with `turnId`. */
export function hasTurn(conversation: Conversation, turnId: string): boolean {
  return conversation.transcript.some((m) => m.role === "user" && m.turn_id === turnId);
}

/** FR-CHAT-10: a summary of one conversation, with a suggested next step. */
export type SessionReport = {
  id: number;
  mode: Conversation["mode"];
  language: string;
  turns: number;
  spoken: number;
  grammar_errors: number;
  grammar: { category: string; count: number; example: { span: string; fix: string; explain: string } }[];
  rules_only_turns: number;
  phrasings: { text: string; natural: string }[];
  stretch_words: LearnerWord[];
  words_met: { surface: string; level: string; gloss?: string }[];
  mistake_cards: number;
  simplified_replies: number;
  pronunciation: { attempts: number; average: number | null; best: number | null };
  next_step: { kind: "review_mistakes" | "weak_points" | "chat"; text: string };
};

export const getSessionReport = (conversationId: number) =>
  apiFetch<SessionReport>(`/api/conversations/${conversationId}/report/`);

/** FR-CHAT-04: report a partner message as wrong or unhelpful. */
export const reportMessage = (conversationId: number, messageIndex: number, note: string) =>
  apiFetch<{ id: number }>(`/api/conversations/${conversationId}/reports/`, {
    method: "POST",
    body: JSON.stringify({ message_index: messageIndex, note }),
  });

/**
 * FR-CHAT-03: add a word to the learner's flashcards. A word the course's bank does not know
 * keeps the `meaning` given here (the 3D worlds pass theirs; chat words have none).
 */
export const addWord = (expression: string, reading: string, meaning?: string) =>
  apiFetch<{ created: boolean; from_bank: boolean; card: { meaning: string } }>(
    "/api/cards/from-word/",
    { method: "POST", body: JSON.stringify(meaning ? { expression, reading, meaning } : { expression, reading }) },
  );

/** FR-RP-01: the authored roleplay scenarios. */
export const listScenarios = () => apiFetch<Scenario[]>("/api/scenarios/");

export const startScenario = (scenarioId: number) =>
  apiFetch<Conversation>(`/api/scenarios/${scenarioId}/start/`, { method: "POST" });
