import type { Conversation, Message, PartnerMessage, RoleplayExample } from "@/lib/chat";

/** What the guided roleplay panel shows for the partner's latest line (FR-RP-01). */
export type GuideView = {
  goal: string;
  step: number;
  steps: number;
  /** The English (Malay for the English course) of the partner's latest line, if known. */
  meaning: string;
  examples: RoleplayExample[];
};

/**
 * Pure helper (tested): the authored meaning of one of the partner's lines, or "" if it has none.
 * The line's text decides between the question and its "sorry, once more" version: a turn that
 * asks again carries the state's `line_meaning`, which is the meaning of the question.
 */
export function lineMeaning(transcript: Message[], message: PartnerMessage): string {
  const guides = transcript.find((m): m is PartnerMessage => m.role === "assistant" && Boolean((m as PartnerMessage).guides))?.guides;
  const guide = message.state ? guides?.[message.state] : undefined;
  if (!guide) return message.line_meaning ?? "";
  if (message.text === guide.line) return guide.line_meaning;
  if (message.text === guide.redirect) return guide.redirect_meaning;
  return "";
}

/**
 * Pure helper (tested): the conversation with the authored meanings as the translations under the
 * partner's lines (FR-CHAT-11 in roleplay). They are instant and need no model; a line without
 * one is left for `useSubtitles` to translate.
 */
export function withLineMeanings(conversation: Conversation): Conversation {
  return {
    ...conversation,
    transcript: conversation.transcript.map((m) => {
      if (m.role !== "assistant" || m.translation) return m;
      const translation = lineMeaning(conversation.transcript, m);
      return translation ? { ...m, translation } : m;
    }),
  };
}

/**
 * Pure helper (tested): the guide for the partner's latest line. A line that carries its own
 * guide (the opening) wins; otherwise its state is looked up in the opening line's `guides`.
 * Null when the scenario has no guide (older conversations, other scenarios).
 */
export function currentGuide(transcript: Message[]): GuideView | null {
  const partners = transcript.filter((m): m is PartnerMessage => m.role === "assistant");
  const last = partners.at(-1);
  if (!last) return null;
  if (last.goal) {
    return {
      goal: last.goal,
      step: last.step ?? 1,
      steps: last.steps ?? 1,
      meaning: lineMeaning(transcript, last),
      examples: last.examples ?? [],
    };
  }
  const guides = partners.find((m) => m.guides)?.guides;
  const guide = last.state ? guides?.[last.state] : undefined;
  if (!guide?.goal) return null;
  return {
    goal: guide.goal,
    step: guide.step,
    steps: guide.steps,
    meaning: lineMeaning(transcript, last),
    examples: guide.examples,
  };
}
