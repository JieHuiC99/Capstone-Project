/**
 * Motion primitives (ADR-009): "lively but calm". Everything runs on the UI thread with
 * Reanimated and shows its final state at once when the phone's "remove animations"
 * setting is on (useReducedMotion), so motion never hides content or blocks a test.
 */
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState, type PropsWithChildren, type ReactNode } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, G, Path } from "react-native-svg";

import { palette, shadows } from "@/theme";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const EASE = Easing.bezier(0.2, 0.9, 0.3, 1);

/**
 * Fades children in on mount; `index` staggers lists a little. 14 Dec: shortened and no longer
 * slides (it was 420 ms with a 60 ms stagger, which felt flowy when moving between tabs).
 */
export function FadeUp({
  children,
  index = 0,
  delay = 0,
  style,
}: PropsWithChildren<{ index?: number; delay?: number; style?: StyleProp<ViewStyle> }>) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn.duration(160).delay(delay + Math.min(index, 6) * 20)}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

const hoverShadow: ViewStyle = Platform.OS === "web" ? { ...shadows.lift, cursor: "pointer" } : {};
const focusRing: ViewStyle =
  Platform.OS === "web"
    ? { outlineWidth: 3, outlineStyle: "solid", outlineColor: palette.turquoise, outlineOffset: 2 }
    : {};

/** A Pressable that squishes slightly while pressed (KenaScam "pop" feel). */
export function PressableScale({
  children,
  style,
  scaleTo = 0.96,
  ...props
}: Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle>; scaleTo?: number; children?: ReactNode }) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const lift = useSharedValue(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.value }, { scale: scale.value }],
  }));
  return (
    <Pressable
      {...props}
      onPressIn={(e) => {
        if (!reduced) scale.value = withSpring(scaleTo, { damping: 18, stiffness: 320 });
        props.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, { damping: 14, stiffness: 260 });
        props.onPressOut?.(e);
      }}
      // Web: lift on hover (affordance) and a visible keyboard focus ring (WCAG 2.4.7).
      onHoverIn={(e) => {
        setHovered(true);
        if (!reduced) lift.value = withSpring(-3, { damping: 16, stiffness: 260 });
        props.onHoverIn?.(e);
      }}
      onHoverOut={(e) => {
        setHovered(false);
        lift.value = withSpring(0, { damping: 16, stiffness: 260 });
        props.onHoverOut?.(e);
      }}
      onFocus={(e) => {
        setFocused(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        props.onBlur?.(e);
      }}
    >
      <Animated.View
        style={[style, hovered && !props.disabled ? hoverShadow : null, focused ? focusRing : null, animated]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

/** Counts from 0 to `value` (JS-driven text; short, so cheap). */
export function CountUp({
  value,
  duration = 900,
  decimals = 0,
  suffix = "",
  style,
}: {
  value: number;
  duration?: number;
  decimals?: number;
  suffix?: string;
  style?: StyleProp<TextStyle>;
}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) {
      setShown(value);
      return;
    }
    const started = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(value * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, reduced]);
  return (
    <Text style={style}>
      {shown.toFixed(decimals)}
      {suffix}
    </Text>
  );
}

function useProgress(target: number, delay = 0): SharedValue<number> {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? target : 0);
  useEffect(() => {
    progress.value = reduced
      ? target
      : withDelay(delay, withTiming(target, { duration: 1000, easing: EASE }));
  }, [target, delay, reduced, progress]);
  return progress;
}

/** A circular progress ring (0..1) drawn with SVG; the arc sweeps in. */
export function ProgressRing({
  value,
  size = 120,
  stroke = 12,
  color = palette.rose,
  track = palette.roseSoft,
  children,
}: PropsWithChildren<{ value: number; size?: number; stroke?: number; color?: string; track?: string }>) {
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const progress = useProgress(Math.max(0, Math.min(1, value)));
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.value),
  }));
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        {/* Start at 12 o'clock. An SVG rotate(angle cx cy) works on native and web alike;
            the originX/originY props reach the web DOM as an invalid "transform-origin". */}
        <G transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            animatedProps={animatedProps}
          />
        </G>
      </Svg>
      {children}
    </View>
  );
}

