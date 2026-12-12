import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { PressableScale } from "@/components/motion";
import type { ReviewCard } from "@/lib/reviews";
import { speakLearning } from "@/lib/speech";
import { fonts, palette, radius, shadows, type } from "@/theme";

/** A long word or phrase shrinks to fit the card on phones instead of running past its edge. */
const FIT = Platform.OS === "web" ? {} : { numberOfLines: 3, adjustsFontSizeToFit: true, minimumFontScale: 0.45 };

const TEMPLATE_TAG: Record<string, string> = {
  reverse: "Meaning → word",
  listening: "Listening",
  cloze: "Fill the gap",
};

/** The flashcard: tap to flip (3D rotate) from the prompt to the answer. */
export function FlipCard({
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
    // Once revealed the card only stops flipping: a `disabled` Pressable on the web also swallows
    // taps on the Listen and example buttons inside it (12 Dec: flashcard audio was silent).
    <Pressable
      accessibilityRole={revealed ? undefined : "button"}
      accessibilityHint={revealed ? undefined : "Shows the reading and meaning"}
      onPress={revealed ? undefined : onReveal}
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
});
