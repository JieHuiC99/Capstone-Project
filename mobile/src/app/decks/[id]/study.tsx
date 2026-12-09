import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, ErrorMessage, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import {
  completionKind,
  getSession,
  sessionProgress,
  type DeckCard,
  type DeckCounts,
  type SessionResult,
} from "@/lib/decks";
import { newRating, rateOrQueue, syncPending } from "@/lib/offline";
import { formatInterval, RATINGS, requeue, type Rating } from "@/lib/reviews";
import { speakLearning } from "@/lib/speech";
import { fonts, palette, shadows, type } from "@/theme";

const BUTTON: Record<Rating, { bg: string; fg: string }> = {
  1: { bg: palette.dangerSoft, fg: palette.danger },
  2: { bg: palette.warnSoft, fg: palette.warn },
  3: { bg: palette.successSoft, fg: palette.success },
  4: { bg: palette.turquoiseSoft, fg: palette.turquoiseDeep },
};

type Ending = { kind: "more" | "done-today" | "deck-complete"; counts: DeckCounts };

/**
 * FR-FSRS-16: a focused, Anki-style study session for one deck. Question → Show answer →
 * Again / Hard / Good / Easy. The header counts down: completed, left, position and a bar.
 * Learning cards rated Again or Hard come back later in the same session (learn-ahead).
 */
