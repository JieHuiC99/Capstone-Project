import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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

/**
 * The four courses greet the visitor around the globe, like speech bubbles. `style` is where each
 * sits until the 3D scene has loaded (or if WebGL is unavailable); after that the scene moves them
 * every frame so they orbit with the globe.
 */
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

type Pop = { id: number; text: string; lang: string; x: number; y: number };

/** A greeting popped by a click on the globe: it rises and fades away. */
function PopBubble({ text, lang, x, y }: Pop) {
  const reduced = useReducedMotion();
  const k = useSharedValue(0);
  useEffect(() => {
    k.value = withTiming(1, { duration: POP_MS, easing: Easing.out(Easing.quad) });
  }, [k]);
  const anim = useAnimatedStyle(() => {
    if (reduced) return { opacity: k.value < 0.9 ? 1 : 0 };
    const grow = Math.min(1, k.value * 5);
    return {
      opacity: k.value < 0.6 ? 1 : 1 - (k.value - 0.6) / 0.4,
      transform: [{ translateY: -46 * k.value }, { scale: 0.6 + 0.4 * grow }],
    };
  });
  return (
    <View style={[styles.popSlot, { left: x, top: y }]} pointerEvents="none">
      <View style={styles.popRow}>
        <Animated.View style={[styles.bubble, anim]}>
          <Text style={styles.bubbleText} lang={lang}>
            {text}
          </Text>
        </Animated.View>
      </View>
    </View>
  );
}

const POP_MS = 1400;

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
 * around it (ADR-028). Decorative: hidden from screen readers. `children` sit in front of the scene
 * (e.g. Lotl standing on the platform).
 */
export function Hero3D({ height = 300, children }: Hero3DProps) {
  const slots = useRef<(HTMLElement | null)[]>([]);
  const [live, setLive] = useState(false);
  const [pops, setPops] = useState<Pop[]>([]);
  const popCount = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const onReady = useCallback(() => setLive(true), []);
  const onPop = useCallback((x: number, y: number) => {
    const id = popCount.current++;
    const g = BUBBLES[id % BUBBLES.length];
    setPops((p) => [...p.slice(-3), { id, text: g.text, lang: g.lang, x, y }]);
    timers.current.push(
      setTimeout(() => setPops((p) => p.filter((q) => q.id !== id)), POP_MS + 100),
    );
  }, []);

  return (
    <View
      style={[styles.root, { height }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <SceneBoundary>
        <Suspense fallback={null}>
          <Scene bubbles={slots} onReady={onReady} onPop={onPop} />
        </Suspense>
      </SceneBoundary>
      {BUBBLES.map((b, i) => (
        <View
          key={b.lang}
          ref={(el) => {
            // On web a View's ref is its DOM element, which the scene moves every frame.
            slots.current[i] = el as unknown as HTMLElement | null;
          }}
          style={[styles.bubbleSlot, live ? styles.liveSlot : b.style]}
          pointerEvents="none"
        >
          <Bubble text={b.text} lang={b.lang} delay={b.delay} />
        </View>
      ))}
      {pops.map((p) => (
        <PopBubble key={p.id} {...p} />
      ))}
      {children ? <View style={styles.front}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: "100%", position: "relative", overflow: "visible" },
  bubbleSlot: { position: "absolute" },
  liveSlot: { left: 0, top: 0 },
  popSlot: { position: "absolute", width: 0, height: 0, overflow: "visible", zIndex: 3 },
  popRow: { position: "absolute", bottom: 6, left: -100, width: 200, alignItems: "center" },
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
