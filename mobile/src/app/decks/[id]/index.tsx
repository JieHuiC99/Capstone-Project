import { router, Stack, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ActionSheet } from "@/components/action-sheet";
import { FadeUp, ProgressRing } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, ErrorMessage, Eyebrow, Field, Grid, Screen, StatTile } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { errorMessage } from "@/lib/api";
import { deleteDeck, getDeckStats, updateDeck, type DeckStats } from "@/lib/decks";
import { fonts, palette, type } from "@/theme";

/** FR-FSRS-17: one deck's overview: counts, progress, recent activity and its actions. */
export default function DeckOverview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const deckId = Number(id);
  const [stats, setStats] = useState<DeckStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { wide } = useLayout();

  const load = useCallback(() => {
    getDeckStats(deckId)
      .then(setStats)
      .catch((e) => setError(errorMessage(e)));
  }, [deckId]);
  useFocusEffect(load);

  if (!stats) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} onRetry={() => { setError(null); load(); }} />
      </Screen>
    ) : (
      <CenteredLoading label="Opening the deck…" />
    );
  }

  const { deck } = stats;
  const c = deck.counts;
  const max = Math.max(1, ...stats.activity.map((a) => a.reviews));
  const studyable = c.due_now + c.new;

  async function remove(cards: boolean) {
    setConfirmDelete(false);
    try {
      await deleteDeck(deck.id, cards);
      router.replace("/decks" as Href);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen wide>
      <Stack.Screen options={{ title: deck.name }} />
      <FadeUp style={styles.head}>
        <View style={{ flex: 1, minWidth: 240, gap: 4 }}>
          <Eyebrow>{deck.builtin ? "Course deck" : "Your deck"}</Eyebrow>
          <Text style={type.h1}>{deck.name}</Text>
          {deck.description ? <Body>{deck.description}</Body> : null}
        </View>
        <ProgressRing value={c.progress} size={96} stroke={10} color={palette.rose} track={palette.roseSoft}>
          <Text style={styles.ring}>{Math.round(c.progress * 100)}%</Text>
          <Text style={type.micro}>learnt</Text>
        </ProgressRing>
      </FadeUp>

      <View style={styles.actions}>
        <Button
          title={studyable ? `Study now (${c.due_now} due, ${c.new} new)` : "Nothing due: study anyway"}
          icon="play"
          onPress={() => router.push(`/decks/${deck.id}/study` as Href)}
        />
        <Button title="Add card" icon="add" variant="secondary" onPress={() => router.push(`/decks/card?deck=${deck.id}` as Href)} />
        <Button title="Browse cards" icon="list" variant="secondary" onPress={() => router.push(`/decks/${deck.id}/cards` as Href)} />
        {!deck.builtin ? (
          <>
            <Button title="Rename" icon="create-outline" variant="secondary" onPress={() => setEditing(true)} />
            <Button title="Delete" icon="trash-outline" variant="secondary" onPress={() => setConfirmDelete(true)} />
          </>
        ) : null}
      </View>
      <ErrorMessage message={error} />
      {editing ? <EditDeck stats={stats} onDone={() => { setEditing(false); load(); }} /> : null}

      <Grid columns={wide ? 4 : 2} gap={12}>
        <StatTile label="Total cards"><Text style={styles.value}>{c.total}</Text></StatTile>
        <StatTile label="New"><Text style={[styles.value, { color: palette.rose }]}>{c.new}</Text></StatTile>
        <StatTile label="Learning"><Text style={[styles.value, { color: palette.warn }]}>{c.learning}</Text></StatTile>
        <StatTile label="Review"><Text style={[styles.value, { color: palette.turquoiseDeep }]}>{c.review}</Text></StatTile>
        <StatTile label="Due today"><Text style={styles.value}>{c.due_today}</Text></StatTile>
        <StatTile label="Studied today"><Text style={styles.value}>{c.studied_today}</Text></StatTile>
        <StatTile label="Total reviews"><Text style={styles.value}>{stats.reviews_total}</Text></StatTile>
        <StatTile label="Day streak"><Text style={styles.value}>{stats.streak}</Text></StatTile>
      </Grid>

      <Card style={{ gap: 10 }}>
        <Text style={type.h3}>Last 14 days</Text>
        <View style={styles.chart} accessibilityLabel={`Reviews per day: ${stats.activity.map((a) => a.reviews).join(", ")}`}>
          {stats.activity.map((a) => (
            <View key={a.date} style={styles.barCol}>
              <View style={[styles.barFill, { height: Math.max(a.reviews ? 4 : 2, (80 * a.reviews) / max) }]} />
              <Text style={styles.barLabel}>{a.date.slice(8)}</Text>
            </View>
          ))}
        </View>
      </Card>

      <ActionSheet
        visible={confirmDelete}
        title={`Delete "${deck.name}"?`}
        body={<Body>Keep its cards (they move to your course deck) or delete them with their review history. This cannot be undone.</Body>}
        actions={[
          { label: "Delete deck, keep cards", onPress: () => void remove(false), variant: "secondary" },
          { label: "Delete deck and its cards", onPress: () => void remove(true), variant: "primary" },
        ]}
        onClose={() => setConfirmDelete(false)}
      />
    </Screen>
  );
}

function EditDeck({ stats, onDone }: { stats: DeckStats; onDone: () => void }) {
  const [name, setName] = useState(stats.deck.name);
  const [description, setDescription] = useState(stats.deck.description);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    try {
      await updateDeck(stats.deck.id, { name: name.trim(), description: description.trim() });
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Card style={{ gap: 10 }}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Description" value={description} onChangeText={setDescription} maxLength={300} />
      <ErrorMessage message={error} />
      <View style={styles.actions}>
        <Button title="Save" onPress={save} disabled={!name.trim()} />
        <Button title="Cancel" variant="secondary" onPress={onDone} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 20, flexWrap: "wrap" },
  ring: { fontFamily: fonts.bold, fontSize: 22, color: palette.ink },
  actions: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  value: { fontFamily: fonts.bold, fontSize: 26, color: palette.ink },
  chart: { flexDirection: "row", alignItems: "flex-end", gap: 6, height: 104 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 4 },
  barFill: { width: "70%", borderRadius: 4, backgroundColor: palette.rose },
  barLabel: { fontFamily: fonts.medium, fontSize: 10, color: palette.muted },
});
