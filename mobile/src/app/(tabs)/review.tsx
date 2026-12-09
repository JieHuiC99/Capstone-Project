import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { Lotl } from "@/components/lotl";
import { LOTL_LINES } from "@/lib/lotl-lines";
import { VoiceNotice } from "@/components/voice-notice";
import { AnimatedBar, Confetti, FadeUp, PressableScale } from "@/components/motion";
import {
  Body,
  Button,
  CenteredLoading,
  Chip,
  EmptyState,
  ErrorMessage,
  PageHeader,
  Screen,
  Title,
} from "@/components/ui";
import { customStudy, type CustomMode } from "@/lib/anki";
import { errorMessage } from "@/lib/api";
import {
  cachedQueue,
  cacheQueue,
  isOffline,
  newRating,
  rateOrQueue,
  syncPending,
} from "@/lib/offline";
import {
  describeNextDue,
  formatInterval,
  getDueQueue,
  RATINGS,
  requeue,
  submitReview,
  type Rating,
  type ReviewCard,
} from "@/lib/reviews";
import { tap } from "@/lib/haptics";
import { reviewKeyAction } from "@/lib/review-keys";
import { useLayout } from "@/hooks/use-layout";
import { speakLearning } from "@/lib/speech";
import { fonts, palette, radius, shadows, type } from "@/theme";

/** FR-FSRS-01/02: review due flashcards and rate each one. */
export default function ReviewScreen() {
  // FR-FSRS-11: /review?custom=ahead&days=3 runs a one-off custom study session instead.
  const params = useLocalSearchParams<{ custom?: CustomMode; days?: string; tag?: string }>();
  const custom = params.custom;
  const [notice, setNotice] = useState<string | null>(null);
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
      if (custom) {
        const session = await customStudy(custom, {
          days: params.days ? Number(params.days) : undefined,
          tag: params.tag,
        });
        setOffline(false);
        setQueue(session.cards);
      } else {
        const data = await getDueQueue();
        void cacheQueue(data.cards);
        setOffline(false);
        setQueue(data.cards);
      }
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
    setNotice(null);
    shownAt.current = Date.now();
  }, [custom, params.days, params.tag]);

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
    tap(rating === 1 ? "light" : "select");
    const card = queue[index];
    setBusy(true);
    setError(null);
    // Time from showing the card to answering: stored for evaluation (review_duration_ms).
    const pending = newRating(card.id, rating, Date.now() - shownAt.current);
    try {
      // Always try the server first, so the app notices when the connection is back. Offline,
      // or with the server down or waking up, the rating is queued on the device (FR-FSRS-05).
      const sent = await rateOrQueue(pending);
      if (sent.status === "queued") {
        setOffline(true);
        setLastNextDue(null);
      } else {
        const { result } = sent;
        setLastNextDue(result.next_due);
        // Anki's learn-ahead: Again/Hard/Good on a learning card brings it back in this session.
        setQueue((q) => (q ? requeue(q, index, result.card) : q));
        // FR-FSRS-10: the card was forgotten too often and is now suspended as a leech.
        setNotice(result.leech ? "This word keeps slipping, so it was moved to Leeches. Find it in Browse." : null);
        if (offline) {
          setOffline(false);
          void syncPending().catch(() => undefined); // send ratings queued while offline
        }
      }
    } catch (e) {
      // The server rejected this rating for good (e.g. the card was deleted).
      setError(errorMessage(e));
      setBusy(false);
      return;
    }
    setLastRating(rating);
    setRun((n) => (rating >= 3 ? n + 1 : 0));
    setReviewed((n) => n + 1);
    setIndex((i) => i + 1);
    setRevealed(false);
    shownAt.current = Date.now();
    setBusy(false);
  }

  // Web keyboard shortcuts (HCI: flexibility and efficiency of use): Space or Enter shows the
  // answer, 1-4 rate it. Listening only while this tab is focused, since tabs stay mounted.
  const keys = useRef({ revealed, busy, hasCard: false, rate });
  keys.current = { revealed, busy, hasCard: !!queue?.[index], rate };
  const [showKeys, setShowKeys] = useState(false);
  const { wide } = useLayout(); // the shortcut hint only where a keyboard is likely
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web" || typeof window === "undefined") return;
      const onKey = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const k = keys.current;
        const action = reviewKeyAction(e.key, k);
        if (!action) return;
        e.preventDefault();
        if (action.type === "help") setShowKeys((v) => !v);
        else if (action.type === "reveal") setRevealed(true);
        else void k.rate(action.rating);
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, []),
  );

  if (!queue) {
    return error ? (
      <Screen safeTop>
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
          <PageHeader title="Review" />
          <EmptyState
            title={custom ? "Nothing to study in this session" : "Nothing due right now"}
            body="Come back later: cards appear when FSRS predicts you are about to forget them."
          >
            <Button title="Check for more cards" variant="secondary" onPress={load} />
            <Button title="Custom study" variant="secondary" onPress={() => router.push("/custom-study" as Href)} />
          </EmptyState>
          {custom ? <CustomBanner /> : null}
          <StudyTools />
        </Screen>
      );
    }
    return (
      <View style={{ flex: 1 }}>
        <Screen safeTop>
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
      <PageHeader title="Review" />
      <StudyTools />
      {custom ? <CustomBanner /> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {offline ? (
        <Text style={styles.offline}>
          Can&apos;t reach the server: ratings are saved on this device and sent when it is back.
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

      <VoiceNotice />

      <FlipCard key={`${card.id}-${index}`} card={card} revealed={revealed} onReveal={() => setRevealed(true)} />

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
                {card.preview ? (
                  <Text style={[styles.interval, { color: RATING_COLORS[r.value].fg }]}>
                    {formatInterval(card.preview[String(r.value) as "1" | "2" | "3" | "4"])}
                  </Text>
                ) : null}
              </PressableScale>
            </View>
          ))}
        </FadeUp>
      ) : (
        <Body>How well do you remember it? Think of the reading and meaning, then tap the card.</Body>
      )}
      {Platform.OS === "web" && wide ? <ShortcutHint open={showKeys} onToggle={() => setShowKeys((v) => !v)} /> : null}
    </Screen>
  );
}