/** A horizontal bar that grows to `value` (0..1). */
export function AnimatedBar({
  value,
  height = 10,
  color = palette.rose,
  track = palette.roseSoft,
  delay = 0,
}: {
  value: number;
  height?: number;
  color?: string;
  track?: string;
  delay?: number;
}) {
  const progress = useProgress(Math.max(0, Math.min(1, value)), delay);
  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track, overflow: "hidden" }}>
      <Animated.View style={[{ height, borderRadius: height, backgroundColor: color }, fill]} />
    </View>
  );
}

/** A soft gradient blob that drifts slowly (hero backgrounds). Decorative only. */
export function FloatingBlob({
  size = 180,
  colors = [palette.blush, palette.turquoiseLight] as const,
  style,
  duration = 5200,
}: {
  size?: number;
  colors?: readonly [string, string, ...string[]];
  style?: StyleProp<ViewStyle>;
  duration?: number;
}) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    y.value = withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduced, duration, y]);
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateY: -10 * y.value }, { scale: 1 + 0.04 * y.value }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ position: "absolute", width: size, height: size, opacity: 0.55 }, style, animated]}
    >
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ flex: 1, borderRadius: size / 2 }}
      />
    </Animated.View>
  );
}

/** A loading placeholder with a moving sheen (replaces bare spinners). */
export function Shimmer({ height = 18, width = "100%", radius = 10 }: { height?: number; width?: number | `${number}%`; radius?: number }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(0.55);
  useEffect(() => {
    if (reduced) return;
    opacity.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
  }, [reduced, opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      accessibilityLabel="Loading"
      style={[{ height, width, borderRadius: radius, backgroundColor: palette.line }, animated]}
    />
  );
}

/** paygap-style hand-drawn underline that draws itself under a headline. */
export function Underline({ width = 160, color = palette.turquoise }: { width?: number; color?: string }) {
  const progress = useProgress(1, 250);
  const length = width * 1.1;
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.value) }));
  return (
    // The hiding props go on a View: react-native-web maps them for Views, but an Svg passes
    // them straight to the DOM <svg>, which React rejects ("importantForAccessibility").
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={14}>
        <AnimatedPath
          d={`M3 9 C ${width * 0.3} 3, ${width * 0.6} 13, ${width - 3} 6`}
          stroke={color}
          strokeWidth={4}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${length} ${length}`}
          animatedProps={animatedProps}
        />
      </Svg>
    </View>
  );
}

/** Expanding rings behind something that is "live" (the record button while recording). */
export function PulseRing({ active, size = 88, color = palette.danger }: { active: boolean; size?: number; color?: string }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = active && !reduced ? withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false) : 0;
  }, [active, reduced, t]);
  const ring = useAnimatedStyle(() => ({
    opacity: active ? 0.45 * (1 - t.value) : 0,
    transform: [{ scale: 0.8 + 1.0 * t.value }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: color },
        ring,
      ]}
    />
  );
}

function WaveBar({ index, active }: { index: number; active: boolean }) {
  const reduced = useReducedMotion();
  const h = useSharedValue(0.35);
  useEffect(() => {
    h.value =
      active && !reduced
        ? withDelay(
            index * 90,
            withRepeat(
              withSequence(withTiming(1, { duration: 320 }), withTiming(0.3, { duration: 320 })),
              -1,
              false,
            ),
          )
        : withTiming(0.35);
  }, [active, reduced, index, h]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: h.value }] }));
  return <Animated.View style={[styles.waveBar, style]} />;
}

/** Five bouncing bars: "listening". */
export function WaveBars({ active }: { active: boolean }) {
  return (
    <View style={styles.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[0, 1, 2, 3, 4].map((i) => (
        <WaveBar key={i} index={i} active={active} />
      ))}
    </View>
  );
}

const CONFETTI_COLORS = [palette.rose, palette.turquoise, palette.sun, palette.blush, palette.turquoiseLight];

function Piece({ index, width }: { index: number; width: number }) {
  const t = useSharedValue(0);
  const x = ((index * 37) % 100) / 100;
  const drift = ((index * 53) % 40) - 20;
  useEffect(() => {
    t.value = withDelay((index % 8) * 40, withTiming(1, { duration: 1500 + (index % 5) * 120, easing: Easing.out(Easing.quad) }));
  }, [index, t]);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - t.value * 0.9,
    transform: [
      { translateX: x * width + drift * t.value },
      { translateY: -20 + 320 * t.value },
      { rotate: `${t.value * (index % 2 ? 380 : -300)}deg` },
    ],
  }));
  return (
    <Animated.View
      style={[
        styles.piece,
        { backgroundColor: CONFETTI_COLORS[index % CONFETTI_COLORS.length], borderRadius: index % 3 ? 2 : 6 },
        style,
      ]}
    />
  );
}

/** A one-shot confetti burst for finished sessions. Nothing at all with reduced motion. */
export function Confetti({ width = 340, pieces = 24 }: { width?: number; pieces?: number }) {
  const reduced = useReducedMotion();
  if (reduced) return null;
  return (
    <View pointerEvents="none" style={styles.confetti} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: pieces }, (_, i) => (
        <Piece key={i} index={i} width={width} />
      ))}
    </View>
  );
}

function Dot({ index }: { index: number }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    y.value = withDelay(
      index * 140,
      withRepeat(withSequence(withTiming(-5, { duration: 260 }), withTiming(0, { duration: 260 })), -1, false),
    );
  }, [index, reduced, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[styles.dot, style]} />;
}

/** Three bouncing dots: the conversation partner is typing. */
export function TypingDots() {
  return (
    <View style={styles.dots} accessibilityLabel="The partner is typing">
      {[0, 1, 2].map((i) => (
        <Dot key={i} index={i} />
      ))}
    </View>
  );
}

/** Grows its children up from the bottom edge (charts drawing in). */
export function GrowIn({ children, delay = 150 }: PropsWithChildren<{ delay?: number }>) {
  const progress = useProgress(1, delay);
  const style = useAnimatedStyle(() => ({
    opacity: 0.3 + 0.7 * progress.value,
    transform: [{ scaleY: 0.05 + 0.95 * progress.value }],
  }));
  return <Animated.View style={[{ transformOrigin: "bottom" }, style]}>{children}</Animated.View>;
}

/** A gentle horizontal shake (wrong answer). Call `shake()` to trigger. */
export function useShake() {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const shake = () => {
    if (reduced) return;
    x.value = withSequence(
      withTiming(-8, { duration: 50 }),
      withTiming(8, { duration: 70 }),
      withTiming(-5, { duration: 60 }),
      withTiming(0, { duration: 60 }),
    );
  };
  return { style, shake };
}

/** A slow, gentle breathing scale for "do this next" (stops with reduced motion). */
export function usePulse(active: boolean) {
  const reduced = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    s.value =
      active && !reduced
        ? withRepeat(withTiming(1.025, { duration: 900, easing: Easing.inOut(Easing.sin) }), -1, true)
        : withTiming(1);
  }, [active, reduced, s]);
  return useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
}

/** A springy "pop" when something appears or is chosen. */
export function usePop(trigger: unknown) {
  const reduced = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    s.value = withSequence(withTiming(0.88, { duration: 0 }), withSpring(1, { damping: 9, stiffness: 220 }));
  }, [trigger, reduced, s]);
  return useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
}

const styles = StyleSheet.create({
  wave: { flexDirection: "row", alignItems: "center", gap: 5, height: 28 },
  waveBar: { width: 5, height: 28, borderRadius: 3, backgroundColor: palette.rose },
  confetti: { position: "absolute", top: 0, left: 0, right: 0, height: 360, overflow: "hidden" },
  piece: { position: "absolute", width: 9, height: 13, top: 0, left: 0 },
  dots: { flexDirection: "row", gap: 5, paddingVertical: 6, paddingHorizontal: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.blush },
});
