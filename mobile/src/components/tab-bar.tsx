import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, type Href } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";

import { Wordmark } from "@/components/brand";
import { Lotl } from "@/components/lotl";
import { SIDEBAR_WIDTH } from "@/hooks/use-layout";
import { useFeatures } from "@/lib/features";
import { tap } from "@/lib/haptics";
import { useProfile } from "@/providers/profile-provider";
import { fonts, gradients, MAX_CONTENT_WIDTH, palette, shadows } from "@/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export type TabSpec = { name: string; title: string; icon: IconName; iconActive: IconName };

type Props = {
  tabs: TabSpec[];
  activeIndex: number;
  onSelect: (name: string, index: number) => void;
};

function TabButton({
  tab,
  active,
  onPress,
}: {
  tab: TabSpec;
  active: boolean;
  onPress: () => void;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (active && !reduced) {
      scale.value = withSequence(withTiming(0.8, { duration: 80 }), withSpring(1, { damping: 8, stiffness: 260 }));
    }
  }, [active, reduced, scale]);
  const icon = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={tab.title}
      onPress={onPress}
      style={styles.tab}
    >
      <Animated.View style={icon}>
        <Ionicons
          name={active ? tab.iconActive : tab.icon}
          size={23}
          color={active ? palette.rose : palette.barInk}
        />
      </Animated.View>
      <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
        {tab.title}
      </Text>
    </Pressable>
  );
}

/** Floating tab bar with a pill that slides to the selected tab. */
export function AnimatedTabBar({ tabs, activeIndex, onSelect }: Props) {
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const slot = width / tabs.length;
  const x = useSharedValue(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    const target = slot * activeIndex;
    x.value = reduced ? target : withSpring(target, { damping: 18, stiffness: 180 });
  }, [slot, activeIndex, reduced, x]);

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View style={[styles.outer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {/* A soft pink fade under the bar, so content glides beneath it (ADR-026). */}
      <LinearGradient pointerEvents="none" colors={gradients.bottom} style={styles.fade} />
      <View
        style={[styles.bar, shadows.lift]}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width - 12)}
        accessibilityRole="tablist"
      >
        <LinearGradient
          pointerEvents="none"
          colors={gradients.bar}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.barFill}
        />
        {width > 0 ? (
          <Animated.View style={[styles.pill, { width: slot - 8 }, pill]} pointerEvents="none">
            <View style={styles.pillFill} />
          </Animated.View>
        ) : null}
        {tabs.map((tab, index) => (
          <TabButton
            key={tab.name}
            tab={tab}
            active={index === activeIndex}
            onPress={() => {
              if (index !== activeIndex) tap("select");
              onSelect(tab.name, index);
            }}
          />
        ))}
      </View>
    </View>
  );
}

type Spotlight = { title: string; line: string; icon: IconName; href: Href };

/** Feature shortcuts the sidebar rotates through, so visitors find the less obvious ones. */
function useSpotlights(): Spotlight[] {
  const features = useFeatures();
  const list: Spotlight[] = [
    { title: "Lotl's 3D café", line: "Walk in and order in your new language", icon: "cafe", href: "/roleplay?start=cafe" },
  ];
  if (features.ar) {
    list.unshift({ title: "Camera AR", line: "Point at things, learn their names", icon: "scan", href: "/ar" });
  }
  if (features.live_rooms) {
    list.push({ title: "Live rooms", line: "Talk with a partner, Lotl helps", icon: "people", href: "/live" });
  }
  return list;
}

/**
 * The laptop layout's left sidebar (4 Dec web feedback): logo, the five areas with hover
 * states, a rotating "Try something new" card and the learner's course.
 */
