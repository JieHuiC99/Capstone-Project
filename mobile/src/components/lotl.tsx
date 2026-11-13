/**
 * Lotl, the app's axolotl mascot (FR-UI-03, ADR-012, docs/brand/README.md). It shows how the system
 * is doing: listening while you record, thinking while the AI answers, confused when speech was not
 * understood. Shown only in the states listed in the brand guide, never over content.
 *
 * The images are PNGs cut out by scripts/lotl-assets.mjs, loaded through one static require map
 * (Metro cannot bundle dynamic require strings). The same component runs on Android, iOS and the
 * web build. A gentle bob, and a teal pulse while listening, stop with the phone's reduce-motion
 * setting.
 */
import { useEffect } from "react";
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { PulseRing } from "@/components/motion";
import { fonts, palette, radius, shadows } from "@/theme";

export const LOTL_EMOTIONS = [
  "happy",
  "excited",
  "listening",
  "thinking",
  "proud",
  "encouraging",
  "oops",
  "confused",
  "sleepy",
  "sad",
] as const;
export type LotlEmotion = (typeof LOTL_EMOTIONS)[number];
export type LotlSize = "sm" | "md" | "lg";

export const LOTL_SIZES: Record<LotlSize, number> = { sm: 48, md: 96, lg: 160 };

const IMAGES: Record<LotlEmotion, number> = {
  happy: require("../../assets/lotl/lotl-happy.png"),
  excited: require("../../assets/lotl/lotl-excited.png"),
  listening: require("../../assets/lotl/lotl-listening.png"),
  thinking: require("../../assets/lotl/lotl-thinking.png"),
  proud: require("../../assets/lotl/lotl-proud.png"),
  encouraging: require("../../assets/lotl/lotl-encouraging.png"),
  oops: require("../../assets/lotl/lotl-oops.png"),
  confused: require("../../assets/lotl/lotl-confused.png"),
  sleepy: require("../../assets/lotl/lotl-sleepy.png"),
  sad: require("../../assets/lotl/lotl-sad.png"),
};

/** What a screen reader says: "Lotl the axolotl, listening". */
export const LOTL_LABELS: Record<LotlEmotion, string> = {
  happy: "happy and waving",
  excited: "excited and celebrating",
  listening: "listening",
  thinking: "thinking",
  proud: "proud, thumbs up",
  encouraging: "encouraging you",
  oops: "saying oops",
  confused: "confused",
  sleepy: "sleepy",
  sad: "a little sad",
};

export function lotlLabel(emotion: LotlEmotion) {
  return `Lotl the axolotl, ${LOTL_LABELS[emotion]}`;
}

type Props = {
  emotion: LotlEmotion;
  size?: LotlSize;
  /** Short speech-bubble line (8 words or fewer; keep it in lib/lotl-lines.ts). */
  say?: string;
  /** Hide from screen readers when nearby text already says the same thing. */
  decorative?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Lotl({ emotion, size = "md", say, decorative = false, style }: Props) {
  const reduced = useReducedMotion();
  const px = LOTL_SIZES[size];
  const bob = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      bob.value = 0;
      return;
    }
    const period = emotion === "sleepy" ? 2600 : emotion === "excited" ? 900 : 1800;
    bob.value = withRepeat(
      withSequence(
        withTiming(1, { duration: period / 2, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: period / 2, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
    );
  }, [emotion, reduced, bob]);

  const bobStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -0.05 * px * bob.value }],
  }));

  const a11y = decorative
    ? ({ accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" } as const)
    : ({ accessible: true, accessibilityRole: "image", accessibilityLabel: lotlLabel(emotion) } as const);

  return (
    <View style={[styles.wrap, style]} {...a11y}>
      {say ? (
        <View style={styles.bubble}>
          <Text style={styles.bubbleText}>{say}</Text>
          <View style={styles.bubbleTail} />
        </View>
      ) : null}
      <View style={{ width: px, height: px, alignItems: "center", justifyContent: "center" }}>
        {emotion === "listening" ? <PulseRing active size={px * 0.9} color={palette.lotlTeal} /> : null}
        <Animated.View style={bobStyle}>
          <Image source={IMAGES[emotion]} style={{ width: px, height: px }} resizeMode="contain" />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  bubble: {
    backgroundColor: palette.paper,
    borderColor: palette.lotlPink,
    borderWidth: 1.5,
    borderRadius: radius.chip,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginBottom: 6,
    maxWidth: 220,
    ...shadows.card,
  },
  bubbleText: { fontFamily: fonts.semibold, fontSize: 13, color: palette.ink, textAlign: "center" },
  bubbleTail: {
    position: "absolute",
    bottom: -6,
    alignSelf: "center",
    width: 10,
    height: 10,
    backgroundColor: palette.paper,
    borderColor: palette.lotlPink,
    borderRightWidth: 1.5,
    borderBottomWidth: 1.5,
    transform: [{ rotate: "45deg" }],
  },
});
