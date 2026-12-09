import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { DeckTile } from "@/components/deck-tile";
import { FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, ErrorMessage, Eyebrow, Field, Grid, Screen } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { errorMessage } from "@/lib/api";
import { createDeck, listDecks, type Deck } from "@/lib/decks";
import { type } from "@/theme";

/** FR-FSRS-14: every deck with its counts; create a new one. */
export default function DecksScreen() {
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { wide, columns } = useLayout();

  const load = useCallback(() => {
    listDecks()
      .then(setDecks)
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useFocusEffect(load);

  if (!decks) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); load(); }} />
      </Screen>
    ) : (
      <CenteredLoading label="Loading your decks…" />
    );
  }

  return (
    <Screen wide>
      <FadeUp style={styles.head}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Eyebrow>Flashcards</Eyebrow>
          <Text style={type.h1}>Your decks</Text>
          <Body>Each deck is studied with FSRS: cards come back just before you would forget them.</Body>
        </View>
        <Button title="New deck" icon="add" onPress={() => setCreating(true)} />
      </FadeUp>
      {creating ? <NewDeck onDone={(made) => { setCreating(false); if (made) load(); }} /> : null}
      <ErrorMessage message={error} />
      <Grid columns={wide ? Math.min(columns, 3) : 1} gap={16}>
        {decks.map((deck) => (
          <DeckTile key={deck.id} deck={deck} onStudy={() => router.push(`/decks/${deck.id}/study` as Href)} />
        ))}
      </Grid>
    </Screen>
  );
}

function NewDeck({ onDone }: { onDone: (made: boolean) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const deck = await createDeck(name.trim(), description.trim());
      onDone(true);
      router.push(`/decks/${deck.id}` as Href);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: 10 }}>
      <Text style={type.h2}>New deck</Text>
      <Field label="Name" value={name} onChangeText={setName} maxLength={80} placeholder="e.g. Food and drink" />
      <Field
        label="Description (optional)"
        value={description}
        onChangeText={setDescription}
        maxLength={300}
        placeholder="What is this deck for?"
      />
      <ErrorMessage message={error} />
      <View style={styles.row}>
        <Button title="Create deck" onPress={save} loading={busy} disabled={!name.trim()} />
        <Button title="Cancel" variant="secondary" onPress={() => onDone(false)} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-end", gap: 16, flexWrap: "wrap" },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
});