export function SideNav({ tabs, activeIndex, onSelect }: Props) {
  const spotlights = useSpotlights();
  const [spot, setSpot] = useState(0);
  const { profile } = useProfile();
  useEffect(() => {
    const timer = setInterval(() => setSpot((n) => n + 1), 6000);
    return () => clearInterval(timer);
  }, []);
  const current = spotlights[spot % spotlights.length];

  return (
    <View style={side.root} accessibilityRole="tablist">
      <View style={side.brand}>
        <Lotl emotion="happy" size="sm" />
        <View>
          <Wordmark size={26} />
          <Text style={side.tagline}>Learn by talking</Text>
        </View>
      </View>
      <View style={side.items}>
        {tabs.map((tab, index) => {
          const active = index === activeIndex;
          return (
            <Pressable
              key={tab.name}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.title}
              onPress={() => onSelect(tab.name, index)}
              style={(state) => {
                const hovered = (state as { hovered?: boolean }).hovered;
                return [side.item, hovered && side.itemHover, active && side.itemActive];
              }}
            >
              <Ionicons
                name={active ? tab.iconActive : tab.icon}
                size={21}
                color={active ? palette.rose : palette.muted}
              />
              <Text style={[side.label, active && side.labelActive]}>{tab.title}</Text>
            </Pressable>
          );
        })}
      </View>
      {current ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Try something new: ${current.title}`}
          onPress={() => router.push(current.href)}
          style={(state) => [side.spot, (state as { hovered?: boolean }).hovered && side.spotHover]}
        >
          <LinearGradient colors={gradients.hero} style={side.spotInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
            <Text style={side.spotEyebrow}>TRY SOMETHING NEW</Text>
            <View style={side.spotRow}>
              <Ionicons name={current.icon} size={20} color={palette.ink} />
              <Text style={side.spotTitle}>{current.title}</Text>
            </View>
            <Text style={side.spotLine}>{current.line}</Text>
          </LinearGradient>
        </Pressable>
      ) : null}
      <View style={side.footer}>
        <Ionicons name="school-outline" size={16} color={palette.muted} />
        <Text style={side.footerText}>
          {profile?.level ? `Studying ${profile.level}` : "Choose a course in Profile"}
        </Text>
      </View>
    </View>
  );
}

const side = StyleSheet.create({
  root: {
    width: SIDEBAR_WIDTH,
    paddingHorizontal: 16,
    paddingVertical: 20,
    gap: 18,
    backgroundColor: palette.paper,
    borderRightWidth: 1,
    borderRightColor: palette.line,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 },
  tagline: { fontFamily: fonts.medium, fontSize: 12, color: palette.muted },
  items: { gap: 4 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    minHeight: 46,
    borderRadius: 14,
    cursor: "pointer",
  },
  itemHover: { backgroundColor: palette.wash },
  itemActive: { backgroundColor: palette.roseSoft },
  label: { fontFamily: fonts.semibold, fontSize: 15, color: palette.muted },
  labelActive: { color: palette.roseDeep, fontFamily: fonts.bold },
  spot: { borderRadius: 18, cursor: "pointer", ...shadows.card },
  spotHover: { transform: [{ translateY: -2 }], ...shadows.lift },
  spotInner: { borderRadius: 18, padding: 14, gap: 6 },
  spotEyebrow: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1, color: palette.roseDeep },
  spotRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  spotTitle: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  spotLine: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: palette.ink },
  footer: { marginTop: "auto", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 6 },
  footerText: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted },
});

const styles = StyleSheet.create({
  outer: { paddingHorizontal: 12, paddingTop: 18, backgroundColor: "transparent", alignItems: "center" },
  fade: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  bar: {
    flexDirection: "row",
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    borderRadius: 28,
    padding: 6,
    overflow: "hidden",
  },
  barFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  pill: {
    position: "absolute",
    top: 6,
    bottom: 6,
    left: 10,
    borderRadius: 22,
    overflow: "hidden",
  },
  pillFill: { flex: 1, backgroundColor: palette.paper },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 7, gap: 2 },
  label: { fontFamily: fonts.semibold, fontSize: 11.5, color: palette.barInk },
  labelActive: { color: palette.roseDeep, fontFamily: fonts.bold },
});
