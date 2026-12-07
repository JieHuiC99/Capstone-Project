import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { HighlightedSentence } from "@/components/highlighted-sentence";
import { CountUp, FadeUp, PressableScale, ProgressRing, WaveBars } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, Chip, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { VoiceNotice } from "@/components/voice-notice";
import { errorMessage } from "@/lib/api";
import { speakLearning, SPEECH_RATES, setSpeechRate, speechRate } from "@/lib/speech";
import { listen, listSentences, type ListeningResult, type PracticeSentence } from "@/lib/voice";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, radius, type } from "@/theme";
import { LISTEN_PLACEHOLDER, showReadings, WRITE_IN } from "@/lib/languages";

/** FR-VOICE-05: hear a sentence in the phone's Japanese voice, type it, get a score. */
export default function ListeningScreen() {
  const [sentences, setSentences] = useState<PracticeSentence[] | null>(null);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<ListeningResult | null>(null);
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

  if (!sentences) {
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
      setResult(await listen(sentence.id, answer.trim()));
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
    setIndex((i) => (i + 1) % sentences!.length);
  }

  async function chooseRate(value: number) {
    setRate(value);
    await setSpeechRate(value);
  }

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Listening</Eyebrow>
        <Text style={type.h1}>Listen and type</Text>
        <Body>
          Sentence {index + 1} of {sentences.length}. Play it as often as you like, then write what you
          heard {WRITE_IN[language]}.
        </Body>
      </FadeUp>
      <VoiceNotice />

      <FadeUp index={1}>
        <Card stamp style={styles.player}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Play the sentence"
            onPress={() => void play()}
            style={styles.play}
          >
            <Ionicons name={playing ? "volume-high" : "play"} size={36} color="#FFFFFF" />
          </PressableScale>
          <WaveBars active={playing} />
          <View style={styles.rates}>
            {SPEECH_RATES.slice(0, 2).map((r) => (
              <Chip key={r.value} label={r.label} selected={rate === r.value} onPress={() => void chooseRate(r.value)} />
            ))}
          </View>
        </Card>
      </FadeUp>

      {result ? (
        <FadeUp style={styles.result}>
          <Card style={styles.resultRow}>
            <ProgressRing
              value={result.score / 100}
              size={92}
              stroke={10}
              color={result.score >= 80 ? palette.turquoise : result.score >= 50 ? palette.rose : palette.danger}
            >
              <CountUp value={result.score} style={styles.score} />
            </ProgressRing>
            <View style={{ flex: 1, gap: 6 }}>
              <HighlightedSentence words={result.words} furigana={furigana} />
              <Text style={type.body}>{result.sentence.meaning}</Text>
              <Text style={type.micro}>You wrote: {result.answer}</Text>
            </View>
          </Card>
          <Button title="Next sentence" onPress={next} />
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
  player: { alignItems: "center", gap: 14, paddingVertical: 22 },
  play: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: palette.rose,
    alignItems: "center",
    justifyContent: "center",
  },
  rates: { flexDirection: "row", gap: 8 },
  input: {
    backgroundColor: palette.paper,
    borderWidth: 1.5,
    borderColor: palette.line,
    borderRadius: radius.field,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 20,
    color: palette.ink,
  },
  hint: { alignSelf: "center", paddingVertical: 6 },
  hintText: { fontFamily: fonts.semibold, color: palette.roseDeep, fontSize: 14, textAlign: "center" },
  result: { gap: 12 },
  resultRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  score: { fontFamily: fonts.black, fontSize: 26, color: palette.ink },
});
