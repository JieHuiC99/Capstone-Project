import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, ErrorMessage, Eyebrow, Field, Grid, PressCard, Screen } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { errorMessage } from "@/lib/api";
import { createDeck, listDecks, type Deck } from "@/lib/decks";
import { fonts, palette, type } from "@/theme";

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
          <DeckTile key={deck.id} deck={deck} />
        ))}
      </Grid>
    </Screen>
  );
}

function DeckTile({ deck }: { deck: Deck }) {
  const c = deck.counts;
  return (
    <PressCard
      accessibilityLabel={`${deck.name}: ${c.total} cards, ${c.due_now} due, ${c.new} new`}
      onPress={() => router.push(`/decks/${deck.id}` as Href)}
      style={styles.tile}
    >
      <View style={styles.tileHead}>
        <View style={[styles.badge, deck.builtin && styles.badgeCourse]}>
          <Ionicons name={deck.builtin ? "school" : "albums"} size={20} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={type.h3} numberOfLines={1}>
            {deck.name}
          </Text>
          <Text style={type.micro} numberOfLines={1}>
            {deck.description || `${c.total} cards`}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={palette.muted} />
      </View>
      <View style={styles.counts}>
        <Count label="New" value={c.new} color={palette.rose} />
        <Count label="Learning" value={c.learning} color={palette.warn} />
        <Count label="Due" value={c.due_now} color={palette.turquoiseDeep} />
        <Count label="Total" value={c.total} color={palette.ink} />
      </View>
      <View style={styles.bar} accessibilityLabel={`${Math.round(c.progress * 100)}% learnt`}>
        <View style={[styles.barFill, { width: `${Math.round(c.progress * 100)}%` }]} />
      </View>
      <Text style={type.micro}>
        {Math.round(c.progress * 100)}% learnt · {c.studied_today} studied today
      </Text>
    </PressCard>
  );
}

function Count({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.count}>
      <Text style={[styles.countValue, { color }]}>{value}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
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
  tile: { gap: 14, flex: 1 },
  tileHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  badge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: palette.rose,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeCourse: { backgroundColor: palette.turquoiseDeep },
  counts: { flexDirection: "row", justifyContent: "space-between" },
  count: { alignItems: "center", minWidth: 56 },
  countValue: { fontFamily: fonts.bold, fontSize: 22 },
  countLabel: { fontFamily: fonts.semibold, fontSize: 12, color: palette.muted },
  bar: { height: 8, borderRadius: 4, backgroundColor: palette.roseSoft, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 4, backgroundColor: palette.rose },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
});
