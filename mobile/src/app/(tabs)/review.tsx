import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { Lotl } from "@/components/lotl";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { JapaneseVoiceNotice, VoiceNotice } from "@/components/voice-notice";
import { AnimatedBar, Confetti, FadeUp, PressableScale } from "@/components/motion";
import {
  Body,
  Button,
  CenteredLoading,
  EmptyState,
  ErrorMessage,
  Screen,
  Title,
} from "@/components/ui";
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
import { speakJapanese, speakLearning } from "@/lib/speech";
import { fonts, palette, radius, shadows, type } from "@/theme";

/** FR-FSRS-01/02: review due flashcards and rate each one. */
export default function ReviewScreen() {
  const [queue, setQueue] = useState<ReviewCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [lastNextDue, setLastNextDue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Lotl's reaction to the last rating: oops after Again, proud after 3 Good/Easy in a row.
  const [lastRating, setLastRating] = useState<Rating | null>(null);
  const [run, setRun] = useState(0);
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
    setReviewed(0);
    setLastRating(null);
    setRun(0);
    shownAt.current = Date.now();
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // The tab stays mounted while the learner is elsewhere: restart the answer timer on return.
  useFocusEffect(
    useCallback(() => {
      shownAt.current = Date.now();
    }, []),
  );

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
    setLastRating(rating);
    setRun((n) => (rating >= 3 ? n + 1 : 0));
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
      <CenteredLoading label="Fetching your cards…" />
    );
  }

  const card = queue[index];
  if (!card) {
    if (reviewed === 0) {
      return (
        <Screen>
          <EmptyState
            title="Nothing due right now"
            body="Come back later: cards appear when FSRS predicts you are about to forget them."
          >
            <Button title="Check for more cards" variant="secondary" onPress={load} />
          </EmptyState>
        </Screen>
      );
    }
    return (
      <View style={{ flex: 1 }}>
        <Screen>
          <FadeUp style={styles.done}>
            <Lotl emotion="excited" size="lg" decorative />
            <Title>Session complete!</Title>
            <Body>
              {`You reviewed ${reviewed} card${reviewed === 1 ? "" : "s"}. FSRS has scheduled each one for just before you would forget it.`}
            </Body>
          </FadeUp>
          <FadeUp index={1} style={{ gap: 12 }}>
            <Button title="Back to home" onPress={() => router.navigate("/")} />
            <Button title="Check for more cards" variant="secondary" onPress={load} />
          </FadeUp>
        </Screen>
        <Confetti />
      </View>
    );
  }

  return (
    <Screen>
      {offline ? (
        <Text style={styles.offline}>
          Offline: ratings are saved on this phone and sent when you reconnect.
        </Text>
      ) : null}
      <View style={{ gap: 8 }}>
        <View style={styles.progressRow}>
          <Text style={styles.progress}>
            Card {index + 1} of {queue.length}
          </Text>
          {lastNextDue ? (
            <Text style={styles.progress}>last card due {describeNextDue(lastNextDue)}</Text>
          ) : null}
        </View>
        <AnimatedBar value={index / queue.length} height={8} />
      </View>

      {lastRating === 1 ? (
        <Lotl emotion="oops" size="sm" say={LOTL_LINES.wrong} decorative style={styles.lotl} />
      ) : run >= 3 ? (
        <Lotl emotion="proud" size="sm" say={LOTL_LINES.onARoll} decorative style={styles.lotl} />
      ) : null}

      {card.kana ? <JapaneseVoiceNotice /> : <VoiceNotice />}

      <FlipCard key={card.id} card={card} revealed={revealed} onReveal={() => setRevealed(true)} />

      <ErrorMessage message={error} />

      {revealed ? (
        <FadeUp style={styles.ratings}>
          {RATINGS.map((r) => (
            <View key={r.value} style={{ flex: 1 }}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={r.label}
                disabled={busy}
                onPress={() => void rate(r.value)}
                style={[
                  styles.rating,
                  { backgroundColor: RATING_COLORS[r.value].bg },
                  busy && { opacity: 0.5 },
                ]}
              >
                <Text style={[styles.ratingText, { color: RATING_COLORS[r.value].fg }]}>{r.label}</Text>
              </PressableScale>
            </View>
          ))}
        </FadeUp>
      ) : (
        <Body>How well do you remember it? Think of the reading and meaning, then tap the card.</Body>
      )}
    </Screen>
  );
}

const RATING_COLORS: Record<Rating, { bg: string; fg: string }> = {
  1: { bg: palette.dangerSoft, fg: palette.danger },
  2: { bg: palette.warnSoft, fg: palette.warn },
  3: { bg: palette.rose, fg: "#FFFFFF" },
  4: { bg: palette.turquoiseSoft, fg: palette.turquoiseDeep },
};

