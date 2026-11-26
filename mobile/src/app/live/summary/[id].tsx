import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, Chip, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { acceptWords, getSummary, type Summary } from "@/lib/live";
import { type } from "@/theme";

/** FR-LIVE-03: your private summary; cards are made only for the words you accept. */
export default function LiveSummaryScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [added, setAdded] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getSummary(id)
      .then(setSummary)
      .catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (!summary) return error ? <Screen><ErrorMessage message={error} /></Screen> : <CenteredLoading label="Writing your summary…" />;

  const toggle = (word: string) => {
    const next = new Set(chosen);
    if (next.has(word)) next.delete(word);
    else next.add(word);
    setChosen(next);
  };

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const r = await acceptWords(id, [...chosen]);
      setAdded(r.created);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Live room summary</Eyebrow>
        <Text style={type.h1}>Nice talking!</Text>
        <Body>
          {summary.minutes} min · you sent {summary.messages} message{summary.messages === 1 ? "" : "s"}
          {summary.voice_messages ? ` (${summary.voice_messages} spoken)` : ""} · your partner sent {summary.partner_messages}.
          Only you see this summary.
        </Body>
      </FadeUp>
      <ErrorMessage message={error} />

      {summary.words_used.length ? (
        <Card style={{ gap: 8 }}>
          <Text style={type.h2}>Words you used</Text>
          <View style={styles.chips}>
            {summary.words_used.map((w) => (
              <Chip key={w.expression} tone="turquoise" label={w.expression} />
            ))}
          </View>
        </Card>
      ) : null}

      {summary.findings.length ? (
        <Card style={{ gap: 6 }}>
          <Text style={type.h2}>Grammar to look at</Text>
          {summary.findings.map((f, i) => (
            <Text key={i} style={type.body}>
              {f.span} → {f.fix}: {f.explain}
            </Text>
          ))}
        </Card>
      ) : null}

      <Card style={{ gap: 8 }}>
        <Text style={type.h2}>Add words to your cards</Text>
        {summary.suggested.length === 0 ? <Body>No new words from this room.</Body> : null}
        <View style={styles.chips}>
          {summary.suggested.map((w) => (
            <Chip
              key={w.expression}
              label={`${w.expression}${w.meaning ? ` · ${w.meaning}` : ""}`}
              selected={chosen.has(w.expression)}
              onPress={() => toggle(w.expression)}
            />
          ))}
        </View>
        {added !== null ? (
          <Body>{added ? `Added ${added} card${added === 1 ? "" : "s"}.` : "Those words were already in your cards."}</Body>
        ) : summary.suggested.length ? (
          <Button
            title={chosen.size ? `Add ${chosen.size} word${chosen.size === 1 ? "" : "s"}` : "Choose words to add"}
            onPress={() => void accept()}
            disabled={!chosen.size}
            loading={busy}
          />
        ) : null}
      </Card>
      <Button title="Back to Learn" variant="secondary" onPress={() => router.replace("/learn")} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
