import { useEffect, useRef } from "react";

import { translateMessage, type Conversation } from "./chat";
import type { LanguageCode, Profile, ProfileChanges } from "./profile";

/**
 * FR-CHAT-11 (9 Dec feedback): subtitles in Talk with Lotl. Two switches the learner controls:
 * - Translation: the meaning under each of Lotl's lines (English; Malay for the English course);
 * - Reading: the line in Latin letters: romaji (ja), romanization (ko), pinyin over the
 *   characters (zh). English has none.
 */
export type ReadingToggle = { label: string; on: boolean; changes: (on: boolean) => ProfileChanges };

/** Pure helper (tested): the reading switch for the learner's course, or null for English. */
export function readingToggle(profile: Pick<Profile, "target_language" | "romanization" | "show_furigana">): ReadingToggle | null {
  const code = profile.target_language as LanguageCode;
  const label = { ja: "Romaji", ko: "Romanization", zh: "Pinyin" }[code as "ja" | "ko" | "zh"];
  if (!label) return null;
  const romanization = profile.romanization ?? {};
  const on = code === "zh" ? (romanization.zh ?? profile.show_furigana) : Boolean(romanization[code as "ja" | "ko"]);
  return { label, on, changes: (value) => ({ romanization: { ...romanization, [code]: value } }) };
}

/** Pure helper (tested): Lotl's messages that still need a translation. */
export function untranslated(conversation: Conversation): number[] {
  return conversation.transcript.flatMap((m, i) =>
    m.role === "assistant" && !("translation" in m && m.translation) ? [i] : [],
  );
}

/**
 * While subtitles are on, translate each of Lotl's lines once (the server stores them) and add
 * them to the conversation on screen. Failures are quiet: the line simply has no subtitle.
 */
export function useSubtitles(
  conversation: Conversation | null,
  onChange: (conversation: Conversation) => void,
  enabled: boolean,
) {
  const known = useRef(new Map<string, string>()); // `${id}:${index}` -> translation
  const asked = useRef(new Set<string>());
  const latest = useRef(conversation);
  latest.current = conversation;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!enabled || !conversation) return;
    const id = conversation.id;
    const missing = untranslated(conversation);
    // Translations already fetched but dropped by a newer copy of the conversation.
    const cached = missing.filter((i) => known.current.has(`${id}:${i}`));
    if (cached.length) {
      onChangeRef.current(withTranslations(conversation, Object.fromEntries(cached.map((i) => [i, known.current.get(`${id}:${i}`)!]))));
      return;
    }
    for (const index of missing) {
      const key = `${id}:${index}`;
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      translateMessage(id, index)
        .then(({ translation }) => {
          known.current.set(key, translation);
          const now = latest.current;
          if (now && now.id === id) onChangeRef.current(withTranslations(now, { [index]: translation }));
        })
        .catch(() => {
          asked.current.delete(key); // try again next time the conversation changes
        });
    }
  }, [conversation, enabled]);
}

/** Pure helper (tested): a copy of the conversation with translations added to Lotl's lines. */
export function withTranslations(conversation: Conversation, byIndex: Record<number, string>): Conversation {
  return {
    ...conversation,
    transcript: conversation.transcript.map((m, i) =>
      byIndex[i] !== undefined && m.role === "assistant" ? { ...m, translation: byIndex[i] } : m,
    ),
  };
}
