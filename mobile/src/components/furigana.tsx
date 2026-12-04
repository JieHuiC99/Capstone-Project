import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/components/ui";
import type { Token } from "@/lib/chat";
import { readingFor } from "@/lib/furigana";
import { spaceAfter } from "@/lib/partner-text";

/**
 * Japanese text with readings above words that contain kanji (FR-UI-01).
 * Readings come from the server's tokeniser. The token's reading is for its
 * dictionary form, so for conjugated words (飲み from 飲む) only the kanji
 * stem's reading is shown when it can be matched safely; otherwise none.
 */
export function FuriganaText({
  tokens,
  onWord,
  fontSize = 17,
}: {
  tokens: Token[];
  onWord?: (token: Token) => void;
  fontSize?: number;
}) {
  return (
    <View style={styles.row}>
      {tokens.map((token, i) => {
        const reading = readingFor(token);
        const word = (
          <Text
            style={[{ fontSize, color: colors.text }, token.addable && onWord ? styles.tappable : null]}
            onPress={token.addable && onWord ? () => onWord(token) : undefined}
          >
            {token.surface}
          </Text>
        );
        return (
          <View
            key={i}
            style={[
              styles.token,
              // Keep the space that followed the word (Korean, English); Japanese has none.
              spaceAfter(tokens, i) ? { marginRight: fontSize * 0.3 } : null,
            ]}
          >
            <Text style={[styles.ruby, { fontSize: fontSize * 0.55 }]}>{reading ?? " "}</Text>
            {word}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end" },
  token: { alignItems: "center" },
  ruby: { color: colors.muted },
  tappable: { textDecorationLine: "underline", textDecorationColor: colors.border },
});
