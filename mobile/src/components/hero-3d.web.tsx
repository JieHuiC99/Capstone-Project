import { Component, lazy, Suspense, useEffect, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { fonts, palette, shadows } from "@/theme";

import type { Hero3DProps } from "./hero-3d";

export type { Hero3DProps } from "./hero-3d";

/** three.js loads only when a hero is on screen, so it never delays the first paint. */
const Scene = lazy(() => import("./hero-3d-scene"));

export const HAS_HERO_3D = true;

/** The four courses greet the visitor around the globe, like speech bubbles. */
const BUBBLES: { text: string; lang: string; style: object; delay: number }[] = [
  { text: "こんにちは", lang: "ja", style: { top: "10%", left: "4%" }, delay: 0 },
  { text: "안녕하세요", lang: "ko", style: { top: "22%", right: "2%" }, delay: 600 },
  { text: "你好", lang: "zh", style: { bottom: "28%", right: "8%" }, delay: 1200 },
  { text: "Hello", lang: "en", style: { bottom: "20%", left: "6%" }, delay: 1800 },
];

function Bubble({ text, lang, delay }: { text: string; lang: string; delay: number }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    y.value = withDelay(
      delay,
      withRepeat(withTiming(-7, { duration: 1800, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
  }, [delay, reduced, y]);
  const float = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={[styles.bubble, float]}>
      <Text style={styles.bubbleText} lang={lang}>
        {text}
      </Text>
      <View style={styles.bubbleTail} />
    </Animated.View>
  );
}

/** Without WebGL (old browser, blocked GPU) the hero quietly shows only its bubbles. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * A glossy pink globe with orbit rings on a glowing platform, the four course greetings floating
 * around it (ADR-026). Decorative: hidden from screen readers. `children` sit in front of the scene
 * (e.g. Lotl standing on the platform).
 */
export function Hero3D({ height = 300, children }: Hero3DProps) {
  return (
    <View
      style={[styles.root, { height }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <SceneBoundary>
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </SceneBoundary>
      {BUBBLES.map((b) => (
        <View key={b.lang} style={[styles.bubbleSlot, b.style]} pointerEvents="none">
          <Bubble text={b.text} lang={b.lang} delay={b.delay} />
        </View>
      ))}
      {children ? <View style={styles.front}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: "100%", position: "relative", overflow: "visible" },
  bubbleSlot: { position: "absolute" },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "#FFD3E0",
    ...shadows.card,
  },
  bubbleText: { fontFamily: fonts.bold, fontSize: 16, color: palette.roseDeep },
  bubbleTail: {
    position: "absolute",
    bottom: -5,
    left: 18,
    width: 10,
    height: 10,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#FFD3E0",
    transform: [{ rotate: "45deg" }],
  },
  front: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
});
