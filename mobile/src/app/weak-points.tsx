import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { AnimatedBar, FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, EmptyState, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";
import { fonts, palette, type } from "@/theme";

type WeakPoints = {
  language: string;
  grammar: {
    rule: string;
    category: string;
    count: number;
    cards: number;
    in_review: number;
    example?: { text: string; span: string; fix: string; explain: string };
  }[];
  words: { surface: string; misses: number }[];
};

/** FR-FSRS-06: the learner's recurring errors, and how their review is going. */
export default function WeakPointsScreen() {
  const [data, setData] = useState<WeakPoints | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again

  useFocusEffect(
    useCallback(() => {
      apiFetch<WeakPoints>("/api/weak-points/")
        .then(setData)
        .catch((e) => setError(errorMessage(e)));
    }, [retry]),
  );

  if (!data) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); setRetry((n) => n + 1); }} />
      </Screen>
    ) : (
      <CenteredLoading label="Looking at your mistakes…" />
    );
  }

  const empty = !data.grammar.length && !data.words.length;
  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Weak points</Eyebrow>
        <Text style={type.h1}>What to work on</Text>
        <Body>
          Built from your own messages, speaking and listening. Each mistake also becomes a
          flashcard, so it comes back in Review until you get it right.
        </Body>
      </FadeUp>

      {data.grammar.length ? (
        <FadeUp index={1}>
          <Button
            title="Practise my mistake cards"
            icon="play"
            onPress={() => router.push("/review?custom=tag&tag=mistake" as Href)}
          />
        </FadeUp>
      ) : null}

      {empty ? (
        <EmptyState
          title="No patterns yet"
          body="Chat, speak and listen a little. Mistakes you make will show up here."
        />
      ) : null}

      {data.grammar.map((g, i) => (
        <FadeUp key={g.rule} index={i + 1}>
          <Card>
            <View style={styles.head}>
              <Text style={[type.h3, { flexShrink: 1 }]}>{label(g.category || g.rule)}</Text>
              <Text style={styles.count}>{g.count}×</Text>
            </View>
            {g.example ? (
              <View style={{ gap: 4 }}>
                <Text style={styles.example}>
                  <Text style={styles.wrong}>{g.example.span}</Text>
                  <Text style={styles.arrow}>  →  </Text>
                  <Text style={styles.right}>{g.example.fix}</Text>
                </Text>
                <Text style={[type.body, { fontSize: 14 }]}>{g.example.explain}</Text>
              </View>
            ) : null}
            {g.cards ? (
              <View style={{ gap: 4 }}>
                <AnimatedBar value={g.in_review / g.cards} height={6} color={palette.turquoise} track={palette.turquoiseSoft} />
                <Text style={type.micro}>
                  {g.in_review} of {g.cards} flashcard{g.cards === 1 ? "" : "s"} now well remembered
                </Text>
              </View>
            ) : null}
          </Card>
        </FadeUp>
      ))}

      {data.words.length ? (
        <FadeUp index={data.grammar.length + 1}>
          <Card>
            <View style={styles.head}>
              <Ionicons name="ear-outline" size={18} color={palette.roseDeep} />
              <Text style={type.h3}>Words you often miss</Text>
            </View>
            <View style={styles.words}>
              {data.words.map((w) => (
                <View key={w.surface} style={styles.word}>
                  <Text style={styles.wordText}>{w.surface}</Text>
                  <Text style={type.micro}>{w.misses}×</Text>
                </View>
              ))}
            </View>
          </Card>
        </FadeUp>
      ) : null}
    </Screen>
  );
}

const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "space-between" },
  count: { fontFamily: fonts.black, fontSize: 18, color: palette.roseDeep },
  example: { fontSize: 18 },
  wrong: { color: palette.danger, textDecorationLine: "line-through" },
  arrow: { color: palette.muted },
  right: { color: palette.success, fontWeight: "700" },
  words: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  word: {
    backgroundColor: palette.roseSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
  },
  wordText: { fontSize: 18, fontWeight: "700", color: palette.ink },
});
