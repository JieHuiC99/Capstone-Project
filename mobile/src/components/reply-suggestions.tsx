import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { suggestReplies, type Conversation, type Suggestion } from "@/lib/chat";
import { romanizedLine } from "@/lib/partner-text";
import { speakLearning } from "@/lib/speech";
import { fonts, palette } from "@/theme";

const KEY = "lotl.talk.guided";

/** The browser's storage (the app is web-only); null where there is none, as in tests. */
const store = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/** Guided mode (14 Dec), remembered on the device; off unless the learner turns it on. */
export function useGuided(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (store()?.getItem(KEY) === "on") setOn(true);
  }, []);
  return [
    on,
    (next) => {
      setOn(next);
      store()?.setItem(KEY, next ? "on" : "off");
    },
  ];
}

/** Pure helper (tested): the reading line of a suggestion (romaji, romaja or pinyin). */
export function suggestionReading(s: Suggestion): string {
  const roman = romanizedLine(s.tokens);
  if (roman) return roman;
  const pinyin = (s.tokens ?? []).map((t) => t.reading ?? "").filter(Boolean).join(" ");
  return pinyin !== s.text ? pinyin : "";
}

/**
 * "You could say:" under Lotl's latest message: two easy replies with their meaning and
 * reading. Tapping one plays it, and in Type mode also puts it in the text box.
 */
export function ReplySuggestions({
  conversation,
  showReading,
  onPick,
}: {
  conversation: Conversation;
  showReading: boolean;
  onPick?: (text: string) => void;
}) {
  const last = conversation.transcript.at(-1);
  const waiting = last?.role === "assistant";
  const key = `${conversation.id}:${conversation.transcript.length}`;
  const [state, setState] = useState<{ key: string; replies: Suggestion[] | null; failed: boolean }>({
    key: "",
    replies: null,
    failed: false,
  });

  useEffect(() => {
    if (!waiting) return;
    let active = true;
    setState({ key, replies: null, failed: false });
    suggestReplies(conversation.id)
      .then((r) => active && setState({ key, replies: r.replies, failed: false }))
      .catch(() => active && setState({ key, replies: [], failed: true }));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, waiting]);

  if (!waiting) return null;
  const replies = state.key === key ? state.replies : null;
  return (
    <View style={styles.card} accessibilityLabel="You could say" testID="reply-suggestions">
      <Text style={styles.title}>You could say:</Text>
      {replies === null ? (
        <Text style={styles.muted}>Lotl is thinking of easy answers…</Text>
      ) : replies.length === 0 ? (
        <Text style={styles.muted}>{state.failed ? "No ideas right now: try your own answer." : "Try your own answer this time."}</Text>
      ) : (
        replies.map((s) => {
          const reading = showReading ? suggestionReading(s) : "";
          return (
            <Pressable
              key={s.text}
              onPress={() => {
                void speakLearning(s.text);
                onPick?.(s.text);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${s.text}, ${s.meaning}. Tap to hear it${onPick ? " and use it" : ""}.`}
              style={({ pressed }) => [styles.option, pressed && { opacity: 0.8 }]}
            >
              <Text style={styles.text}>{s.text}</Text>
              {reading ? <Text style={styles.reading}>{reading}</Text> : null}
              {s.meaning ? <Text style={styles.meaning}>{s.meaning}</Text> : null}
            </Pressable>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: "stretch", maxWidth: 560, width: "100%", gap: 6, padding: 10, borderRadius: 14, backgroundColor: "#F2FBF9", borderWidth: 1, borderColor: "#BFE7E0" },
  title: { fontFamily: fonts.bold, fontSize: 12, color: palette.turquoiseDeep, textTransform: "uppercase", letterSpacing: 0.5 },
  muted: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted },
  option: { padding: 9, borderRadius: 10, backgroundColor: "#FFFFFF", gap: 2 },
  text: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  reading: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted },
  meaning: { fontFamily: fonts.medium, fontSize: 13, color: palette.turquoiseDeep },
});
