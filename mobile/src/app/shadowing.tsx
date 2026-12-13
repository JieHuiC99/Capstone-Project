import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { HighlightedSentence } from "@/components/highlighted-sentence";
import { Lotl } from "@/components/lotl";
import { PracticeSummary } from "@/components/practice-summary";
import { RecordButton } from "@/components/record-button";
import { Body, Button, Card, CenteredLoading, ErrorMessage, HeroBand, Screen, type HeroAction } from "@/components/ui";
import { VoiceNotice } from "@/components/voice-notice";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { errorMessage } from "@/lib/api";
import { canSpeak, useFeatures } from "@/lib/features";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { roundFeedback, shadowSummary } from "@/lib/practice-summary";
import { speakLearning } from "@/lib/speech";
import { useResume } from "@/lib/resume";
import { listSentences, practise, shadowSeconds, type PracticeResult, type PracticeSentence } from "@/lib/voice";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";
import { showReadings } from "@/lib/languages";

const ROUNDS = 3;

/**
 * FR-VOICE-06: shadowing. Hear the sentence, then repeat it straight away: recording starts by
 * itself when the voice stops and ends after a time set by the sentence length. Three rounds
 * per sentence, each scored with the same word-level feedback as speaking practice. After the
 * third round a summary shows whether the learner got smoother (Phase 6).
 */
