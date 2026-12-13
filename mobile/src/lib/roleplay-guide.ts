import type { Message, PartnerMessage, RoleplayExample } from "@/lib/chat";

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
      meaning: last.line_meaning ?? "",
      examples: last.examples ?? [],
    };
  }
  const guides = partners.find((m) => m.guides)?.guides;
  const guide = last.state ? guides?.[last.state] : undefined;
  if (!guide?.goal) return null;
  const meaning =
    last.text === guide.line ? guide.line_meaning : last.text === guide.redirect ? guide.redirect_meaning : "";
  return { goal: guide.goal, step: guide.step, steps: guide.steps, meaning, examples: guide.examples };
}
