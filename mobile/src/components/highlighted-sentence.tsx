import { StyleSheet, Text, View } from "react-native";

import type { WordFeedback } from "@/lib/voice";
import { palette } from "@/theme";

/** Each word in red if it differed, with its reading and the mismatched kana marked (FR-VOICE-04/05). */
export function HighlightedSentence({
  words,
  furigana,
  size = 26,
}: {
  words: WordFeedback[];
  furigana: boolean;
  size?: number;
}) {
  return (
    <View style={styles.words}>
      {words.map((word, i) => (
        <View key={i} style={styles.word}>
          <Text style={[styles.reading, !word.ok && styles.wrong, !furigana && word.ok && styles.hidden]}>
            {[...word.reading].map((kana, k) => (
              <Text key={k} style={word.wrong.includes(k) ? styles.wrongKana : undefined}>
                {kana}
              </Text>
            ))}
          </Text>
          <Text style={[styles.sentence, { fontSize: size }, !word.ok && styles.wrong]}>{word.surface}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  words: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end" },
  word: { alignItems: "center", marginRight: 2 },
  reading: { fontSize: 11, color: palette.muted },
  sentence: { fontSize: 26, color: palette.ink, fontWeight: "700" },
  wrong: { color: palette.danger },
  wrongKana: { textDecorationLine: "underline", fontWeight: "700" },
  hidden: { opacity: 0 },
});
