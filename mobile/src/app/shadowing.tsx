import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { HighlightedSentence } from "@/components/highlighted-sentence";
import { Lotl } from "@/components/lotl";
import { FadeUp } from "@/components/motion";
import { RecordButton } from "@/components/record-button";
import { Body, Button, Card, CenteredLoading, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { VoiceNotice } from "@/components/voice-notice";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { errorMessage } from "@/lib/api";
import { canSpeak, useFeatures } from "@/lib/features";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { speakLearning } from "@/lib/speech";
import { listSentences, practise, shadowSeconds, type PracticeResult, type PracticeSentence } from "@/lib/voice";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";
import { showReadings } from "@/lib/languages";

const ROUNDS = 3;

/**
 * FR-VOICE-06: shadowing. Hear the sentence, then repeat it straight away: recording starts by
 * itself when the voice stops and ends after a time set by the sentence length. Three rounds
 * per sentence, each scored with the same word-level feedback as speaking practice.
 */
export default function ShadowingScreen() {
  const { profile } = useProfile();
  const showFurigana = showReadings(profile);
  // Scored rounds need speech recognition for this language on this server (like Read aloud).
  const features = useFeatures();
  const micAvailable = canSpeak(features, profile?.target_language ?? "ja");
  const [sentences, setSentences] = useState<PracticeSentence[] | null>(null);
  const [index, setIndex] = useState(0);
  const [rounds, setRounds] = useState<PracticeResult[]>([]);
  const [phase, setPhase] = useState<"idle" | "listening" | "repeating" | "scoring">("idle");
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again
  const sentence = sentences?.[index];
  const sentenceId = useRef<number | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const recorder = useVoiceRecorder(async (take) => {
    if (sentenceId.current === null) return;
    setPhase("scoring");
    try {
      const scored = await practise(sentenceId.current, take.uri, "shadowing");
      setRounds((r) => [...r, scored]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPhase("idle");
    }
  });

  useEffect(() => {
    listSentences()
      .then(setSentences)
      .catch((e) => setError(errorMessage(e)));
    return () => {
      if (stopTimer.current) clearTimeout(stopTimer.current);
    };
  }, [retry]);

  useEffect(() => {
    sentenceId.current = sentence?.id ?? null;
  }, [sentence]);

  // Recording stops by itself after the sentence's time (the learner can also tap to stop).
  useEffect(() => {
    if (phase === "repeating" && sentence) {
      stopTimer.current = setTimeout(() => {
        if (recorder.isRecording) void recorder.toggle();
      }, shadowSeconds(sentence.text) * 1000);
    }
    return () => {
      if (stopTimer.current) clearTimeout(stopTimer.current);
    };
  }, [phase, sentence, recorder]);

  if (!sentences) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); setRetry((n) => n + 1); }} />
      </Screen>
    ) : (
      <CenteredLoading label="Loading sentences…" />
    );
  }
  if (!sentence) {
    return (
      <Screen>
        <Body>No sentences for your level yet.</Body>
      </Screen>
    );
  }

  function startRound() {
    if (!sentence) return;
    setError(null);
    setPhase("listening");
    void speakLearning(sentence.text, () => {
      setPhase("repeating");
      void recorder.toggle(); // repeat straight after the voice stops
    });
  }

  function next(step: number) {
    setRounds([]);
    setPhase("idle");
    setIndex((i) => (i + step + sentences!.length) % sentences!.length);
  }

  const last = rounds.at(-1);
  const done = rounds.length >= ROUNDS;

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Shadowing</Eyebrow>
        <Text style={type.h1}>Hear it, then say it straight away</Text>
        <Body>Three rounds per sentence. Copy the rhythm and melody, not just the words.</Body>
      </FadeUp>
      <VoiceNotice />

      <Card style={{ gap: 8 }}>
        <Text style={type.micro}>
          Sentence {index + 1} of {sentences.length} · round {Math.min(rounds.length + 1, ROUNDS)} of {ROUNDS}
        </Text>
        {last ? (
          <HighlightedSentence words={last.words} furigana={showFurigana} />
        ) : (
          <Text style={styles.sentence}>{sentence.text}</Text>
        )}
        <Text style={type.micro}>{sentence.meaning}</Text>
      </Card>

      {phase === "listening" ? (
        <Lotl emotion="happy" size="sm" say={LOTL_LINES.listenFirst} decorative />
      ) : null}

      {features.loaded && !micAvailable ? (
        <Card style={{ gap: 8 }}>
          <Body>
            Listen and repeat aloud straight after the voice. Scored rounds need speech recognition,
            which this server does not offer for this language.
          </Body>
          <Button title="Listen" icon="volume-high" variant="secondary" onPress={() => sentence && void speakLearning(sentence.text)} />
        </Card>
      ) : done ? null : phase === "idle" ? (
        <Button title={rounds.length ? "Next round" : "Start round 1"} icon="play" onPress={startRound} />
      ) : (
        <RecordButton
          recording={recorder.isRecording}
          busy={phase === "scoring" || recorder.isBusy || phase === "listening"}
          seconds={recorder.seconds}
          level={recorder.level}
          onPress={() => void recorder.toggle()}
        />
      )}
      <ErrorMessage message={error ?? recorder.error} />

      {rounds.length ? (
        <Card style={{ gap: 8 }}>
          <Text style={styles.section}>Your rounds</Text>
          <View style={styles.trend} accessibilityLabel={`Scores: ${rounds.map((r) => r.score).join(", ")}`}>
            {rounds.map((r, i) => (
              <View key={i} style={styles.round}>
                <Text style={styles.score}>{r.score}</Text>
                <Text style={type.micro}>round {i + 1}</Text>
              </View>
            ))}
          </View>
          {done ? (
            <Lotl
              emotion={(rounds.at(-1)?.score ?? 0) >= (rounds[0]?.score ?? 0) ? "proud" : "encouraging"}
              size="sm"
              say={(rounds.at(-1)?.score ?? 0) >= (rounds[0]?.score ?? 0) ? LOTL_LINES.onARoll : LOTL_LINES.keepGoing}
              decorative
            />
          ) : null}
          {last && !last.transcript.trim() ? (
            <Lotl emotion="confused" size="sm" say={LOTL_LINES.didNotCatch} decorative />
          ) : null}
        </Card>
      ) : null}

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Button title="Previous" variant="secondary" onPress={() => next(-1)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Next sentence" variant="secondary" onPress={() => next(1)} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sentence: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 32, color: palette.ink },
  section: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  trend: { flexDirection: "row", gap: 16 },
  round: { alignItems: "center" },
  score: { fontFamily: fonts.black, fontSize: 24, color: palette.roseDeep },
  row: { flexDirection: "row", gap: 10 },
});
