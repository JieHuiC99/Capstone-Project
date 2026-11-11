/**
 * "Musubi", the app's study buddy (FR-UI-03): an original onigiri drawn in SVG, so there are
 * no image assets or licences. Four moods; it floats gently, blinks, and bounces when cheering.
 */
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

import { palette } from "@/theme";

export type MascotMood = "wave" | "think" | "cheer" | "sleepy";

const AnimatedG = Animated.createAnimatedComponent(G);

const LABELS: Record<MascotMood, string> = {
  wave: "Musubi the rice ball waving hello",
  think: "Musubi the rice ball thinking",
  cheer: "Musubi the rice ball cheering",
  sleepy: "Musubi the rice ball dozing",
};

export function Mascot({ mood = "wave", size = 120 }: { mood?: MascotMood; size?: number }) {
  const reduced = useReducedMotion();
  const float = useSharedValue(0);
  const blink = useSharedValue(1);
  const arm = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    const bounce = mood === "cheer";
    float.value = withRepeat(
      withTiming(1, { duration: bounce ? 420 : 2600, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    arm.value = withRepeat(withTiming(1, { duration: mood === "wave" ? 360 : 900 }), -1, true);
    if (mood !== "sleepy") {
      blink.value = withRepeat(
        withSequence(withDelay(2600, withTiming(0.1, { duration: 90 })), withTiming(1, { duration: 120 })),
        -1,
        false,
      );
    }
  }, [mood, reduced, float, blink, arm]);

  const body = useAnimatedStyle(() => ({
    transform: [{ translateY: (mood === "cheer" ? -12 : -5) * float.value }],
  }));
  const eyes = useAnimatedProps(() => ({ scaleY: blink.value }) as never);
  const waving = useAnimatedProps(
    () => ({ rotation: mood === "wave" ? -25 + 40 * arm.value : mood === "cheer" ? -40 + 10 * arm.value : 0 }) as never,
  );

  const sleepy = mood === "sleepy";
  return (
    <View accessibilityRole="image" accessibilityLabel={LABELS[mood]} style={{ width: size, height: size }}>
      <Animated.View style={body}>
        <Svg width={size} height={size} viewBox="0 0 120 120">
          {/* shadow */}
          <Ellipse cx={60} cy={112} rx={30} ry={5} fill={palette.ink} opacity={0.08} />
          {/* waving arm (behind the body) */}
          {mood === "wave" || mood === "cheer" ? (
            <AnimatedG animatedProps={waving} originX={92} originY={70}>
              <Rect x={88} y={40} width={10} height={32} rx={5} fill="#FFFFFF" stroke={palette.ink} strokeWidth={2.5} />
            </AnimatedG>
          ) : null}
          {/* rice body: rounded triangle */}
          <Path
            d="M60 10 C 68 10, 74 16, 80 26 L 102 70 C 108 82, 102 100, 86 102 L 34 102 C 18 100, 12 82, 18 70 L 40 26 C 46 16, 52 10, 60 10 Z"
            fill="#FFFFFF"
            stroke={palette.ink}
            strokeWidth={3}
          />
          {/* nori */}
          <Rect x={40} y={78} width={40} height={24} rx={3} fill={palette.ink} />
          <Rect x={44} y={82} width={10} height={3} rx={1.5} fill={palette.turquoise} opacity={0.9} />
          {/* headband in brand purple */}
          <Path d="M36 40 C 50 34, 70 34, 84 40" stroke={palette.purple} strokeWidth={6} strokeLinecap="round" fill="none" />
          {/* cheeks */}
          <Circle cx={40} cy={64} r={5} fill={palette.turquoiseLight} opacity={0.85} />
          <Circle cx={80} cy={64} r={5} fill={palette.turquoiseLight} opacity={0.85} />
          {/* eyes */}
          {sleepy ? (
            <>
              <Path d="M44 56 q 5 4 10 0" stroke={palette.ink} strokeWidth={3} strokeLinecap="round" fill="none" />
              <Path d="M66 56 q 5 4 10 0" stroke={palette.ink} strokeWidth={3} strokeLinecap="round" fill="none" />
            </>
          ) : (
            <AnimatedG animatedProps={eyes} originY={56}>
              <Circle cx={49} cy={56} r={4.5} fill={palette.ink} />
              <Circle cx={71} cy={56} r={4.5} fill={palette.ink} />
              <Circle cx={50.5} cy={54.5} r={1.4} fill="#FFFFFF" />
              <Circle cx={72.5} cy={54.5} r={1.4} fill="#FFFFFF" />
            </AnimatedG>
          )}
          {/* mouth */}
          {mood === "cheer" ? (
            <Path d="M52 66 q 8 9 16 0 z" fill={palette.ink} />
          ) : mood === "think" ? (
            <Path d="M54 69 h 12" stroke={palette.ink} strokeWidth={3} strokeLinecap="round" />
          ) : sleepy ? (
            <Circle cx={60} cy={68} r={2.5} fill={palette.ink} />
          ) : (
            <Path d="M54 66 q 6 6 12 0" stroke={palette.ink} strokeWidth={3} strokeLinecap="round" fill="none" />
          )}
          {/* extras */}
          {mood === "think" ? (
            <>
              <Circle cx={96} cy={26} r={4} fill={palette.periwinkle} />
              <Circle cx={104} cy={16} r={6} fill={palette.periwinkle} />
            </>
          ) : null}
          {sleepy ? (
            <Path d="M92 18 h 10 l -10 10 h 10" stroke={palette.purple} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ) : null}
          {mood === "cheer" ? (
            <>
              <Path d="M14 30 l 6 6 M20 30 l -6 6" stroke={palette.sun} strokeWidth={3} strokeLinecap="round" />
              <Path d="M100 92 l 5 5 M105 92 l -5 5" stroke={palette.turquoise} strokeWidth={3} strokeLinecap="round" />
            </>
          ) : null}
        </Svg>
      </Animated.View>
    </View>
  );
}
