import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, Chip, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { acceptWords, getSummary, type ChatWord, type Summary } from "@/lib/live";
import { type } from "@/theme";

/**
 * FR-LIVE-03: your private summary. Every word from the chat is listed; tick any to save it as a
 * flashcard (nothing is saved until you tap Add). Words already in your deck are marked.
 */
export default function LiveSummaryScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again

  useEffect(() => {
    getSummary(id)
      .then(setSummary)
      .catch((e) => setError(errorMessage(e)));
  }, [id, retry]);

  if (!summary) return error ? <Screen><ErrorMessage message={error} onRetry={() => { setError(null); setRetry((n) => n + 1); }} /></Screen> : <CenteredLoading label="Writing your summary…" />;

  const toggle = (word: string) => {
    const next = new Set(chosen);
    if (next.has(word)) next.delete(word);
    else next.add(word);
    setChosen(next);
  };

  async function add() {
    setBusy(true);
    setError(null);
    try {
      await acceptWords(id, [...chosen]);
      setSaved(new Set([...saved, ...chosen]));
      setChosen(new Set());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const label = (w: ChatWord) => `${w.expression}${w.meaning ? ` · ${w.meaning}` : ""}`;
  const mine = summary.words.filter((w) => w.mine);
  const theirs = summary.words.filter((w) => !w.mine);

  const chips = (words: ChatWord[]) => (
    <View style={styles.chips}>
      {words.map((w) =>
        w.in_deck || saved.has(w.expression) ? (
          <Chip key={w.expression} tone="turquoise" icon="checkmark-circle" label={`${label(w)} · in your deck`} />
        ) : (
          <Chip key={w.expression} label={label(w)} selected={chosen.has(w.expression)} onPress={() => toggle(w.expression)} />
        ),
      )}
    </View>
  );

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

      <Card style={{ gap: 10 }}>
        <Text style={type.h2}>Save words from this chat</Text>
        <Body>Tap the words you want to remember, then add them as flashcards.</Body>
        {summary.words.length === 0 ? <Body>No words to save from this room.</Body> : null}
        {mine.length ? (
          <>
            <Text style={type.h3}>Words you used</Text>
            {chips(mine)}
          </>
        ) : null}
        {theirs.length ? (
          <>
            <Text style={type.h3}>Words from your partner</Text>
            {chips(theirs)}
          </>
        ) : null}
        {saved.size ? <Body>Saved {saved.size} word{saved.size === 1 ? "" : "s"} to your deck.</Body> : null}
        {summary.words.length ? (
          <Button
            title={chosen.size ? `Add ${chosen.size} word${chosen.size === 1 ? "" : "s"} to my cards` : "Tap words to choose them"}
            onPress={() => void add()}
            disabled={!chosen.size}
            loading={busy}
          />
        ) : null}
      </Card>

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
      <Button title="Back to Learn" variant="secondary" onPress={() => router.replace("/learn")} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
