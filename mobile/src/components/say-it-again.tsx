import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { HighlightedSentence } from "@/components/highlighted-sentence";
import { RecordButton } from "@/components/record-button";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { errorMessage } from "@/lib/api";
import type { LearnerMessage } from "@/lib/chat";
import { tap } from "@/lib/haptics";
import { speakLearning } from "@/lib/speech";
import { repeatTarget } from "@/lib/turn-feedback";
import { repeatTurn, type RepeatResult } from "@/lib/voice";
import { fonts, palette } from "@/theme";

/**
 * "Say it again" (FR-VOICE-08): after a turn, the learner hears and then says the better
 * sentence aloud, and gets the same word-by-word pronunciation feedback as speaking practice.
 * This joins conversation, correction and pronunciation in one loop.
 */
export function SayItAgain({ conversationId, message }: { conversationId: number; message: LearnerMessage }) {
  const target = repeatTarget(message);
  const [result, setResult] = useState<RepeatResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useVoiceRecorder(async (take) => {
    setError(null);
    try {
      const scored = await repeatTurn(conversationId, target.text, take.uri);
      setResult(scored);
      tap(scored.score >= 80 ? "success" : "light");
    } catch (e) {
      setError(errorMessage(e));
    }
  });

  async function toggle() {
    setError(null);
    try {
      await recorder.toggle();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <View style={styles.box} accessibilityLabel="Say it again">
      <View style={styles.head}>
        <Ionicons name="mic-circle-outline" size={15} color={palette.roseDeep} />
        <Text style={styles.title}>Say it again</Text>
      </View>
      <Text style={styles.small}>Listen, then say {target.why} aloud:</Text>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          {result ? (
            <HighlightedSentence words={result.words} furigana size={18} />
          ) : (
            <Text style={styles.target}>{target.text}</Text>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Listen to the sentence"
          onPress={() => void speakLearning(target.text)}
          hitSlop={8}
          style={styles.listen}
        >
          <Ionicons name="volume-high" size={18} color={palette.roseDeep} />
        </Pressable>
        <RecordButton
          compact
          recording={recorder.isRecording}
          busy={recorder.isBusy}
          seconds={recorder.seconds}
          level={recorder.level}
          onPress={() => void toggle()}
        />
      </View>
      {result ? (
        <Text style={styles.score} accessibilityLiveRegion="polite">
          {result.score >= 90 ? "Great!" : result.score >= 70 ? "Nearly there." : "Try once more."} {result.score}/100
          {result.words.some((w) => !w.ok) ? " · the red sounds were heard differently" : ""}
        </Text>
      ) : null}
      {result ? <Text style={styles.small}>We heard: {result.transcript}</Text> : null}
      {error || recorder.error ? <Text style={styles.error}>{error ?? recorder.error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6, padding: 10, borderRadius: 14, backgroundColor: palette.roseSoft },
  head: { flexDirection: "row", alignItems: "center", gap: 5 },
  title: {
    fontSize: 11,
    fontFamily: fonts.black,
    letterSpacing: 0.8,
    color: palette.roseDeep,
    textTransform: "uppercase",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  target: { fontSize: 18, lineHeight: 26, color: palette.ink, fontFamily: fonts.semibold },
  listen: { padding: 4 },
  score: { fontSize: 14, color: palette.ink, fontFamily: fonts.bold },
  small: { fontSize: 12, color: palette.muted, fontFamily: fonts.medium },
  error: { fontSize: 13, color: palette.danger, fontFamily: fonts.semibold },
});
