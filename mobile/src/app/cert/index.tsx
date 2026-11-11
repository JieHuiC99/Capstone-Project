import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Body, Button, colors, ErrorMessage, Screen, Title } from "@/components/ui";
import { fonts } from "@/theme";
import { errorMessage } from "@/lib/api";
import { startTest, testHistory, type AttemptSummary } from "@/lib/cert";

/** Mock certification tests: start one, or review past results (FR-CERT-01). */
export default function CertHomeScreen() {
  const [history, setHistory] = useState<AttemptSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      testHistory()
        .then(setHistory)
        .catch((e) => setError(errorMessage(e)));
    }, []),
  );

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const attempt = await startTest();
      router.push({ pathname: "/cert/[id]", params: { id: String(attempt.id) } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setStarting(false);
    }
  }

  return (
    <Screen>
      <Title>Mock test</Title>
      <Body>
        20 multiple-choice questions (vocabulary and grammar) and 2 short translations. It takes
        about 10 minutes and is scored immediately.
      </Body>
      <Button title="Start a new test" onPress={start} loading={starting} />
      <ErrorMessage message={error} />

      {history.length ? <Text style={styles.section}>Past tests</Text> : null}
      {history.map((attempt) => (
        <Pressable
          key={attempt.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: "/cert/[id]", params: { id: String(attempt.id) } })}
          style={styles.row}
        >
          <View>
            <Text style={styles.rowTitle}>
              {attempt.level} · {new Date(attempt.submitted_at ?? attempt.started_at).toLocaleDateString()}
            </Text>
          </View>
          <Text style={styles.rowScore}>
            {Number(attempt.score)} / {Number(attempt.max_score)}
          </Text>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, marginTop: 8 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  rowTitle: { fontSize: 15, color: colors.text },
  rowScore: { fontSize: 17, fontFamily: fonts.bold, color: colors.text },
});
