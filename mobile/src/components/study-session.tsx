import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { FlipCard } from "@/components/flip-card";
import { Lotl } from "@/components/lotl";
import { AnimatedBar, Confetti, FadeUp, PressableScale } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, Chip, ErrorMessage, Screen } from "@/components/ui";
import { hasSeenStudyIntro, markStudyIntroSeen, StudyIntro } from "@/components/study-intro";
import { VoiceNotice } from "@/components/voice-notice";
import { useLayout } from "@/hooks/use-layout";
import { errorMessage } from "@/lib/api";
import { sessionProgress, type SessionResult } from "@/lib/decks";
import { tap } from "@/lib/haptics";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { newRating, rateOrQueue, syncPending } from "@/lib/offline";
import { reviewKeyAction } from "@/lib/review-keys";
import { describeNextDue, formatInterval, RATINGS, requeue, type Rating, type ReviewCard } from "@/lib/reviews";
import { endingFor, endingText, type Ending, type StudySource } from "@/lib/study-sources";
import { fonts, palette, radius, type } from "@/theme";

const RATING_COLORS: Record<Rating, { bg: string; fg: string }> = {
  1: { bg: palette.dangerSoft, fg: palette.danger },
  2: { bg: palette.warnSoft, fg: palette.warn },
  3: { bg: palette.rose, fg: "#FFFFFF" },
  4: { bg: palette.turquoiseSoft, fg: palette.turquoiseDeep },
};

type Props = {
  source: StudySource;
  /** The ending screen's way out ("Back to the deck", "Back to my decks"). */
  backLabel: string;
  onBack: () => void;
};

/**
 * The one flashcard study screen (Phase 6), used for "Study all due", custom study and every
 * deck. Question → Show answer → Again / Hard / Good / Easy, with the next-review time under each
 * button. Ratings go through `rateOrQueue`, so a rating survives the server being down or waking
 * up (FR-FSRS-05); a learning card rated Again or Hard comes back later in the same session
 * (learn-ahead). Where the cards come from is the `source`; nothing else differs.
 */
