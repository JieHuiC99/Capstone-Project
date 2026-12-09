import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { StoryArt } from "@/components/story-art";
import {
  Body,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorMessage,
  Field,
  Grid,
  HeroBand,
  LinkText,
  PressCard,
  Screen,
  Segmented,
} from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { errorMessage } from "@/lib/api";
import { getSampleTexts, lineText, mineWord, readTokens, type ReadToken, type SampleText } from "@/lib/reading";
import { speakLearning } from "@/lib/speech";
import { fonts, palette, radius, type } from "@/theme";

type Picked = { token: ReadToken; sentence: string };
type Story = SampleText;
type Mode = "library" | "paste";
type LevelFilter = "all" | string;

/** Sentences in a story (one per line in the authored texts). */
const sentenceCount = (text: string) => text.split(/[\n。！？!?]+/).filter((s) => s.trim()).length;
/** Characters a learner actually reads (no line breaks or spaces). */
const charCount = (text: string) => text.replace(/\s/g, "").length;

/**
 * FR-READ-01: read a text, see which words are new, and mine them into cards with their
 * sentence, like Anki with a pop-up dictionary. Mined words get a recognition and a cloze card.
 * The screen opens on a library of original graded stories; pasting your own text is the second tab.
 */
export default function ReadScreen() {
  const { columns } = useLayout();
  const [mode, setMode] = useState<Mode>("library");
  const [stories, setStories] = useState<Story[] | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [filter, setFilter] = useState<LevelFilter>("all");
  const [story, setStory] = useState<Story | null>(null);
  const [text, setText] = useState("");
  const [lines, setLines] = useState<ReadToken[][] | null>(null);
  const [unknown, setUnknown] = useState(0);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [meaning, setMeaning] = useState("");
  const [mined, setMined] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function loadLibrary() {
    setLibraryError(null);
    getSampleTexts()
      .then(setStories)
      .catch((e) => {
        setStories([]);
        setLibraryError(errorMessage(e));
      });
  }

  useEffect(loadLibrary, []);

  function clearReading() {
    setLines(null);
    setPicked(null);
    setMeaning("");
    setError(null);
  }

  function switchMode(next: Mode) {
    setMode(next);
    setStory(null);
    clearReading();
  }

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

  function openStory(s: Story) {
    setStory(s);
    clearReading();
    void read(s.text);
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

  const levels = stories ? Array.from(new Set(stories.map((s) => s.level))) : [];
  const shown = (stories ?? []).filter((s) => filter === "all" || s.level === filter);
  const showLibrary = mode === "library" && !story;

  return (
    <Screen>
      <HeroBand
        eyebrow="Read & mine"
        title="Learn words where you meet them"
        body="Pick a graded story or paste your own text. New words are underlined: tap one to make a card with its sentence."
        emotion="happy"
        action={
          showLibrary && shown.length
            ? { title: `Start with “${shown[0].title}”`, icon: "book", onPress: () => openStory(shown[0]) }
            : undefined
        }
      />

      <Segmented<Mode>
        options={[
          { value: "library", label: "Stories" },
          { value: "paste", label: "Paste your own" },
        ]}
        value={mode}
        onChange={switchMode}
      />

      {showLibrary ? (
        stories === null ? (
          <Text style={type.micro}>Loading stories…</Text>
        ) : libraryError ? (
          <ErrorMessage message={libraryError} onRetry={loadLibrary} />
        ) : stories.length === 0 ? (
          <EmptyState title="No stories yet" body="There are no stories for this language yet. Paste your own text instead." />
        ) : (
          <>
            {levels.length > 1 ? (
              <View style={styles.chips}>
                <Chip label="All levels" selected={filter === "all"} onPress={() => setFilter("all")} />
                {levels.map((lv) => (
                  <Chip key={lv} label={lv} selected={filter === lv} onPress={() => setFilter(lv)} />
                ))}
              </View>
            ) : null}
            <Grid columns={columns} gap={12}>
              {shown.map((s) => (
                <PressCard
                  key={s.id}
                  onPress={() => openStory(s)}
                  accessibilityLabel={`${s.title}, ${s.level}, ${sentenceCount(s.text)} sentences`}
                  style={styles.storyCard}
                >
                  <StoryArt art={s.art} testID={`story-art-${s.id}`} />
                  <View style={styles.storyHead}>
                    <Text style={styles.storyTitle} numberOfLines={1}>
                      {s.title}
                    </Text>
                    <Chip label={s.level} tone={s.level === "N5" ? "turquoise" : "sun"} />
                  </View>
                  {s.summary ? <Text style={styles.summary}>{s.summary}</Text> : null}
                  <Text style={type.micro}>
                    {sentenceCount(s.text)} sentences · {charCount(s.text)} characters
                  </Text>
                </PressCard>
              ))}
            </Grid>
          </>
        )
      ) : null}

      {mode === "library" && story ? (
        <View style={styles.storyBar}>
          <LinkText title="← All stories" onPress={() => switchMode("library")} />
          <View style={styles.storyTop}>
            <StoryArt art={story.art} style={styles.storyPicture} testID="story-header-art" />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={styles.storyHead}>
                <Text style={[type.h3, { flex: 1 }]}>{story.title}</Text>
                <Chip label={story.level} tone={story.level === "N5" ? "turquoise" : "sun"} />
              </View>
              {story.summary ? <Text style={styles.summary}>{story.summary}</Text> : null}
            </View>
          </View>
        </View>
      ) : null}

      {mode === "paste" ? (
        <>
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
        </>
      ) : null}

      <ErrorMessage message={error} />

      {mode === "library" && story && busy && !lines ? <Text style={type.micro}>Reading the story…</Text> : null}

      {lines && !showLibrary ? (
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

      {picked && !showLibrary ? (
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
  storyCard: { gap: 8 },
  storyHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  storyTitle: { flex: 1, fontFamily: fonts.black, fontSize: 20, color: palette.ink },
  summary: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: palette.muted },
  storyBar: { gap: 8 },
  storyTop: { flexDirection: "row", alignItems: "center", gap: 14 },
  storyPicture: { width: 132, flexShrink: 0 },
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
