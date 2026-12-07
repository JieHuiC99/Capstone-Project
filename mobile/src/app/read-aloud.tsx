import { useEffect, useRef, useState } from "react";
import { useProfile } from "@/providers/profile-provider";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { CountUp, FadeUp, ProgressRing } from "@/components/motion";
import { HighlightedSentence } from "@/components/highlighted-sentence";
import { RecordButton } from "@/components/record-button";
import { VoiceNotice } from "@/components/voice-notice";
import { Lotl } from "@/components/lotl";
import { Body, Button, CenteredLoading, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { fonts, palette, shadows, type } from "@/theme";
import { useApiAudio } from "@/hooks/use-api-audio";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { errorMessage } from "@/lib/api";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { canSpeak, useFeatures } from "@/lib/features";
import { speakLearning } from "@/lib/speech";
import {
  listSentences,
  practise,
  reportTiming,
  sentenceAudioPath,
  type PracticeResult,
  type PracticeSentence,
} from "@/lib/voice";
import { showReadings } from "@/lib/languages";

/** Read a sentence aloud and get a pronunciation score (FR-VOICE-01, 03, 04). */
export default function ReadAloudScreen() {
  const [sentences, setSentences] = useState<PracticeSentence[] | null>(null);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again
  const [busy, setBusy] = useState(false);
  const sentenceId = useRef<number | null>(null);
  const recorder = useVoiceRecorder(async (take) => {
    // Called after Stop (or the 15 s limit): upload and score (FR-VOICE-01/03).
    if (sentenceId.current === null) return;
    setBusy(true);
    try {
      const scored = await practise(sentenceId.current, take.uri);
      setResult(scored);
      void reportTiming(scored.attempt.id, Date.now() - take.stoppedAt).catch(() => undefined);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  });
  const audio = useApiAudio();
  const features = useFeatures();
  const [speaking, setSpeaking] = useState(false);
  const { profile } = useProfile();
  const showFurigana = showReadings(profile);
  const micAvailable = canSpeak(features, profile?.target_language ?? "ja");

  useEffect(() => {
    listSentences()
      .then(setSentences)
      .catch((e) => setError(errorMessage(e)));
  }, [retry]);

  if (!sentences) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); setRetry((n) => n + 1); }} />
      </Screen>
    ) : (
      <CenteredLoading />
    );
  }
  const sentence = sentences[index];
  if (!sentence) {
    return (
      <Screen>
        <Body>No practice sentences are available yet.</Body>
      </Screen>
    );
  }

  async function toggle() {
    setError(null);
    if (!recorder.isRecording) setResult(null);
    sentenceId.current = sentence.id;
    try {
      await recorder.toggle();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function next(step: number) {
    setResult(null);
    setError(null);
    setIndex((i) => (i + step + sentences!.length) % sentences!.length);
  }

  return (
    <Screen>
      <VoiceNotice />
      <Eyebrow>Speaking</Eyebrow>
      <Text style={type.h1}>Read aloud</Text>
      <Body>
        Sentence {index + 1} of {sentences.length}. Listen, then read it aloud.
      </Body>

      <View style={styles.card}>
        {result ? (
          <HighlightedSentence words={result.words} furigana={showFurigana} />
        ) : (
          <Text style={styles.sentence}>{sentence.text}</Text>
        )}
        <Text style={styles.meaning}>{sentence.meaning}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (features.server_speech) {
              void audio.play(sentenceAudioPath(sentence.id));
            } else {
              setSpeaking(true);
              void speakLearning(sentence.text, () => setSpeaking(false));
            }
          }}
        >
          <Text style={styles.link}>
            {audio.playing || speaking ? "Playing…" : "▶ Listen to a model reading"}
          </Text>
        </Pressable>
      </View>

      {features.loaded && !micAvailable ? (
        <View style={styles.card}>
          <Text style={styles.meaning}>
            Listen to the model reading and repeat it aloud. Scored speaking practice needs
            speech recognition, which this server does not offer for this language.
          </Text>
        </View>
      ) : null}
      {micAvailable ? (
      <RecordButton
        recording={recorder.isRecording}
        busy={busy || recorder.isBusy}
        seconds={recorder.seconds}
        level={recorder.level}
        onPress={() => void toggle()}
      />
      ) : null}
      <ErrorMessage message={error ?? recorder.error} />

      {result ? (
        <FadeUp style={[styles.card, styles.resultRow]}>
          <ProgressRing
            value={result.score / 100}
            size={96}
            stroke={10}
            color={result.score >= 80 ? palette.turquoise : result.score >= 50 ? palette.rose : palette.danger}
          >
            <CountUp value={result.score} style={styles.score} />
          </ProgressRing>
          <View style={{ flex: 1, gap: 6 }}>
          {/* Lotl: confused if nothing was recognised, proud for a strong score, else encouraging. */}
          {!result.transcript.trim() ? (
            <Lotl emotion="confused" size="sm" say={LOTL_LINES.didNotCatch} style={styles.lotl} />
          ) : (
            <Lotl
              emotion={result.score >= 80 ? "proud" : "encouraging"}
              size="sm"
              decorative
              style={styles.lotl}
            />
          )}
          <Text style={styles.heard}>We heard: {result.transcript}</Text>
          {result.words.some((w) => !w.ok) ? (
            <Text style={styles.meaning}>Words in red were not recognised as expected.</Text>
          ) : (
            <Text style={styles.meaning}>Every word was recognised. Well done!</Text>
          )}
          {result.extra ? (
            <Text style={styles.meaning}>Extra sounds heard: {result.extra}</Text>
          ) : null}
          <Text style={styles.note}>
            The score compares what the speech recogniser heard with the sentence, sound by sound. It
            is a guide, not an exact pronunciation measure.
          </Text>
          </View>
        </FadeUp>
      ) : null}

      <View style={styles.row}>
        <View style={styles.flex}>
          <Button title="Previous" variant="secondary" onPress={() => next(-1)} />
        </View>
        <View style={styles.flex}>
          <Button title="Next sentence" variant="secondary" onPress={() => next(1)} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lotl: { alignSelf: "flex-start" },
  card: {
    backgroundColor: palette.paper,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: palette.line,
    padding: 18,
    gap: 8,
    ...shadows.card,
  },
  resultRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  sentence: { fontSize: 26, color: palette.ink, fontWeight: "700" },
  meaning: { fontSize: 15, color: palette.muted, fontFamily: fonts.regular },
  link: { color: palette.roseDeep, fontSize: 15, fontFamily: fonts.bold },
  score: { fontSize: 28, fontFamily: fonts.black, color: palette.ink },
  heard: { fontSize: 17, color: palette.ink, fontFamily: fonts.semibold },
  note: { fontSize: 12, color: palette.muted, fontFamily: fonts.regular },
  words: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end" },
  word: { alignItems: "center", marginRight: 2 },
  reading: { fontSize: 11, color: palette.muted },
  wrong: { color: palette.danger },
  wrongKana: { textDecorationLine: "underline", fontWeight: "700" },
  hidden: { opacity: 0 },
  row: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
});
