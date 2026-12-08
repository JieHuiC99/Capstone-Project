import { router, Stack, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Body, Button, Card, CenteredLoading, Chip, ErrorMessage, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { addCard, deckCards, editCard, listDecks, parseTags, type Deck } from "@/lib/decks";
import { fonts, palette, type } from "@/theme";

/**
 * FR-FSRS-15: add or edit one flashcard: front, back, optional reading, notes, example and tags,
 * and its deck. A live preview shows the card as Study will.
 */
export default function CardEditor() {
  const params = useLocalSearchParams<{ deck?: string; card?: string }>();
  const cardId = params.card ? Number(params.card) : null;
  const [deckId, setDeckId] = useState(Number(params.deck ?? 0));
  const [decks, setDecks] = useState<Deck[]>([]);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [reading, setReading] = useState("");
  const [notes, setNotes] = useState("");
  const [example, setExample] = useState("");
  const [tags, setTags] = useState("");
  const [loading, setLoading] = useState(cardId !== null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    listDecks().then(setDecks).catch(() => setDecks([]));
  }, []);
  useEffect(() => {
    if (cardId === null) return;
    deckCards(deckId)
      .then((cards) => {
        const card = cards.find((c) => c.id === cardId);
        if (card) {
          setFront(card.expression);
          setBack(card.meaning);
          setReading(card.reading ?? "");
          setNotes(card.notes ?? "");
          setExample(card.example ?? "");
          setTags((card.tags ?? []).join(", "));
        }
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
    // Load once for the card being edited.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId]);

  async function save(another: boolean) {
    setBusy(true);
    setError(null);
    setSaved(null);
    const fields = {
      front: front.trim(),
      back: back.trim(),
      reading: reading.trim(),
      notes: notes.trim(),
      example: example.trim(),
      tags: parseTags(tags),
    };
    try {
      if (cardId !== null) {
        await editCard(cardId, { ...fields, deck: deckId });
        router.back();
        return;
      }
      await addCard(deckId, fields);
      if (another) {
        setSaved(`Added "${fields.front}". Add the next one.`);
        setFront("");
        setBack("");
        setReading("");
        setNotes("");
        setExample("");
      } else {
        router.replace(`/decks/${deckId}` as Href);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <CenteredLoading label="Opening the card…" />;
  const ready = front.trim() && back.trim();

  return (
    <Screen>
      <Stack.Screen options={{ title: cardId ? "Edit card" : "New card" }} />
      <Text style={type.h1}>{cardId ? "Edit card" : "New card"}</Text>
      <Field label="Front (word, question or prompt)" value={front} onChangeText={setFront} maxLength={200} placeholder="寿司" />
      <Field label="Back (meaning, answer or translation)" value={back} onChangeText={setBack} maxLength={300} placeholder="sushi" />
      <Field label="Reading (optional)" value={reading} onChangeText={setReading} maxLength={120} placeholder="すし" />
      <Field label="Notes (optional)" value={notes} onChangeText={setNotes} maxLength={500} multiline />
      <Field label="Example sentence (optional)" value={example} onChangeText={setExample} maxLength={300} placeholder="寿司が好きです。" />
      <Field label="Tags (optional, separated by commas)" value={tags} onChangeText={setTags} placeholder="food, N5" autoCapitalize="none" />
      {decks.length > 1 ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Deck</Text>
          <View style={styles.chips}>
            {decks.map((d) => (
              <Chip key={d.id} label={d.name} selected={d.id === deckId} onPress={() => setDeckId(d.id)} />
            ))}
          </View>
        </View>
      ) : null}

      <Text style={styles.label}>Preview</Text>
      <Card style={styles.preview}>
        <Text style={styles.front}>{front || "Front"}</Text>
        <View style={styles.divider} />
        {reading ? <Text style={styles.reading}>{reading}</Text> : null}
        <Text style={styles.back}>{back || "Back"}</Text>
        {notes ? <Body>{notes}</Body> : null}
        {example ? <Text style={styles.example}>{example}</Text> : null}
      </Card>

      <ErrorMessage message={error} />
      {saved ? <Text style={styles.saved}>{saved}</Text> : null}
      <View style={styles.actions}>
        <Button title={cardId ? "Save changes" : "Add card"} onPress={() => void save(false)} loading={busy} disabled={!ready} />
        {cardId ? null : (
          <Button title="Add and next" variant="secondary" onPress={() => void save(true)} disabled={!ready || busy} />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.semibold, color: palette.ink },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  preview: { alignItems: "center", gap: 8, paddingVertical: 24 },
  front: { fontFamily: fonts.bold, fontSize: 32, color: palette.ink, textAlign: "center" },
  divider: { height: 1, alignSelf: "stretch", backgroundColor: palette.line },
  reading: { fontFamily: fonts.bold, fontSize: 18, color: palette.roseDeep },
  back: { fontFamily: fonts.semibold, fontSize: 18, color: palette.ink, textAlign: "center" },
  example: { fontFamily: fonts.medium, fontSize: 15, color: palette.turquoiseDeep, textAlign: "center" },
  saved: { fontFamily: fonts.semibold, color: palette.success },
  actions: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
});
