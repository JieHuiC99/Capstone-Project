import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Body, Button, CenteredLoading, colors, ErrorMessage, Screen, Title } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import {
  cachedQueue,
  cacheQueue,
  isOffline,
  newRating,
  queueRating,
  syncPending,
} from "@/lib/offline";
import {
  describeNextDue,
  getDueQueue,
  RATINGS,
  submitReview,
  type Rating,
  type ReviewCard,
} from "@/lib/reviews";

/** FR-FSRS-01/02: review due flashcards and rate each one. */
export default function ReviewScreen() {
  const [queue, setQueue] = useState<ReviewCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [lastNextDue, setLastNextDue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const shownAt = useRef(Date.now());

  const load = useCallback(async () => {
    setError(null);
    try {
      await syncPending(); // send ratings made offline before fetching the queue
      const data = await getDueQueue();
      void cacheQueue(data.cards);
      setOffline(false);
      setQueue(data.cards);
    } catch (e) {
      if (!isOffline(e)) {
        setError(errorMessage(e));
        return;
      }
      // FR-FSRS-05: no connection, so review the cards cached last time.
      setOffline(true);
      setQueue(await cachedQueue());
    }
    setIndex(0);
    setRevealed(false);
    shownAt.current = Date.now();
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function rate(rating: Rating) {
    if (!queue) return;
    const card = queue[index];
    setBusy(true);
    setError(null);
    // Time from showing the card to answering: stored for evaluation (review_duration_ms).
    const pending = newRating(card.id, rating, Date.now() - shownAt.current);
    try {
      // Always try the server first, so the app notices when the connection is back.
      const result = await submitReview(card.id, rating, pending.durationMs, {
        clientReviewId: pending.clientReviewId,
        reviewedAt: pending.reviewedAt,
      });
      setLastNextDue(result.next_due);
      if (offline) {
        setOffline(false);
        void syncPending().catch(() => undefined); // send ratings queued while offline
      }
    } catch (e) {
      if (!isOffline(e)) {
        setError(errorMessage(e));
        setBusy(false);
        return;
      }
      // Saved on the phone; sent automatically when the connection returns.
      await queueRating(pending);
      setOffline(true);
      setLastNextDue(null);
    }
    setReviewed((n) => n + 1);
    setIndex((i) => i + 1);
    setRevealed(false);
    shownAt.current = Date.now();
    setBusy(false);
  }

  if (!queue) {
    return error ? (
      <Screen>
        <ErrorMessage message={error} />
        <Button title="Try again" onPress={load} />
      </Screen>
    ) : (
      <CenteredLoading />
    );
  }

  const card = queue[index];
  if (!card) {
    return (
      <Screen>
        <Title>{reviewed > 0 ? "Session complete" : "Nothing due right now"}</Title>
        <Body>
          {reviewed > 0
            ? `You reviewed ${reviewed} card${reviewed === 1 ? "" : "s"}. FSRS has scheduled each one for when you are about to forget it.`
            : "Come back later: cards appear when FSRS predicts you are about to forget them."}
        </Body>
        <Button title="Check for more cards" variant="secondary" onPress={load} />
        <Button title="Back to home" onPress={() => router.navigate("/")} />
      </Screen>
    );
  }

  return (
    <Screen>
      {offline ? (
        <Text style={styles.offline}>
          Offline: ratings are saved on this phone and sent when you reconnect.
        </Text>
      ) : null}
      <Text style={styles.progress}>
        Card {index + 1} of {queue.length}
        {lastNextDue ? ` · last card due again ${describeNextDue(lastNextDue)}` : ""}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityHint="Shows the reading and meaning"
        onPress={() => setRevealed(true)}
        style={styles.card}
      >
        <Text style={styles.expression}>{card.expression}</Text>
        {revealed ? (
          <View style={styles.answer}>
            <Text style={styles.reading}>{card.reading}</Text>
            <Text style={styles.meaning}>{card.meaning}</Text>
          </View>
        ) : (
          <Text style={styles.hint}>Tap to reveal</Text>
        )}
      </Pressable>

      <ErrorMessage message={error} />

      {revealed ? (
        <View style={styles.ratings}>
          {RATINGS.map((r) => (
            <View key={r.value} style={styles.rating}>
              <Button
                title={r.label}
                variant={r.value === 3 ? "primary" : "secondary"}
                onPress={() => void rate(r.value)}
                disabled={busy}
              />
            </View>
          ))}
        </View>
      ) : (
        <Body>How well do you remember it? Think of the reading and meaning, then tap the card.</Body>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  progress: { color: colors.muted, fontSize: 14 },
  offline: { color: "#B54708", fontSize: 14, fontWeight: "600" },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 220,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
  },
  expression: { fontSize: 44, fontWeight: "600", color: colors.text },
  hint: { color: colors.muted, fontSize: 15 },
  answer: { alignItems: "center", gap: 6 },
  reading: { fontSize: 24, color: colors.text },
  meaning: { fontSize: 18, color: colors.muted, textAlign: "center" },
  ratings: { flexDirection: "row", gap: 8 },
  rating: { flex: 1 },
});