/** The flashcard: tap to flip (3D rotate) from the prompt to the answer. */
function FlipCard({
  card,
  revealed,
  onReveal,
}: {
  card: ReviewCard;
  revealed: boolean;
  onReveal: () => void;
}) {
  const reduced = useReducedMotion();
  const flip = useSharedValue(0);
  useEffect(() => {
    flip.value = reduced ? (revealed ? 1 : 0) : withTiming(revealed ? 1 : 0, { duration: 450 });
  }, [revealed, reduced, flip]);
  const front = useAnimatedStyle(() => ({
    opacity: flip.value < 0.5 ? 1 : 0,
    transform: [{ perspective: 900 }, { rotateY: `${interpolate(flip.value, [0, 1], [0, 180])}deg` }],
  }));
  const back = useAnimatedStyle(() => ({
    opacity: flip.value >= 0.5 ? 1 : 0,
    transform: [{ perspective: 900 }, { rotateY: `${interpolate(flip.value, [0, 1], [-180, 0])}deg` }],
  }));
  const kana = card.kana;
  const mistake = card.mistake;
  // A mistake card says the corrected sentence; a kana card its example word.
  const say = mistake ? card.reading : (kana?.example?.word ?? card.expression);
  const meaning = kana
    ? kana.example
      ? `${kana.example.word}: ${kana.example.meaning}`
      : `${kana.script} · ${kana.group === "yoon" ? "combination" : kana.group}`
    : card.meaning;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={revealed ? undefined : "Shows the reading and meaning"}
      onPress={onReveal}
      disabled={revealed}
      style={styles.cardArea}
    >
      <Animated.View
        style={[styles.card, shadows.lift, front]}
        pointerEvents={revealed ? "none" : "auto"}
      >
        <Text style={styles.kindTag}>{mistake ? "Fix the sentence" : kana ? kana.script : card.level}</Text>
        {mistake ? (
          <Text style={styles.sentence}>
            {card.expression.slice(0, mistake.start)}
            <Text style={styles.wrongPart}>{card.expression.slice(mistake.start, mistake.end)}</Text>
            {card.expression.slice(mistake.end)}
          </Text>
        ) : (
          <Text style={[styles.expression, kana ? styles.kanaFace : null]}>{card.expression}</Text>
        )}
        <Text style={styles.hint}>
          {mistake ? "From your own message. What should it be? Tap to check." : "Tap to reveal"}
        </Text>
      </Animated.View>
      <Animated.View
        style={[styles.card, styles.cardBack, shadows.lift, back]}
        pointerEvents={revealed ? "auto" : "none"}
      >
        {mistake ? (
          <View style={styles.answer}>
            <Text style={styles.sentence}>
              {card.reading.slice(0, mistake.start)}
              <Text style={styles.fixedPart}>{mistake.fix}</Text>
              {card.reading.slice(mistake.start + mistake.fix.length)}
            </Text>
            <Text style={styles.meaning}>{card.meaning}</Text>
          </View>
        ) : (
          <>
            <Text style={styles.expression}>{card.expression}</Text>
            <View style={styles.answer}>
              <Text style={styles.reading}>{kana ? kana.romaji : card.reading}</Text>
              <Text style={styles.meaning}>{meaning}</Text>
            </View>
          </>
        )}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Listen"
          onPress={() => void (kana ? speakJapanese(say) : speakLearning(say))}
          style={styles.listen}
        >
          <Ionicons name="volume-high" size={18} color={palette.roseDeep} />
          <Text style={styles.listenText}>Listen</Text>
        </PressableScale>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lotl: { alignSelf: "flex-start" },
  done: { alignItems: "center", gap: 10, paddingTop: 24 },
  progressRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  progress: { ...type.micro },
  offline: { color: palette.warn, fontSize: 14, fontFamily: fonts.semibold },
  cardArea: { minHeight: 270 },
  card: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    minHeight: 260,
    backgroundColor: palette.paper,
    borderRadius: radius.panel,
    borderWidth: 1,
    borderColor: palette.line,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 14,
    backfaceVisibility: "hidden",
  },
  cardBack: { backgroundColor: palette.wash, borderColor: palette.roseSoft },
  kindTag: { ...type.eyebrow, color: palette.turquoiseDeep },
  expression: { fontSize: 44, fontWeight: "700", color: palette.ink, textAlign: "center" },
  kanaFace: { fontSize: 76 },
  sentence: { fontSize: 26, lineHeight: 36, fontWeight: "700", color: palette.ink, textAlign: "center" },
  wrongPart: { color: palette.danger, textDecorationLine: "underline" },
  fixedPart: { color: palette.success, textDecorationLine: "underline" },
  hint: { ...type.micro },
  answer: { alignItems: "center", gap: 6 },
  reading: { fontSize: 24, fontFamily: fonts.bold, color: palette.roseDeep },
  meaning: { ...type.body, fontSize: 17, textAlign: "center" },
  listen: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: palette.roseSoft,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  listenText: { fontFamily: fonts.bold, color: palette.roseDeep, fontSize: 14 },
  ratings: { flexDirection: "row", gap: 8 },
  rating: { borderRadius: 16, paddingVertical: 15, alignItems: "center" },
  ratingText: { fontFamily: fonts.bold, fontSize: 15 },
});
