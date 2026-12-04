import type { LearnerMessage, OutOfLevel, PartnerMessage } from "./chat";

/**
 * What the app says about one conversation turn (FR-CHAT-02/07/09, FR-FSRS-06). Pure, so the
 * wording is unit-tested: the learner should see what the system did and why, in one line,
 * with the details one tap away (progressive disclosure, low cognitive load).
 */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function grammarErrors(message: LearnerMessage) {
  return message.feedback.filter((f) => f.severity === "error");
}

export function styleHints(message: LearnerMessage) {
  return message.feedback.filter((f) => f.severity === "hint");
}

export function stretchWords(message: LearnerMessage) {
  return (message.words ?? []).filter((w) => w.stretch);
}

/** The collapsed line under a learner message, e.g. "1 grammar fix · 1 card added · 1 stretch word". */
export function turnSummary(message: LearnerMessage): string {
  const parts: string[] = [];
  const errors = grammarErrors(message).length;
  const hints = styleHints(message).length;
  if (errors) parts.push(plural(errors, "grammar fix", "grammar fixes"));
  if (hints) parts.push(plural(hints, "style tip"));
  if (message.natural) parts.push("a more natural way");
  if (message.mistake_cards) parts.push(`${plural(message.mistake_cards, "card")} added`);
  const stretch = stretchWords(message).length;
  if (stretch) parts.push(plural(stretch, "stretch word"));
  if (!errors && !hints) parts.unshift(message.checked_by === "rules" ? "No rule-based issues" : "No grammar issues");
  return parts.join(" · ");
}

/** Whether only the rules ran (the AI check was busy), so "no issues" is not overclaimed. */
export function rulesOnly(message: LearnerMessage): boolean {
  return message.checked_by === "rules";
}

/** Whether there is anything to expand beyond the summary line. */
export function hasDetails(message: LearnerMessage): boolean {
  return Boolean(
    message.feedback.length || message.natural || message.mistake_cards || message.words?.length || rulesOnly(message),
  );
}

/** The learner's sentence with every rule or AI fix applied (fixes applied from the end). */
export function correctedText(message: LearnerMessage): string {
  let text = message.text;
  const errors = grammarErrors(message)
    .slice()
    .sort((a, b) => b.start - a.start);
  for (const f of errors) {
    if (text.slice(f.start, f.end) === f.span) text = text.slice(0, f.start) + f.fix + text.slice(f.end);
  }
  return text;
}

/**
 * What "Say it again" asks the learner to say (FR-VOICE-08): the more natural wording if
 * there is one, else the corrected sentence, else their own sentence.
 */
export function repeatTarget(message: LearnerMessage): { text: string; why: string } {
  if (message.natural) return { text: message.natural, why: "the more natural way" };
  const fixed = correctedText(message);
  if (fixed !== message.text) return { text: fixed, why: "the corrected sentence" };
  return { text: message.text, why: "your sentence" };
}

export type LevelTag = { label: string; title: string; explain: string; words: OutOfLevel[] };

function examples(items: OutOfLevel[]): string {
  const words = items.slice(0, 3).map((i) => {
    const level = i.label ?? i.level;
    return level ? `${i.surface} (${level})` : i.surface; // words on no list have no level
  });
  return words.length ? ` (${words.join(", ")})` : "";
}

/**
 * The small tag on a partner reply when the level check changed something (FR-CHAT-07).
 * Nothing for an in-level first reply: the check is meant to be invisible when all is well.
 */
export function levelTag(message: PartnerMessage, levelLabel?: string): LevelTag | null {
  const level = levelLabel ?? message.level ?? "your level";
  const items = message.out_of_level ?? [];
  switch (message.level_check) {
    case "fallback":
      return {
        label: `Simplified for ${level}`,
        title: "Why this reply is simpler",
        explain:
          `Lotl's first reply used words above ${level}${examples(items)}. It tried again at your level` +
          ", and when that still was not simple enough, it used a line written for your level instead.",
        words: items,
      };
    case "retried":
      return {
        label: `Adjusted to ${level}`,
        title: "Why this reply was adjusted",
        explain:
          `Lotl's first reply used words above ${level}${examples(items)}, so it was asked to say it again ` +
          "with words you have learned. This is the result.",
        words: items,
      };
    case "glossed":
    case "reported":
      return items.some((i) => i.kind === "word")
        ? {
            label: `${plural(items.filter((i) => i.kind === "word").length, "word")} above ${level}`,
            title: "Words above your level",
            explain:
              "The dotted words are above your level. Tap one to see its meaning and add it to your cards.",
            words: items,
          }
        : null;
    default:
      return null;
  }
}

/** The confirm text when tapping a word in a reply; mentions the level and meaning if known. */
export function addWordPrompt(word: { base: string; reading?: string; level?: string; gloss?: string }): string {
  const head = word.reading && word.reading !== word.base ? `${word.base} (${word.reading})` : word.base;
  const detail = [word.level ? `${word.level} word` : "", word.gloss ? `means "${word.gloss}"` : ""]
    .filter(Boolean)
    .join(" · ");
  return detail ? `${head}\n${detail}` : head;
}
