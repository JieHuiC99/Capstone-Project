import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";

import { Wordmark } from "@/components/brand";
import { TOP_NAV_HEIGHT, WIDE_CONTENT_WIDTH } from "@/hooks/use-layout";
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

/**
 * The laptop layout's top navigation bar (ADR-026, 7 Dec reference): a magenta bar with the Lotl
 * logo in a white pill, the main areas in the middle, and the learner's profile on the right.
 * White text on the bar is >= 5.5:1 (contrast test).
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const LOTL_FACE = require("../../assets/lotl/lotl-happy.png");

export function TopNav({ tabs, activeIndex, onSelect }: Props) {
  const { profile } = useProfile();
  const profileIndex = tabs.findIndex((t) => t.name === "profile");
  const main = tabs.filter((t) => t.name !== "profile");
  const name = profile?.display_name?.trim();
  return (
    <View style={top.root}>
      <LinearGradient colors={gradients.bar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={top.fill} />
      <View style={top.inner} accessibilityRole="tablist">
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Lotl home"
          onPress={() => onSelect(tabs[0].name, 0)}
          style={top.brand}
        >
          <Image source={LOTL_FACE} style={top.brandLotl} accessibilityIgnoresInvertColors />
          <Wordmark size={22} />
        </Pressable>
        <View style={top.links}>
          {main.map((tab) => {
            const index = tabs.indexOf(tab);
            const active = index === activeIndex;
            return (
              <Pressable
                key={tab.name}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={tab.title}
                onPress={() => onSelect(tab.name, index)}
                style={(state) => [
                  top.link,
                  (state as { hovered?: boolean }).hovered && top.linkHover,
                  active && top.linkActive,
                ]}
              >
                <Ionicons name={active ? tab.iconActive : tab.icon} size={18} color="#FFFFFF" />
                <Text style={[top.linkText, active && top.linkTextActive]}>{tab.title}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={top.right}>
          {profile?.level ? <Text style={top.level}>{profile.level}</Text> : null}
          {profileIndex >= 0 ? (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: activeIndex === profileIndex }}
              accessibilityLabel="Profile"
              onPress={() => onSelect("profile", profileIndex)}
              style={(state) => [
                top.profile,
                (state as { hovered?: boolean }).hovered && top.linkHover,
                activeIndex === profileIndex && top.linkActive,
              ]}
            >
              <View style={top.avatar}>
                <Image source={LOTL_FACE} style={top.avatarLotl} accessibilityIgnoresInvertColors />
              </View>
              <Text style={top.linkText} numberOfLines={1}>
                {name || "Profile"}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const top = StyleSheet.create({
  root: { height: TOP_NAV_HEIGHT, justifyContent: "center", ...shadows.card },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  inner: {
    width: "100%",
    maxWidth: WIDE_CONTENT_WIDTH + 48,
    alignSelf: "center",
    paddingHorizontal: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: palette.paper,
    borderRadius: 999,
    paddingVertical: 4,
    paddingLeft: 6,
    paddingRight: 14,
    cursor: "pointer",
  },
  brandLotl: { width: 30, height: 30, resizeMode: "contain" },
  links: { flex: 1, flexDirection: "row", justifyContent: "center", gap: 6 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 999,
    cursor: "pointer",
  },
  linkHover: { backgroundColor: "rgba(255,255,255,0.14)" },
  linkActive: { backgroundColor: "rgba(255,255,255,0.22)" },
  linkText: { fontFamily: fonts.semibold, fontSize: 15, color: "#FFFFFF" },
  linkTextActive: { fontFamily: fonts.bold },
  right: { flexDirection: "row", alignItems: "center", gap: 10 },
  level: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.55)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  profile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 4,
    paddingRight: 12,
    height: 40,
    borderRadius: 999,
    maxWidth: 200,
    cursor: "pointer",
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: palette.paper,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarLotl: { width: 30, height: 30, resizeMode: "contain" },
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
