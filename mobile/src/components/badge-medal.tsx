import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, type ComponentProps } from "react";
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

import { AnimatedBar } from "@/components/motion";
import type { Badge } from "@/lib/badges";
import { fonts, gradients, palette } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** One badge: a medallion in colour (with a shine sweep) once earned, grey with progress before. */
export function BadgeMedal({ badge, index = 0 }: { badge: Badge; index?: number }) {
  const reduced = useReducedMotion();
  const shine = useSharedValue(-1);
  useEffect(() => {
    if (!badge.earned || reduced) return;
    shine.value = withDelay(
      index * 300,
      withRepeat(withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.quad) }), -1, false),
    );
  }, [badge.earned, reduced, index, shine]);
  const sweep = useAnimatedStyle(() => ({ transform: [{ translateX: shine.value * 70 }, { rotate: "20deg" }] }));

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={`${badge.title}: ${badge.description} ${badge.earned ? "Earned." : `${badge.progress} of ${badge.target}.`}`}
    >
      <View style={styles.medal}>
        {badge.earned ? (
          <LinearGradient colors={gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.disc}>
            <Ionicons name={badge.icon as IconName} size={28} color="#FFFFFF" />
            <Animated.View style={[styles.shine, sweep]} pointerEvents="none" />
          </LinearGradient>
        ) : (
          <View style={[styles.disc, styles.locked]}>
            <Ionicons name={badge.icon as IconName} size={26} color={palette.muted} />
          </View>
        )}
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {badge.title}
      </Text>
      {badge.earned ? null : (
        <View style={{ width: "100%" }}>
          <AnimatedBar value={badge.target ? badge.progress / badge.target : 0} height={5} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "31%", alignItems: "center", gap: 6, paddingVertical: 6 },
  medal: { width: 64, height: 64 },
  disc: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  locked: { backgroundColor: palette.line },
  shine: { position: "absolute", width: 18, height: 90, backgroundColor: "rgba(255,255,255,0.45)" },
  title: { fontFamily: fonts.semibold, fontSize: 12, color: palette.ink, textAlign: "center" },
});
