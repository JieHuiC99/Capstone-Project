import { Redirect, router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { DeckTile } from "@/components/deck-tile";
import { FadeUp } from "@/components/motion";
import { Button, CenteredLoading, Chip, EmptyState, ErrorMessage, Grid, HeroBand, PageHeader, Screen } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { errorMessage } from "@/lib/api";
import { listDecks, type Deck } from "@/lib/decks";
import { dueTotal } from "@/lib/deck-picker";
import { cacheQueue, syncPending } from "@/lib/offline";
import { getDueQueue } from "@/lib/reviews";
import { fonts, palette, type } from "@/theme";

/**
 * Review (FR-FSRS-01, Phase 6): opens on a picker of the course deck and the learner's own decks,
 * each with its due count and a Study button, plus "Study all due" for everything at once. Every
 * way of studying runs on the same Anki-style study screen (components/study-session.tsx).
 */
export default function ReviewScreen() {
  // Older links open a custom session here (/review?custom=tag&tag=mistake): send them to Study.
  const params = useLocalSearchParams<Record<string, string>>();
  if (params.custom) {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => typeof v === "string" && v) as [string, string][]);
    return <Redirect href={`/study?${query}` as Href} />;
  }
  return <DeckPicker />;
}

function DeckPicker() {
  const { wide, columns } = useLayout();
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [queueDue, setQueueDue] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    // Ratings made offline are sent first, so the counts below are up to date.
    // The headline number is what "Study all due" will serve: the due queue, the same count Home
    // shows (it includes today's new cards). If it cannot be had, the decks' own due counts stand in.
    syncPending()
      .catch(() => undefined)
      .then(() =>
        Promise.all([
          listDecks(),
          getDueQueue()
            .then((queue) => {
              void cacheQueue(queue.cards); // for offline review (FR-FSRS-05)
              return queue.due_count;
            })
            .catch(() => null),
        ]),
      )
      .then(([list, count]) => {
        setDecks(list);
        setQueueDue(count);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useFocusEffect(load);

  if (!decks) {
    return error ? (
      <Screen safeTop>
        <ErrorMessage message={error} onRetry={load} />
        {/* Offline review (FR-FSRS-05): the cards cached on this device can still be studied. */}
        <Button title="Study the cards saved on this device" variant="secondary" onPress={() => router.push("/study" as Href)} />
      </Screen>
    ) : (
      <CenteredLoading label="Loading your decks…" />
    );
  }

  const due = queueDue ?? dueTotal(decks);
  return (
    <Screen wide>
      <PageHeader title="Review" />
      <HeroBand
        eyebrow="Flashcards"
        title={due > 0 ? `${due} card${due === 1 ? "" : "s"} due` : "All caught up"}
        body={
          due > 0
            ? "Study everything that is due at once, or choose a deck below. FSRS brings each card back just before you would forget it."
            : "Nothing is due right now. Study a deck anyway, try custom study, or come back later."
        }
        emotion={due > 0 ? "encouraging" : "happy"}
        action={
          due > 0
            ? { title: "Study all due", icon: "play", onPress: () => router.push("/study" as Href) }
            : { title: "Custom study", icon: "flash-outline", onPress: () => router.push("/custom-study" as Href) }
        }
        testID="review-hero"
      />
      <ErrorMessage message={error} />

      <FadeUp index={1} style={styles.tools}>
        <Chip label="Browse" icon="search-outline" onPress={() => router.push("/cards" as Href)} />
        <Chip label="Options" icon="options-outline" onPress={() => router.push("/deck-options" as Href)} />
        <Chip label="Custom study" icon="flash-outline" tone="turquoise" onPress={() => router.push("/custom-study" as Href)} />
        <Chip label="New deck" icon="add" tone="turquoise" onPress={() => router.push("/decks" as Href)} />
      </FadeUp>

      <Text style={styles.section}>Your decks</Text>
      {decks.length ? (
        <FadeUp index={2}>
          <Grid columns={wide ? Math.min(columns, 3) : 1} gap={16}>
            {decks.map((deck) => (
              <DeckTile key={deck.id} deck={deck} onStudy={() => router.push(`/decks/${deck.id}/study` as Href)} />
            ))}
          </Grid>
        </FadeUp>
      ) : (
        <EmptyState title="No decks yet" body="Your course deck appears once you have started learning. You can also make your own deck." />
      )}
      <View style={{ height: 4 }} />
      <Text style={type.micro}>Tap a deck to see its cards and options. Study starts a session on that deck only.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  section: { fontFamily: fonts.bold, fontSize: 18, color: palette.ink },
});