export default function ShadowingScreen() {
  const { profile } = useProfile();
  const showFurigana = showReadings(profile);
  // Scored rounds need speech recognition for this language on this server.
  const features = useFeatures();
  const micAvailable = canSpeak(features, profile?.target_language ?? "ja");
  const [sentences, setSentences] = useState<PracticeSentence[] | null>(null);
  const [rounds, setRounds] = useState<PracticeResult[]>([]);
  const [phase, setPhase] = useState<"idle" | "listening" | "repeating" | "scoring">("idle");
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again
  const place = useResume(`lotl.shadowing.${profile?.target_language ?? "ja"}`, sentences?.length ?? 0);
  const index = place.index;
  const sentence = place.ready ? sentences?.[index] : undefined;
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

  // Three rounds finish a sentence: it counts as done on this device.
  const finished = rounds.length >= ROUNDS ? sentence?.id : undefined;
  useEffect(() => {
    if (finished !== undefined) place.markDone(finished);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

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

  if (!sentences || !place.ready) {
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
    place.move(step);
  }

  const last = rounds.at(-1);
  const done = rounds.length >= ROUNDS;
  const noMic = features.loaded && !micAvailable;
  const summary = done ? shadowSummary(rounds.map((r) => r.score)) : null;

  // One clear next step at every moment.
  const action: HeroAction | undefined = noMic
    ? { title: "Listen", icon: "volume-high", onPress: () => void speakLearning(sentence.text) }
    : done
      ? { title: "Next sentence", icon: "arrow-forward", onPress: () => next(1) }
      : phase === "idle"
        ? { title: rounds.length ? `Start round ${rounds.length + 1}` : "Start round 1", icon: "play", onPress: startRound }
        : undefined;

  const trend = (
    <View style={styles.trend} accessibilityLabel={`Scores: ${rounds.map((r) => r.score).join(", ")}`}>
      {rounds.map((r, i) => (
        <View key={i} style={styles.round}>
          <Text style={styles.score}>{r.score}</Text>
          <Text style={type.micro}>round {i + 1}</Text>
        </View>
      ))}
    </View>
  );

  return (
    <Screen>
      <HeroBand
        eyebrow="Shadowing"
        title="Hear it, then say it straight away"
        body="Three rounds per sentence. Copy the rhythm and melody, not just the words."
        emotion="listening"
        action={action}
        testID="shadowing-hero"
      />
      <VoiceNotice />

      <Card style={styles.practice}>
        <View style={styles.progressRow}>
          <Text style={type.micro}>
            Sentence {index + 1} of {sentences.length} · {place.doneCount} done
          </Text>
          <View style={styles.dots} accessibilityLabel={`Round ${Math.min(rounds.length + 1, ROUNDS)} of ${ROUNDS}`}>
            {Array.from({ length: ROUNDS }, (_, i) => (
              <View key={i} style={[styles.dot, i < rounds.length && styles.dotDone, i === rounds.length && !done && styles.dotNow]} />
            ))}
          </View>
        </View>
        {last ? (
          <HighlightedSentence words={last.words} furigana={showFurigana} />
        ) : (
          <Text style={styles.sentence}>{sentence.text}</Text>
        )}
        <Text style={styles.meaning}>{sentence.meaning}</Text>
      </Card>

      {phase === "listening" ? (
        <Lotl emotion="happy" size="sm" say={LOTL_LINES.listenFirst} decorative />
      ) : null}

      {noMic ? (
        <Card>
          <Body>
            Listen and repeat aloud straight after the voice. Scored rounds need speech recognition,
            which this server does not offer for this language.
          </Body>
        </Card>
      ) : done || phase === "idle" ? null : (
        <RecordButton
          recording={recorder.isRecording}
          busy={phase === "scoring" || recorder.isBusy || phase === "listening"}
          seconds={recorder.seconds}
          level={recorder.level}
          onPress={() => void recorder.toggle()}
        />
      )}
      <ErrorMessage message={error ?? recorder.error} />

      {last && !done ? <RoundFeedbackCard round={rounds.length} result={last} /> : null}

      {summary ? (
        <PracticeSummary score={summary.last} title={summary.title} detail={summary.line} testID="shadowing-summary">
          {trend}
          <Lotl
            emotion={summary.improvement !== null && summary.improvement < 0 ? "encouraging" : "proud"}
            size="sm"
            say={summary.improvement !== null && summary.improvement < 0 ? LOTL_LINES.keepGoing : LOTL_LINES.onARoll}
            decorative
          />
        </PracticeSummary>
      ) : rounds.length ? (
        <Card style={{ gap: 8 }}>
          <Text style={styles.section}>Your rounds</Text>
          {trend}
        </Card>
      ) : null}
      {last && !last.transcript.trim() ? (
        <Lotl emotion="confused" size="sm" say={LOTL_LINES.didNotCatch} decorative />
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

/** After each round: what was heard, the words to work on, and one tip. */
function RoundFeedbackCard({ round, result }: { round: number; result: PracticeResult }) {
  const fb = roundFeedback(result);
  return (
    <Card style={{ gap: 6 }}>
      <Text style={styles.section}>Round {round}: {result.score}</Text>
      {fb.heard ? (
        <Text style={styles.heard}>
          We heard: <Text style={styles.heardText}>{fb.heard}</Text>
        </Text>
      ) : null}
      {fb.focus.length ? (
        <View style={styles.focusRow}>
          {fb.focus.map((w, i) => (
            <Text key={i} style={styles.focus}>
              {w.surface}
              {w.reading && w.reading !== w.surface ? ` (${w.reading})` : ""}
            </Text>
          ))}
        </View>
      ) : null}
      <Text style={styles.tip}>{fb.tip}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  heard: { fontFamily: fonts.medium, fontSize: 14, color: palette.muted },
  heardText: { fontFamily: fonts.semibold, color: palette.ink },
  focusRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  focus: { fontFamily: fonts.bold, fontSize: 14, color: palette.roseDeep, backgroundColor: palette.roseSoft, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  tip: { fontFamily: fonts.medium, fontSize: 14, color: palette.turquoiseDeep },
  practice: { gap: 14, paddingVertical: 26, paddingHorizontal: 22 },
  progressRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: palette.line },
  dotDone: { backgroundColor: palette.turquoise },
  dotNow: { backgroundColor: palette.rose },
  sentence: { fontFamily: fonts.black, fontSize: 30, lineHeight: 44, color: palette.ink },
  meaning: { fontFamily: fonts.medium, fontSize: 16, color: palette.muted },
  section: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  trend: { flexDirection: "row", gap: 20 },
  round: { alignItems: "center" },
  score: { fontFamily: fonts.black, fontSize: 26, color: palette.roseDeep },
  row: { flexDirection: "row", gap: 10 },
});
