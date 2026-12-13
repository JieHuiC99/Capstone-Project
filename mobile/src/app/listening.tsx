import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { HighlightedSentence } from "@/components/highlighted-sentence";
import { FadeUp, PressableScale, WaveBars } from "@/components/motion";
import { PracticeSummary } from "@/components/practice-summary";
import { Body, Button, Card, CenteredLoading, Chip, ErrorMessage, HeroBand, Screen, type HeroAction } from "@/components/ui";
import { VoiceNotice } from "@/components/voice-notice";
import { errorMessage } from "@/lib/api";
import { HEADLINE, sessionLine, toneFor } from "@/lib/practice-summary";
import { speakLearning, SPEECH_RATES, setSpeechRate, speechRate } from "@/lib/speech";
import { useResume } from "@/lib/resume";
import { listen, listSentences, type ListeningResult, type PracticeSentence } from "@/lib/voice";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, radius, type } from "@/theme";
import { LISTEN_PLACEHOLDER, showReadings, WRITE_IN } from "@/lib/languages";

/**
 * FR-VOICE-05: hear a sentence in the phone's Japanese voice, type it, get a score. Phase 6: one
 * clear action at a time (play, then check, then next), and a result summary with the session's
 * average.
 */
export default function ListeningScreen() {
  const [sentences, setSentences] = useState<PracticeSentence[] | null>(null);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<ListeningResult | null>(null);
  const [scores, setScores] = useState<number[]>([]); // this visit's scores, for the session line
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" loads the screen again
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.9);
  const [showMeaning, setShowMeaning] = useState(false);
  const { profile } = useProfile();
  const furigana = showReadings(profile);
  const language = profile?.target_language ?? "ja";

  useEffect(() => {
    void speechRate().then(setRate);
    listSentences()
      .then(setSentences)
      .catch((e) => setError(errorMessage(e)));
  }, [retry]);

  const place = useResume(`lotl.listening.${language}`, sentences?.length ?? 0);
  const index = place.index;
  if (!sentences || !place.ready) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); setRetry((n) => n + 1); }} />
      </Screen>
    ) : (
      <CenteredLoading label="Loading sentences…" />
    );
  }
  const sentence = sentences[index];
  if (!sentence) {
    return (
      <Screen>
        <Body>No sentences are available yet.</Body>
      </Screen>
    );
  }

  async function play() {
    setPlaying(true);
    const spoke = await speakLearning(sentence.text, () => setPlaying(false));
    if (!spoke) setPlaying(false);
  }

  async function check() {
    if (!answer.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const scored = await listen(sentence.id, answer.trim());
      setResult(scored);
      place.markDone(sentence.id);
      setScores((s) => [...s, scored.score]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function next() {
    setResult(null);
    setAnswer("");
    setShowMeaning(false);
    place.move(1);
  }

  async function chooseRate(value: number) {
    setRate(value);
    await setSpeechRate(value);
  }

  const action: HeroAction = result
    ? { title: "Next sentence", icon: "arrow-forward", onPress: next }
    : { title: playing ? "Playing…" : "Play the sentence", icon: playing ? "volume-high" : "play", onPress: () => void play() };
  const session = sessionLine(scores);

  return (
    <Screen>
      <HeroBand
        eyebrow="Listening"
        title="Listen and type"
        body={`Sentence ${index + 1} of ${sentences.length} (${place.doneCount} done). Play it as often as you like, then write what you heard ${WRITE_IN[language]}.`}
        emotion="listening"
        action={action}
        testID="listening-hero"
      />
      <VoiceNotice />

      <FadeUp index={1}>
        <Card style={styles.player}>
          <WaveBars active={playing} />
          <View style={styles.rates}>
            <Text style={type.micro}>Speed</Text>
            {SPEECH_RATES.slice(0, 2).map((r) => (
              <Chip key={r.value} label={r.label} selected={rate === r.value} onPress={() => void chooseRate(r.value)} />
            ))}
          </View>
        </Card>
      </FadeUp>

      {result ? (
        <FadeUp style={styles.result}>
          <PracticeSummary
            score={result.score}
            title={HEADLINE[toneFor(result.score)]}
            detail={session ?? undefined}
            testID="listening-summary"
          >
            <HighlightedSentence words={result.words} furigana={furigana} />
            <Text style={type.body}>{result.sentence.meaning}</Text>
            <Text style={type.micro}>You wrote: {result.answer}</Text>
          </PracticeSummary>
          <Button title="Continue to the next sentence" onPress={next} />
        </FadeUp>
      ) : (
        <FadeUp index={2} style={{ gap: 12 }}>
          <TextInput
            style={styles.input}
            value={answer}
            onChangeText={setAnswer}
            placeholder={LISTEN_PLACEHOLDER[language]}
            placeholderTextColor={palette.muted}
            accessibilityLabel="What you heard"
            maxLength={200}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <ErrorMessage message={error} />
          <Button title="Check" onPress={() => void check()} loading={busy} disabled={!answer.trim()} />
          <PressableScale accessibilityRole="button" onPress={() => setShowMeaning(!showMeaning)} style={styles.hint}>
            <Text style={styles.hintText}>{showMeaning ? sentence.meaning : "Show the English meaning (a hint)"}</Text>
          </PressableScale>
          <Button title="Skip this sentence" variant="secondary" onPress={next} />
        </FadeUp>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  player: { alignItems: "center", gap: 14, paddingVertical: 26 },
  rates: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: {
    backgroundColor: palette.paper,
    borderWidth: 1.5,
    borderColor: palette.line,
    borderRadius: radius.field,
    paddingHorizontal: 16,
    paddingVertical: 18,
    fontSize: 22,
    fontFamily: fonts.medium,
    color: palette.ink,
  },
  hint: { alignSelf: "center", paddingVertical: 6 },
  hintText: { fontFamily: fonts.semibold, color: palette.roseDeep, fontSize: 14, textAlign: "center" },
  result: { gap: 12 },
});