export function StudySession({ source, backLabel, onBack }: Props) {
  const { wide } = useLayout();
  const [queue, setQueue] = useState<ReviewCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [banner, setBanner] = useState<string | undefined>();
  const [deckName, setDeckName] = useState<string | undefined>();
  const [isDeck, setIsDeck] = useState(false);
  const [lastNextDue, setLastNextDue] = useState<string | null>(null);
  // Lotl's reaction to the last rating: oops after Again, proud after 3 Good/Easy in a row.
  const [lastRating, setLastRating] = useState<Rating | null>(null);
  const [streak, setStreak] = useState(0);
  const [result, setResult] = useState<SessionResult>({ reviewed: 0, again: 0, correct: 0, seconds: 0 });
  const [ending, setEnding] = useState<Ending | null>(null);
  const [showKeys, setShowKeys] = useState(false);
  // 15 Dec: "how does this work?" before the very first session, and again on request.
  const [showIntro, setShowIntro] = useState(false);
  const started = useRef(Date.now());
  const shownAt = useRef(Date.now());

  const start = useCallback(() => {
    setError(null);
    setEnding(null);
    setQueue(null);
    source
      .load()
      .then(async (batch) => {
        const seenIntro = await hasSeenStudyIntro(); // read before the first card shows: no flash
        setShowIntro(batch.cards.length > 0 && !seenIntro);
        setBanner(batch.banner);
        setOffline(Boolean(batch.offline));
        setDeckName(batch.deck?.name);
        setIsDeck(Boolean(batch.deck));
        setQueue(batch.cards);
        setIndex(0);
        setDone(0);
        setRevealed(false);
        setNotice(null);
        setLastRating(null);
        setStreak(0);
        setLastNextDue(null);
        setResult({ reviewed: 0, again: 0, correct: 0, seconds: 0 });
        started.current = Date.now();
        shownAt.current = Date.now();
        if (batch.cards.length === 0) setEnding(endingFor(batch));
      })
      .catch((e) => setError(errorMessage(e)));
  }, [source]);
  useEffect(start, [start]);

  const card = queue && index < queue.length ? queue[index] : null;

  // Once the queue is used up, ask again: more may be waiting (or the deck may be done).
  const finish = useCallback(async () => {
    try {
      const next = await source.load();
      setOffline(Boolean(next.offline));
      setEnding(endingFor(next));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [source]);

  const queueRef = useRef(queue);
  queueRef.current = queue;
  const indexRef = useRef(index);
  indexRef.current = index;

  /** Save one rating. Returns the queue with the card put back when it is due again soon. */
  async function send(pending: ReturnType<typeof newRating>, rated: ReviewCard): Promise<ReviewCard[] | null> {
    try {
      // Offline, or with the server down, the rating is queued on the device (FR-FSRS-05).
      const sent = await rateOrQueue(pending);
      if (sent.status === "queued") {
        setOffline(true);
        setLastNextDue(null);
        return null;
      }
      setLastNextDue(sent.result.next_due);
      // FR-FSRS-10: the card was forgotten too often and is now suspended as a leech.
      setNotice(sent.result.leech ? "This word keeps slipping, so it was moved to Stuck cards. Find it in Browse." : null);
      if (offline) {
        setOffline(false);
        void syncPending().catch(() => undefined); // send ratings queued while offline
      }
      const current = queueRef.current ?? [];
      const next = requeue(current, indexRef.current, { ...rated, ...sent.result.card });
      if (next.length > current.length) {
        queueRef.current = next;
        setQueue(next);
        setDone((d) => d - 1); // it comes back, so it is not finished yet
        return next;
      }
      return null;
    } catch (e) {
      setError(errorMessage(e)); // rejected for good (e.g. the card was deleted)
      return null;
    }
  }

  async function rate(rating: Rating) {
    if (!queue || !card || busy || !revealed) return; // no double ratings
    tap(rating === 1 ? "light" : "select");
    setError(null);
    // Time from showing the card to answering: stored for evaluation (review_duration_ms).
    const pending = newRating(card.id, rating, Date.now() - shownAt.current);
    setResult((r) => ({
      reviewed: r.reviewed + 1,
      again: r.again + (rating === 1 ? 1 : 0),
      correct: r.correct + (rating > 1 ? 1 : 0),
      seconds: Math.round((Date.now() - started.current) / 1000),
    }));
    setDone((d) => d + 1);
    setLastRating(rating);
    setStreak((n) => (rating >= 3 ? n + 1 : 0));
    setRevealed(false);
    shownAt.current = Date.now();
    if (index + 1 < queue.length) {
      // Show the next card at once; the rating is saved in the background.
      setIndex(index + 1);
      void send(pending, card);
      return;
    }
    // The last card: wait, since it may come back or more cards may be waiting.
    setBusy(true);
    try {
      const grown = await send(pending, card);
      const length = (grown ?? queue).length;
      if (index + 1 >= length) {
        setIndex(length);
        await finish();
      } else {
        setIndex(index + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  // Web keyboard shortcuts (HCI: flexibility and efficiency of use): Space or Enter shows the
  // answer, 1-4 rate it, "?" lists them.
  const keys = useRef({ revealed, busy, hasCard: false, rate });
  keys.current = { revealed, busy, hasCard: !!card, rate };
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const action = reviewKeyAction(e.key, keys.current);
      if (!action) return;
      e.preventDefault();
      if (action.type === "help") setShowKeys((v) => !v);
      else if (action.type === "reveal") setRevealed(true);
      else void keys.current.rate(action.rating);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (error && !queue) {
    return (
      <Screen safeTop>
        <ErrorMessage message={error} onRetry={start} />
      </Screen>
    );
  }
  if (!queue) return <CenteredLoading label="Preparing your session…" />;

  if (ending || !card) {
    return (
      <Completion
        result={result}
        ending={ending ?? { kind: "done-today" }}
        isDeck={isDeck}
        error={error}
        offline={offline}
        title={deckName}
        backLabel={backLabel}
        onBack={onBack}
        onContinue={start}
      />
    );
  }

  if (showIntro) {
    return (
      <StudyIntro
        onStart={() => {
          setShowIntro(false);
          void markStudyIntroSeen();
        }}
      />
    );
  }

  const left = queue.length - index;
  const progress = sessionProgress(done, left);
  return (
    <Screen>
      <Stack.Screen options={{ title: deckName ?? "Study" }} />
      {banner ? (
        <View style={styles.banner}>
          <Text style={[styles.offline, { flex: 1 }]}>{banner}</Text>
          <Chip label="Due cards" icon="arrow-back" onPress={() => router.replace("/study" as Href)} />
        </View>
      ) : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {offline ? (
        <Text style={styles.offline}>Can&apos;t reach the server: ratings are saved on this device and sent when it is back.</Text>
      ) : null}

      <View style={{ gap: 8 }}>
        <View
          style={styles.progressRow}
          accessibilityLabel={`${progress.done} of ${progress.total} completed, ${progress.left} left`}
        >
          <Text style={styles.progress}>
            {progress.done} / {progress.total} completed
          </Text>
          <Text style={styles.progress}>
            {progress.left} left · {progress.percent}%
            {lastNextDue ? ` · last card due ${describeNextDue(lastNextDue)}` : ""}
          </Text>
        </View>
        <AnimatedBar value={progress.percent / 100} height={8} />
        <View style={styles.progressRow}>
          <Text style={type.micro}>
            Card {progress.position} of {progress.total}
            {card.last_review ? "" : " · new"}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => setShowIntro(true)} hitSlop={8} testID="study-how-it-works">
            <Text style={styles.how}>How does this work?</Text>
          </Pressable>
        </View>
      </View>

      {lastRating === 1 ? (
        <Lotl emotion="oops" size="sm" say={LOTL_LINES.wrong} decorative style={styles.lotl} />
      ) : streak >= 3 ? (
        <Lotl emotion="proud" size="sm" say={LOTL_LINES.onARoll} decorative style={styles.lotl} />
      ) : null}

      <VoiceNotice />

      <FlipCard key={`${card.id}-${index}`} card={card} revealed={revealed} onReveal={() => setRevealed(true)} />

      <ErrorMessage message={error} />

      {revealed ? (
        <FadeUp style={styles.ratings}>
          {RATINGS.map((r) => {
            const next = card.preview?.[String(r.value) as "1" | "2" | "3" | "4"];
            return (
              <View key={r.value} style={{ flex: 1 }}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={`${r.label}${next ? `, next in ${formatInterval(next)}` : ""}`}
                  disabled={busy}
                  onPress={() => void rate(r.value)}
                  style={[styles.rating, { backgroundColor: RATING_COLORS[r.value].bg }, busy && { opacity: 0.5 }]}
                >
                  <Text style={[styles.ratingText, { color: RATING_COLORS[r.value].fg }]}>{r.label}</Text>
                  {next ? <Text style={[styles.interval, { color: RATING_COLORS[r.value].fg }]}>{formatInterval(next)}</Text> : null}
                </PressableScale>
              </View>
            );
          })}
        </FadeUp>
      ) : (
        <View style={{ gap: 10 }}>
          <Body>How well do you remember it? Think of the reading and meaning, then show the answer.</Body>
          <Button title="Show answer" onPress={() => setRevealed(true)} />
        </View>
      )}
      {Platform.OS === "web" && wide ? <ShortcutHint open={showKeys} onToggle={() => setShowKeys((v) => !v)} /> : null}
    </Screen>
  );
}

/** Web only: a "?" toggle that lists the keyboard shortcuts. */
function ShortcutHint({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <View style={styles.keysWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Keyboard shortcuts"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={styles.keysToggle}
      >
        <Ionicons name="keypad-outline" size={14} color={palette.muted} />
        <Text style={styles.keysText}>Keyboard shortcuts (?)</Text>
      </Pressable>
      {open ? (
        <View style={styles.keysList}>
          <Text style={styles.keysText}>Space or Enter: show the answer</Text>
          <Text style={styles.keysText}>1 Again · 2 Hard · 3 Good · 4 Easy</Text>
          <Text style={styles.keysText}>?: show or hide this list</Text>
        </View>
      ) : null}
    </View>
  );
}

/** The end of a session: what happened, what is left, and the way on. */
function Completion({
  result,
  ending,
  isDeck,
  error,
  offline,
  title,
  backLabel,
  onBack,
  onContinue,
}: {
  result: SessionResult;
  ending: Ending;
  isDeck: boolean;
  error: string | null;
  offline: boolean;
  title?: string;
  backLabel: string;
  onBack: () => void;
  onContinue: () => void;
}) {
  const minutes = Math.floor(result.seconds / 60);
  const seconds = result.seconds % 60;
  const { headline, line } = endingText(ending, result.reviewed, isDeck);
  const counts = ending.counts;
  return (
    <View style={{ flex: 1 }}>
      <Screen safeTop>
        <Stack.Screen options={{ title: title ?? "Study" }} />
        <FadeUp style={{ alignItems: "center", gap: 10 }}>
          <Lotl emotion={result.reviewed ? "proud" : "sleepy"} size="md" decorative />
          <Text style={[type.h1, { textAlign: "center" }]}>{headline}</Text>
          <Body>{line}</Body>
        </FadeUp>
        {result.reviewed ? (
          <View style={styles.summary}>
            <Summary label="Reviewed" value={String(result.reviewed)} />
            <Summary label="Remembered" value={String(result.correct)} color={palette.success} />
            <Summary label="Again" value={String(result.again)} color={palette.danger} />
            <Summary label="Time" value={`${minutes}:${String(seconds).padStart(2, "0")}`} />
          </View>
        ) : null}
        {counts ? (
          <Text style={[type.micro, { textAlign: "center" }]}>
            Left in this deck: {counts.due_now} due now, {counts.new} new, {counts.due_today} due later today
          </Text>
        ) : null}
        {offline ? (
          <Text style={styles.offline}>Can&apos;t reach the server: your ratings are saved on this device and sent when it is back.</Text>
        ) : null}
        <ErrorMessage message={error} />
        <View style={styles.endActions}>
          {ending.kind === "more" ? <Button title="Continue studying" icon="play" onPress={onContinue} /> : null}
          {ending.kind !== "more" && !result.reviewed && !isDeck ? (
            <Button title="Check for more cards" variant="secondary" onPress={onContinue} />
          ) : null}
          {!isDeck ? (
            <Button title="Custom study" variant="secondary" onPress={() => router.push("/custom-study" as Href)} />
          ) : null}
          <Button title={backLabel} variant="secondary" onPress={onBack} />
        </View>
      </Screen>
      {result.reviewed > 0 && ending.kind !== "more" ? <Confetti /> : null}
    </View>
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
  progressRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 8 },
  progress: { fontFamily: fonts.bold, fontSize: 14, color: palette.ink },
  lotl: { alignSelf: "flex-start" },
  banner: { flexDirection: "row", alignItems: "center", gap: 8 },
  offline: { color: palette.warn, fontSize: 14, fontFamily: fonts.semibold },
  notice: { fontFamily: fonts.semibold, fontSize: 14, color: palette.warn, backgroundColor: palette.warnSoft, padding: 10, borderRadius: 12 },
  ratings: { flexDirection: "row", gap: 8 },
  rating: { borderRadius: 16, paddingVertical: 15, alignItems: "center" },
  ratingText: { fontFamily: fonts.bold, fontSize: 15 },
  interval: { fontFamily: fonts.medium, fontSize: 12, marginTop: 2 },
  how: { fontFamily: fonts.semibold, fontSize: 12, color: palette.rose },
  keysWrap: { alignItems: "center", gap: 6 },
  keysToggle: { flexDirection: "row", alignItems: "center", gap: 6, padding: 6 },
  keysList: {
    gap: 4,
    padding: 12,
    borderRadius: radius.card,
    backgroundColor: palette.paper,
    borderWidth: 1,
    borderColor: palette.line,
  },
  keysText: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted },
  summary: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  summaryTile: { flex: 1, minWidth: 120, alignItems: "center", gap: 2 },
  summaryValue: { fontFamily: fonts.bold, fontSize: 28 },
  endActions: { flexDirection: "row", gap: 10, flexWrap: "wrap", justifyContent: "center" },
});
