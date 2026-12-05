/** Helpers for showing partner lines and the reply box per language; pure functions, no React. */

import type { LanguageCode } from "@/lib/profile";

/**
 * Whether a space follows token i when the tokens are drawn one after another.
 * The server marks the space that followed each word in the original line
 * (Korean and English separate words with spaces; Japanese and Chinese do not),
 * so the renderer must add it back or the words run together.
 */
export const spaceAfter = (tokens: { space?: boolean }[], i: number) =>
  Boolean(tokens[i]?.space) && i < tokens.length - 1;

const REPLY_PLACEHOLDERS: Record<LanguageCode, string> = {
  ja: "日本語で書いてください",
  ko: "한국어로 써 주세요",
  zh: "请用中文写",
  en: "Write in English",
};

/** The reply box's prompt, in the language being practised. */
export const replyPlaceholder = (language: LanguageCode | undefined) =>
  REPLY_PLACEHOLDERS[language ?? "ja"] ?? REPLY_PLACEHOLDERS.ja;

const CHAT_PLACEHOLDERS: Record<LanguageCode, string> = {
  ja: "日本語で話しましょう (e.g. 週末に映画を見ました。)",
  ko: "한국어로 이야기해요 (e.g. 주말에 영화를 봤어요.)",
  zh: "我们用中文聊天吧 (e.g. 周末我看了电影。)",
  en: "Let's talk in English (e.g. I watched a film at the weekend.)",
};

/** The free-chat reply box's prompt, with an example sentence. */
export const chatPlaceholder = (language: LanguageCode | undefined) =>
  CHAT_PLACEHOLDERS[language ?? "ja"] ?? CHAT_PLACEHOLDERS.ja;

const PRAISE: Record<LanguageCode, string> = {
  ja: "よくできました！",
  ko: "잘했어요!",
  zh: "做得好！",
  en: "Well done!",
};

/** A short "well done" in the language being practised (end of a role-play). */
export const praise = (language: string | undefined) => PRAISE[(language ?? "ja") as LanguageCode] ?? PRAISE.ja;

const ROMAN_PUNCT: Record<string, string> = { "。": ".", "、": ",", "！": "!", "？": "?", "!": "!", "?": "?", ".": ".", ",": "," };

/**
 * The reply in Latin letters (FR-UI-01): word by word, punctuation attached to the word before
 * it, e.g. "kyou wa nani o shimashita ka?". Empty when the tokens carry no romanization.
 */
export function romanizedLine(tokens: { surface: string; romanized?: string }[] | undefined): string {
  if (!tokens?.some((t) => t.romanized)) return "";
  let line = "";
  for (const token of tokens) {
    const roman = token.romanized ?? token.surface;
    const trimmed = roman.trim();
    if (!trimmed) continue;
    const punct = ROMAN_PUNCT[trimmed] ?? (/^[.,!?]+$/.test(trimmed) ? trimmed : null);
    if (punct) line += punct;
    else line += (line ? " " : "") + trimmed;
  }
  return line.charAt(0).toUpperCase() + line.slice(1);
}
