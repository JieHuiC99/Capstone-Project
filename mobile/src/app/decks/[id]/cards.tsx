import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ActionSheet } from "@/components/action-sheet";
import { Body, Button, Card, Chip, EmptyState, ErrorMessage, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { deckCards, deleteCard, editCard, listDecks, type Deck, type DeckCard } from "@/lib/decks";
import { fonts, palette, type } from "@/theme";

const STATES = [
  { value: "", label: "All" },
  { value: "new", label: "New" },
  { value: "learning", label: "Learning" },
  { value: "review", label: "Review" },
];

const STATE_LABEL: Record<number, string> = { 1: "Learning", 2: "Review", 3: "Relearning" };

/** FR-FSRS-15: browse a deck's cards: search, filter by state or tag, edit, move, delete. */
export default function DeckCardsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const deckId = Number(id);
  const [cards, setCards] = useState<DeckCard[] | null>(null);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [tag, setTag] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DeckCard | null>(null);
  const [moving, setMoving] = useState(false);

  const load = useCallback(() => {
    deckCards(deckId, { q: q.trim(), state, tag })
      .then(setCards)
      .catch((e) => setError(errorMessage(e)));
  }, [deckId, q, state, tag]);
  useFocusEffect(load);
  useEffect(() => {
    const timer = setTimeout(load, 250); // search as you type
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    listDecks().then(setDecks).catch(() => setDecks([]));
  }, []);

  const deckName = decks.find((d) => d.id === deckId)?.name ?? "Cards";
  const tags = [...new Set((cards ?? []).flatMap((c) => c.tags ?? []))].filter((t) => !t.startsWith("import:")).slice(0, 12);

  async function act(task: () => Promise<unknown>) {
    setSelected(null);
    setMoving(false);
    try {
      await task();
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen wide>
      <Stack.Screen options={{ title: deckName }} />
      <View style={styles.head}>
        <Text style={[type.h1, { flex: 1 }]}>{deckName}</Text>
        <Button title="Add card" icon="add" onPress={() => router.push(`/decks/card?deck=${deckId}` as Href)} />
      </View>
      <Field label="Search" value={q} onChangeText={setQ} placeholder="Word, reading or meaning" autoCapitalize="none" />
      <View style={styles.chips}>
        {STATES.map((s) => (
          <Chip key={s.value} label={s.label} selected={state === s.value} onPress={() => setState(s.value)} />
        ))}
        {tags.map((t) => (
          <Chip key={t} label={`#${t}`} tone="turquoise" selected={tag === t} onPress={() => setTag(tag === t ? "" : t)} />
        ))}
      </View>
      <ErrorMessage message={error} onRetry={cards ? undefined : () => { setError(null); load(); }} />
      {cards && cards.length === 0 ? (
        <EmptyState title="No cards here yet" body={q || state || tag ? "Nothing matches these filters." : "Add your first card to this deck."} />
      ) : null}
      {(cards ?? []).map((c) => (
        <Pressable
          key={c.id}
          accessibilityRole="button"
          accessibilityLabel={`${c.expression}: ${c.meaning}`}
          onPress={() => setSelected(c)}
          style={({ hovered }: { hovered?: boolean }) => [styles.rowWrap, hovered && styles.hover]}
        >
          <Card style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.front} numberOfLines={1}>
                {c.expression}
                {c.reading && c.reading !== c.expression ? <Text style={styles.reading}>  {c.reading}</Text> : null}
              </Text>
              <Text style={type.micro} numberOfLines={1}>
                {c.meaning}
              </Text>
            </View>
            <Text style={styles.state}>{c.last_review ? STATE_LABEL[c.state] : "New"}</Text>
            <Ionicons name="ellipsis-horizontal" size={18} color={palette.muted} />
          </Card>
        </Pressable>
      ))}

      <ActionSheet
        visible={selected !== null && !moving}
        title={selected?.expression ?? ""}
        body={
          selected ? (
            <View style={{ gap: 4 }}>
              <Body>{selected.meaning}</Body>
              {selected.notes ? <Text style={type.micro}>{selected.notes}</Text> : null}
              {selected.example ? <Text style={type.micro}>{selected.example}</Text> : null}
            </View>
          ) : undefined
        }
        actions={
          selected
            ? [
                ...(selected.own
                  ? [{ label: "Edit card", icon: "create-outline", onPress: () => { const card = selected; setSelected(null); router.push(`/decks/card?card=${card.id}&deck=${deckId}` as Href); } }]
                  : []),
                { label: "Move to another deck", icon: "swap-horizontal", variant: "secondary" as const, onPress: () => setMoving(true) },
                { label: "Delete card", icon: "trash-outline", variant: "secondary" as const, onPress: () => void act(() => deleteCard(selected.id)) },
              ]
            : []
        }
        onClose={() => setSelected(null)}
      />
      <ActionSheet
        visible={moving && selected !== null}
        title="Move to"
        actions={decks
          .filter((d) => d.id !== deckId)
          .map((d) => ({ label: d.name, variant: "secondary" as const, onPress: () => void act(() => editCard(selected!.id, { deck: d.id })) }))}
        onClose={() => {
          setMoving(false);
          setSelected(null);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  rowWrap: { borderRadius: 22, cursor: "pointer" },
  hover: { opacity: 0.85 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  front: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
  reading: { fontFamily: fonts.medium, fontSize: 14, color: palette.roseDeep },
  state: { fontFamily: fonts.bold, fontSize: 12, color: palette.turquoiseDeep },
});