export default function StudyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const deckId = Number(id);
  const [deckName, setDeckName] = useState("");
  const [queue, setQueue] = useState<DeckCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SessionResult>({ reviewed: 0, again: 0, correct: 0, seconds: 0 });
  const [ending, setEnding] = useState<Ending | null>(null);
  const [queued, setQueued] = useState(false);
  const started = useRef(Date.now());
  const shownAt = useRef(Date.now());

  const start = useCallback(() => {
    setError(null);
    setEnding(null);
    setQueue(null);
    // Send ratings queued earlier first, so the session's counts include them (FR-FSRS-05).
    syncPending()
      .catch(() => undefined)
      .then(() => getSession(deckId))
      .then((s) => {
        setDeckName(s.deck.name);
        setQueue(s.cards);
        setIndex(0);
        setDone(0);
        setRevealed(false);
        started.current = Date.now();
        shownAt.current = Date.now();
        setResult({ reviewed: 0, again: 0, correct: 0, seconds: 0 });
        if (s.cards.length === 0) {
          setEnding({ kind: completionKind(s.deck.counts, s.new_left_today), counts: s.deck.counts });
        }
      })
      .catch((e) => setError(errorMessage(e)));
  }, [deckId]);
  useEffect(start, [start]);

  const card = queue && index < queue.length ? queue[index] : null;

  const finish = useCallback(async () => {
    try {
      const next = await getSession(deckId);
      setEnding({
        kind: next.cards.length > 0 ? "more" : completionKind(next.deck.counts, next.new_left_today),
        counts: next.deck.counts,
      });
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [deckId]);

  const rate = useCallback(
    async (rating: Rating) => {
      if (!queue || !card || busy || !revealed) return; // no double ratings
      setBusy(true);
      setError(null);
      try {
        // FR-FSRS-05: the same client id and offline queue as the Review screen. A queued rating
        // has no updated card yet, so a learning card cannot come back in this session.
        const sent = await rateOrQueue(newRating(card.id, rating, Date.now() - shownAt.current));
        if (sent.status === "sent" && queued) void syncPending().catch(() => undefined); // back online
        setQueued(sent.status === "queued");
        const nextQueue = sent.status === "sent" ? requeue(queue, index, { ...card, ...sent.result.card }) : queue;
        const comesBack = nextQueue.length > queue.length;
        setResult((r) => ({
          reviewed: r.reviewed + 1,
          again: r.again + (rating === 1 ? 1 : 0),
          correct: r.correct + (rating > 1 ? 1 : 0),
          seconds: Math.round((Date.now() - started.current) / 1000),
        }));
        if (!comesBack) setDone((d) => d + 1);
        setQueue(nextQueue);
        setRevealed(false);
        shownAt.current = Date.now();
        if (index + 1 >= nextQueue.length) {
          setIndex(nextQueue.length);
          await finish();
        } else {
          setIndex(index + 1);
        }
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setBusy(false);
      }
    },
    [queue, card, busy, revealed, index, finish, queued],
  );

  // Web: Space shows the answer, 1-4 rate it (Anki's keys).
  useEffect(() => {
    if (Platform.OS !== "web" || !card) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;
      if (e.key === " " && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && ["1", "2", "3", "4"].includes(e.key)) {
        void rate(Number(e.key) as Rating);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, revealed, rate]);

  if (error && !queue) {
    return (
      <Screen>
        <ErrorMessage message={error} onRetry={start} />
      </Screen>
    );
  }
  if (!queue) return <CenteredLoading label="Preparing your session…" />;

  if (ending || !card) {
    return <Completion deckId={deckId} result={result} ending={ending} onContinue={start} />;
  }

  const left = queue.length - index;
  const progress = sessionProgress(done, left);
  return (
    <Screen>
      <Stack.Screen options={{ title: deckName || "Study" }} />
      <View style={styles.progressHead} accessibilityLabel={`${progress.done} of ${progress.total} completed, ${progress.left} left`}>
        <Text style={styles.progressText}>
          {progress.done} / {progress.total} completed
        </Text>
        <Text style={styles.progressText}>{progress.left} left · {progress.percent}%</Text>
      </View>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${progress.percent}%` }]} />
      </View>
      <Text style={type.micro}>
        Card {progress.position} of {progress.total}
        {card.last_review ? "" : " · new"}
      </Text>

      <FadeUp key={`${card.id}-${index}`}>
        <Card style={styles.card}>
          <Text style={styles.front} accessibilityRole="header">
            {card.expression}
          </Text>
          {revealed ? (
            <View style={styles.answer}>
              <View style={styles.divider} />
              {card.reading && card.reading !== card.expression ? <Text style={styles.reading}>{card.reading}</Text> : null}
              <Text style={styles.back}>{card.meaning}</Text>
              {card.notes ? <Text style={styles.notes}>{card.notes}</Text> : null}
              {card.example ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Example: ${card.example}. Tap to listen.`}
                  onPress={() => void speakLearning(card.example!)}
                  style={styles.example}
                >
                  <Text style={styles.exampleText}>
                    <Ionicons name="volume-medium-outline" size={15} color={palette.turquoiseDeep} /> {card.example}
                  </Text>
                  {card.example_en ? <Text style={styles.exampleEn}>{card.example_en}</Text> : null}
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" onPress={() => void speakLearning(card.reading || card.expression)} style={styles.listen}>
                <Ionicons name="volume-high" size={16} color={palette.roseDeep} />
                <Text style={styles.listenText}>Listen</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={type.micro}>Think of the answer, then show it.</Text>
          )}
        </Card>
      </FadeUp>

      <ErrorMessage message={error} />
      {queued ? (
        <Text style={styles.queued}>Can&apos;t reach the server: ratings are saved on this device and sent when it is back.</Text>
      ) : null}
      {revealed ? (
        <View style={styles.ratings}>
          {RATINGS.map((r) => (
            <Pressable
              key={r.value}
              accessibilityRole="button"
              accessibilityLabel={`${r.label}${card.preview?.[String(r.value) as "1"] ? `, next in ${formatInterval(card.preview[String(r.value) as "1"])}` : ""}`}
              disabled={busy}
              onPress={() => void rate(r.value)}
              style={[styles.rating, { backgroundColor: BUTTON[r.value].bg }, busy && styles.dim]}
            >
              <Text style={[styles.ratingLabel, { color: BUTTON[r.value].fg }]}>{r.label}</Text>
              {card.preview?.[String(r.value) as "1"] ? (
                <Text style={styles.ratingNext}>{formatInterval(card.preview[String(r.value) as "1"])}</Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : (
        <Button title="Show answer" onPress={() => setRevealed(true)} />
      )}
      {Platform.OS === "web" ? (
        <Text style={[type.micro, { textAlign: "center" }]}>Keys: Space shows the answer, 1–4 rate it.</Text>
      ) : null}
    </Screen>
  );
}

function Completion({
  deckId,
  result,
  ending,
  onContinue,
}: {
  deckId: number;
  result: SessionResult;
  ending: Ending | null;
  onContinue: () => void;
}) {
  const minutes = Math.floor(result.seconds / 60);
  const seconds = result.seconds % 60;
  const kind = ending?.kind ?? "done-today";
  const headline =
    kind === "deck-complete"
      ? "Every card in this deck is learnt"
      : kind === "more"
        ? "Session finished"
        : "Nothing more due today";
  const line =
    kind === "deck-complete"
      ? "All cards have reached review. FSRS will bring each one back just before you would forget it."
      : kind === "more"
        ? "More cards are waiting: keep going, or come back later."
        : `You're done for today.${ending && ending.counts.due_today ? ` ${ending.counts.due_today} card${ending.counts.due_today === 1 ? "" : "s"} come back later today.` : " New cards unlock tomorrow."}`;
  return (
    <Screen>
      <FadeUp style={{ alignItems: "center", gap: 10 }}>
        <Lotl emotion={result.reviewed ? "proud" : "sleepy"} size="md" decorative />
        <Text style={[type.h1, { textAlign: "center" }]}>{headline}</Text>
        <Body>{line}</Body>
      </FadeUp>
      <View style={styles.summary}>
        <Summary label="Reviewed" value={String(result.reviewed)} />
        <Summary label="Remembered" value={String(result.correct)} color={palette.success} />
        <Summary label="Again" value={String(result.again)} color={palette.danger} />
        <Summary label="Time" value={`${minutes}:${String(seconds).padStart(2, "0")}`} />
      </View>
      {ending ? (
        <Text style={[type.micro, { textAlign: "center" }]}>
          Left in this deck: {ending.counts.due_now} due now, {ending.counts.new} new, {ending.counts.due_today} due later today
        </Text>
      ) : null}
      <View style={styles.endActions}>
        {kind === "more" ? <Button title="Continue studying" icon="play" onPress={onContinue} /> : null}
        <Button title="Back to the deck" variant="secondary" onPress={() => router.replace(`/decks/${deckId}` as Href)} />
      </View>
    </Screen>
  );
}

function Summary({ label, value, color = palette.ink }: { label: string; value: string; color?: string }) {
  return (
    <Card style={styles.summaryTile}>
      <Text style={[styles.summaryValue, { color }]}>{value}</Text>
      <Text style={type.micro}>{label}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  progressHead: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  progressText: { fontFamily: fonts.bold, fontSize: 14, color: palette.ink },
  bar: { height: 10, borderRadius: 5, backgroundColor: palette.roseSoft, overflow: "hidden" },
  barFill: { height: 10, borderRadius: 5, backgroundColor: palette.rose },
  card: { alignItems: "center", gap: 12, paddingVertical: 36, minHeight: 280, justifyContent: "center", ...shadows.lift },
  front: { fontFamily: fonts.bold, fontSize: 40, color: palette.ink, textAlign: "center" },
  answer: { alignItems: "center", gap: 8, alignSelf: "stretch" },
  divider: { height: 1, alignSelf: "stretch", backgroundColor: palette.line, marginVertical: 6 },
  reading: { fontFamily: fonts.bold, fontSize: 22, color: palette.roseDeep },
  back: { fontFamily: fonts.semibold, fontSize: 20, color: palette.ink, textAlign: "center" },
  notes: { fontFamily: fonts.medium, fontSize: 14, color: palette.muted, textAlign: "center" },
  example: { alignSelf: "stretch", backgroundColor: palette.turquoiseSoft, borderRadius: 12, padding: 12, gap: 2 },
  exampleText: { fontFamily: fonts.semibold, fontSize: 16, color: palette.ink, textAlign: "center" },
  exampleEn: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted, textAlign: "center" },
  listen: { flexDirection: "row", alignItems: "center", gap: 6, padding: 6 },
  listenText: { fontFamily: fonts.bold, color: palette.roseDeep },
  ratings: { flexDirection: "row", gap: 8 },
  rating: { flex: 1, alignItems: "center", paddingVertical: 12, borderRadius: 14, gap: 2, cursor: "pointer" },
  ratingLabel: { fontFamily: fonts.bold, fontSize: 15 },
  ratingNext: { fontFamily: fonts.medium, fontSize: 12, color: palette.muted },
  dim: { opacity: 0.5 },
  queued: { color: palette.warn, fontSize: 14, fontFamily: fonts.semibold },
  summary: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  summaryTile: { flex: 1, minWidth: 120, alignItems: "center", gap: 2 },
  summaryValue: { fontFamily: fonts.bold, fontSize: 28 },
  endActions: { flexDirection: "row", gap: 10, flexWrap: "wrap", justifyContent: "center" },
});