/** Web only: a "?" toggle that lists the review keyboard shortcuts. */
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

/** Shown during custom study, with a way back to the normal due cards (FR-FSRS-11). */
function CustomBanner() {
  return (
    <View style={styles.banner}>
      <Text style={[styles.offline, { flex: 1 }]}>Custom study: these reviews still update FSRS normally.</Text>
      <Chip label="Due cards" icon="arrow-back" onPress={() => router.setParams({ custom: undefined, days: undefined, tag: undefined })} />
    </View>
  );
}

/** Anki-style tools: browse every card, deck options, custom study (FR-FSRS-07/09/11). */
function StudyTools() {
  return (
    <View style={styles.tools}>
      <Chip label="Decks" icon="albums-outline" tone="turquoise" onPress={() => router.push("/decks" as Href)} />
      <Chip label="Browse" icon="search-outline" onPress={() => router.push("/cards" as Href)} />
      <Chip label="Options" icon="options-outline" onPress={() => router.push("/deck-options" as Href)} />
      <Chip label="Custom study" icon="flash-outline" tone="turquoise" onPress={() => router.push("/custom-study" as Href)} />
    </View>
  );
}

/** A long word or phrase shrinks to fit the card on phones instead of running past its edge. */
const FIT = Platform.OS === "web" ? {} : { numberOfLines: 3, adjustsFontSizeToFit: true, minimumFontScale: 0.45 };

