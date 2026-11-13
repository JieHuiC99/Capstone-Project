import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Button, Card, Chip, ErrorMessage, Eyebrow, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { getSampleTexts, lineText, mineWord, readTokens, type ReadToken, type SampleText } from "@/lib/reading";
import { speakLearning } from "@/lib/speech";
import { fonts, palette, radius, type } from "@/theme";

type Picked = { token: ReadToken; sentence: string };

/**
 * FR-READ-01: read a text, see which words are new, and mine them into cards with their
 * sentence, like Anki with a pop-up dictionary. Mined words get a recognition and a cloze card.
 */
export default function ReadScreen() {
  const [samples, setSamples] = useState<SampleText[]>([]);
  const [text, setText] = useState("");
  const [lines, setLines] = useState<ReadToken[][] | null>(null);
  const [unknown, setUnknown] = useState(0);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [meaning, setMeaning] = useState("");
  const [mined, setMined] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getSampleTexts()
      .then(setSamples)
      .catch(() => setSamples([]));
  }, []);

  async function read(value = text) {
    if (!value.trim()) return;
    setError(null);
    setPicked(null);
    setBusy(true);
    try {
      const result = await readTokens(value);
      setLines(result.lines);
      setUnknown(result.unknown);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function mine() {
    if (!picked) return;
    const word = picked.token.base;
    setBusy(true);
    setError(null);
    try {
      await mineWord({ expression: word, reading: picked.token.reading, meaning: meaning.trim(), sentence: picked.sentence });
      setMined((m) => [...m, word]);
      setLines((all) => all?.map((line) => line.map((t) => (t.base === word ? { ...t, known: true } : t))) ?? null);
      setPicked(null);
      setMeaning("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Read &amp; mine</Eyebrow>
        <Text style={type.h1}>Learn words where you meet them</Text>
        <Body>Paste any text or open a sample. New words are underlined: tap one to make a card with its sentence.</Body>
      </FadeUp>

      {samples.length ? (
        <View style={styles.chips}>
          {samples.map((s) => (
            <Chip
              key={s.id}
              label={`${s.title} · ${s.level}`}
              onPress={() => {
                setText(s.text);
                void read(s.text);
              }}
            />
          ))}
        </View>
      ) : null}

      <TextInput
        style={styles.input}
        multiline
        value={text}
        onChangeText={setText}
        placeholder="Paste a text in the language you are learning"
        placeholderTextColor={palette.muted}
        maxLength={2000}
        accessibilityLabel="Text to read"
      />
      <Button title="Read it" onPress={() => void read()} loading={busy && !picked} disabled={!text.trim()} />
      <ErrorMessage message={error} />

      {lines ? (
        <Card style={{ gap: 10 }}>
          <Text style={type.micro}>
            {unknown} new word{unknown === 1 ? "" : "s"} · {mined.length} mined this time
          </Text>
          {lines.map((line, i) => (
            <Text key={i} style={styles.line}>
              {line.map((t, j) => (
                <Text
                  key={j}
                  onPress={t.addable ? () => setPicked({ token: t, sentence: lineText(line) }) : undefined}
                  style={[t.addable && !t.known ? styles.unknown : null, picked?.token === t ? styles.pickedWord : null]}
                  accessibilityRole={t.addable ? "button" : undefined}
                  accessibilityHint={t.addable && !t.known ? "New word: tap to make a card" : undefined}
                >
                  {t.surface}
                  {t.space ? " " : ""}
                </Text>
              ))}
            </Text>
          ))}
        </Card>
      ) : null}

      {picked ? (
        <Card stamp style={{ gap: 10 }}>
          <View style={styles.pickedHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.word}>{picked.token.base}</Text>
              {picked.token.reading ? <Text style={type.micro}>{picked.token.reading}</Text> : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Listen" onPress={() => void speakLearning(picked.token.base)}>
              <Text style={styles.listen}>Listen</Text>
            </Pressable>
          </View>
          <Text style={type.micro}>{`"${picked.sentence}"`}</Text>
          {picked.token.known ? (
            <Body>You already have a card for this word.</Body>
          ) : (
            <>
              <Field label="Meaning (your own words, optional)" value={meaning} onChangeText={setMeaning} />
              <Button title="Add as card" icon="add" onPress={mine} loading={busy} />
            </>
          )}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: {
    minHeight: 110,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: radius.field,
    padding: 12,
    backgroundColor: palette.paper,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: palette.ink,
    textAlignVertical: "top",
  },
  line: { fontFamily: fonts.regular, fontSize: 19, lineHeight: 32, color: palette.ink },
  unknown: { color: palette.roseDeep, textDecorationLine: "underline", textDecorationColor: palette.rose },
  pickedWord: { backgroundColor: palette.roseSoft },
  pickedHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  word: { fontFamily: fonts.black, fontSize: 26, color: palette.ink },
  listen: { fontFamily: fonts.bold, color: palette.roseDeep },
});
