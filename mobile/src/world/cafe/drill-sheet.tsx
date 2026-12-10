import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { RecordButton } from "@/components/record-button";
import { Button, colors, ErrorMessage, Field } from "@/components/ui";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { errorMessage } from "@/lib/api";
import { useFeatures } from "@/lib/features";
import { LOCALES, speakIn } from "@/lib/speech";
import { listSentences, practise, type PracticeSentence } from "@/lib/voice";
import { fonts } from "@/theme";

import type { CafeLanguage } from "../cafe-state";
import { normalisePhrase, phraseMatches, type Drill } from "./drills";

const PASS_SCORE = 70;

type Result = { ok: boolean; said: string; spoken: boolean; score?: number };

type Props = {
  /** Who is talking, as shown in the sheet's title ("Ken", "a passer-by"). */
  name: string;
  drill: Drill;
  language: CafeLanguage;
  onClose: () => void;
  /** Landscape: a panel down the right side instead of a sheet from the bottom. */
  landscape?: boolean;
};

/**
 * A customer's speaking drill: hear the NPC's line, then say (or type) the set phrase.
 * Speech is scored by the server's practice-sentence scorer when it has speech input and the
 * phrase is one of its sentences; otherwise the typed answer is compared.
 */
export function DrillSheet({ name, drill, language, onClose, landscape = false }: Props) {
  const features = useFeatures();
  const [sentence, setSentence] = useState<PracticeSentence | null>(null);
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locale = LOCALES[language] ?? "ja-JP";

  // Is the phrase one the server can score? (Only its own practice sentences can be.)
  useEffect(() => {
    if (!features.speech_input) return;
    let live = true;
    listSentences()
      .then((all) => {
        const wanted = normalisePhrase(drill.target);
        if (live) setSentence(all.find((s) => normalisePhrase(s.text) === wanted) ?? null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [features.speech_input, drill.target]);

  // The NPC speaks first.
  useEffect(() => {
    void speakIn(locale, drill.line);
  }, [locale, drill.line]);

  const recorder = useVoiceRecorder(async (take) => {
    if (!sentence) return;
    setBusy(true);
    setError(null);
    try {
      const scored = await practise(sentence.id, take.uri);
      setResult({ ok: scored.score >= PASS_SCORE, said: scored.transcript, spoken: true, score: scored.score });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  });

  const check = () => setResult({ ok: phraseMatches(typed, drill.target), said: typed, spoken: false });
  const canSpeak = features.speech_input && sentence !== null;

  return (
    <View style={landscape ? panelStyle : sheetStyle} accessibilityViewIsModal testID="drill-sheet">
      <View style={styles.head}>
        <Text style={styles.name}>{name}</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={12}>
          <Ionicons name="close" size={24} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.bubble}>
          <Text style={styles.line}>{drill.line}</Text>
          <Text style={styles.meaning}>{drill.lineMeaning}</Text>
          <Pressable onPress={() => void speakIn(locale, drill.line)} accessibilityRole="button" style={styles.listen}>
            <Ionicons name="volume-high" size={16} color={colors.primary} />
            <Text style={styles.listenText}>Listen</Text>
          </Pressable>
        </View>

        <Text style={styles.label}>Your turn: say</Text>
        <Text style={styles.target}>{drill.target}</Text>
        <Text style={styles.meaning}>{drill.meaning}</Text>
        <Pressable onPress={() => void speakIn(locale, drill.target)} accessibilityRole="button" style={styles.listen}>
          <Ionicons name="volume-high" size={16} color={colors.primary} />
          <Text style={styles.listenText}>Hear it</Text>
        </Pressable>

        {canSpeak ? (
          <View style={styles.record}>
            <RecordButton
              recording={recorder.isRecording}
              busy={recorder.isBusy || busy}
              seconds={recorder.seconds}
              level={recorder.level}
              onPress={() => void recorder.toggle()}
            />
          </View>
        ) : null}

        <Field
          label={canSpeak ? "Or type it" : "Type it"}
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={check}
          returnKeyType="done"
          autoCapitalize="none"
        />
        <Button title="Check" onPress={check} disabled={!typed.trim()} />

        <ErrorMessage message={error ?? recorder.error} />
        {result ? (
          <View style={[styles.result, result.ok ? styles.ok : styles.retry]} accessibilityLiveRegion="polite">
            <Text style={styles.resultTitle}>{result.ok ? "Nice! That's it." : "Not quite, try again."}</Text>
            {result.said ? (
              <Text style={styles.meaning}>
                {result.spoken ? "Heard" : "You wrote"}: {result.said}
              </Text>
            ) : null}
            {result.score !== undefined ? <Text style={styles.meaning}>Score {result.score}</Text> : null}
            {result.ok ? <Button title="Done" variant="secondary" onPress={onClose} /> : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const sheets = StyleSheet.create({
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "72%",
    backgroundColor: colors.background,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: "hidden",
  },
  side: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: "55%",
    backgroundColor: colors.background,
    borderTopLeftRadius: 22,
    borderBottomLeftRadius: 22,
    overflow: "hidden",
  },
});

/** A sheet from the bottom (portrait, web). */
export const sheetStyle = sheets.bottom;
/** A panel down the right side (landscape), leaving the café in view on the left. */
export const panelStyle = sheets.side;

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 6,
  },
  name: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  body: { paddingHorizontal: 18, paddingBottom: 24, gap: 8 },
  bubble: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 12, gap: 4 },
  line: { fontSize: 18, color: colors.text },
  meaning: { fontSize: 13, color: colors.muted },
  label: { marginTop: 8, fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  target: { fontSize: 22, fontFamily: fonts.bold, color: colors.text },
  listen: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingVertical: 4 },
  listenText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  record: { alignItems: "center", paddingVertical: 6 },
  result: { borderRadius: 14, padding: 12, gap: 6 },
  ok: { backgroundColor: "#E3F7EF" },
  retry: { backgroundColor: "#FFF1E6" },
  resultTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
});