const TEMPLATE_TAG: Record<string, string> = {
  reverse: "Meaning → word",
  listening: "Listening",
  cloze: "Fill the gap",
};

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
  // Both faces are stacked absolutely for the flip, so the area takes the taller face's height:
  // a long answer then pushes the rating buttons down instead of covering them.
  const [heights, setHeights] = useState({ front: 0, back: 0 });
  const faceHeight = Math.max(260, heights.front, heights.back);
  const measure = (face: "front" | "back") => (e: LayoutChangeEvent) => {
    const h = Math.ceil(e.nativeEvent.layout.height);
    setHeights((old) => (Math.abs(old[face] - h) > 1 ? { ...old, [face]: h } : old));
  };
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
  const template = card.template ?? "recognition";
  // FR-FSRS-13: a listening card plays the word before anything is shown.
  useEffect(() => {
    if (template === "listening" && !revealed) void speakLearning(card.expression);
  }, [template, revealed, card.expression]);
  const clozeText =
    template === "cloze" && card.sentence ? card.sentence.split(card.expression).join("＿＿") : null;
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
      style={[styles.cardArea, { height: faceHeight }]}
    >
      <Animated.View
        style={[styles.card, shadows.lift, { minHeight: faceHeight }, front]}
        pointerEvents={revealed ? "none" : "auto"}
        onLayout={measure("front")}
      >
        <Text style={styles.kindTag}>
          {mistake ? "Fix the sentence" : kana ? kana.script : TEMPLATE_TAG[template] ?? card.level}
        </Text>
        {template === "reverse" && !mistake && !kana ? (
          <Text style={styles.sentence}>{card.meaning}</Text>
        ) : template === "listening" && !mistake && !kana ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Play the word again"
            onPress={() => void speakLearning(card.expression)}
            style={styles.bigPlay}
          >
            <Ionicons name="volume-high" size={42} color={palette.roseDeep} />
          </PressableScale>
        ) : clozeText ? (
          <View style={styles.answer}>
            <Text style={styles.sentence}>{clozeText}</Text>
            {card.meaning ? <Text style={styles.hint}>({card.meaning})</Text> : null}
          </View>
        ) : mistake ? (
          <Text style={styles.sentence}>
            {card.expression.slice(0, mistake.start)}
            <Text style={styles.wrongPart}>{card.expression.slice(mistake.start, mistake.end)}</Text>
            {card.expression.slice(mistake.end)}
          </Text>
        ) : (
          <Text style={[styles.expression, kana ? styles.kanaFace : null]} {...FIT}>
            {card.expression}
          </Text>
        )}
        <Text style={styles.hint}>
          {mistake
            ? "From your own message. What should it be? Tap to check."
            : template === "reverse"
              ? "Which word is it? Tap to check."
              : template === "listening"
                ? "What word did you hear? Tap to check."
                : clozeText
                  ? "Which word fills the gap? Tap to check."
                  : "Tap to reveal"}
        </Text>
      </Animated.View>
      <Animated.View
        style={[styles.card, styles.cardBack, shadows.lift, { minHeight: faceHeight }, back]}
        pointerEvents={revealed ? "auto" : "none"}
        onLayout={measure("back")}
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
            <Text style={styles.expression} {...FIT}>
              {card.expression}
            </Text>
            <View style={styles.answer}>
              <Text style={styles.reading}>{kana ? kana.romaji : card.reading}</Text>
              <Text style={styles.meaning}>{meaning}</Text>
              {card.sentence ? <Text style={styles.hint}>{card.sentence}</Text> : null}
            </View>
            {typeof card.example === "string" && card.example && !card.sentence && !card.kana ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Example: ${card.example}. Tap to listen.`}
                onPress={() => void speakLearning(card.example!)}
                style={styles.example}
              >
                <View style={styles.exampleRow}>
                  <Ionicons name="volume-medium-outline" size={16} color={palette.turquoiseDeep} />
                  <Text style={styles.exampleText}>{card.example}</Text>
                </View>
                {card.example_en ? <Text style={styles.exampleEn}>{card.example_en}</Text> : null}
              </Pressable>
            ) : null}
          </>
        )}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Listen"
          onPress={() => void speakLearning(say)}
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
  lotl: { alignSelf: "flex-start" },
  done: { alignItems: "center", gap: 10, paddingTop: 24 },
  progressRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 8 },
  progress: { ...type.micro },
  offline: { color: palette.warn, fontSize: 14, fontFamily: fonts.semibold },
  cardArea: { minHeight: 260 },
  bigPlay: { alignSelf: "center", padding: 18, borderRadius: 999, backgroundColor: palette.roseSoft },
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
  example: {
    alignSelf: "stretch",
    gap: 2,
    marginTop: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: palette.turquoiseSoft,
  },
  exampleRow: { flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "center" },
  exampleText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: palette.ink, flexShrink: 1, textAlign: "center" },
  exampleEn: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: palette.muted, textAlign: "center" },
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
  interval: { fontFamily: fonts.medium, fontSize: 12, marginTop: 2 },
  banner: { flexDirection: "row", alignItems: "center", gap: 8 },
  tools: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  notice: { fontFamily: fonts.semibold, fontSize: 14, color: palette.warn, backgroundColor: palette.warnSoft, padding: 10, borderRadius: 12 },
});
