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

import { fonts, MAX_CONTENT_WIDTH, palette, shadows } from "@/theme";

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
          color={active ? palette.purple : palette.muted}
        />
      </Animated.View>
      <Text style={[styles.label, active && styles.labelActive]}>{tab.title}</Text>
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
      <View
        style={[styles.bar, shadows.lift]}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width - 12)}
        accessibilityRole="tablist"
      >
        {width > 0 ? (
          <Animated.View style={[styles.pill, { width: slot - 8 }, pill]} pointerEvents="none" />
        ) : null}
        {tabs.map((tab, index) => (
          <TabButton
            key={tab.name}
            tab={tab}
            active={index === activeIndex}
            onPress={() => onSelect(tab.name, index)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { paddingHorizontal: 12, paddingTop: 6, backgroundColor: "transparent", alignItems: "center" },
  bar: {
    flexDirection: "row",
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    backgroundColor: palette.paper,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: palette.line,
    padding: 6,
  },
  pill: {
    position: "absolute",
    top: 6,
    bottom: 6,
    left: 10,
    borderRadius: 20,
    backgroundColor: palette.purpleSoft,
  },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 7, gap: 2 },
  label: { fontFamily: fonts.semibold, fontSize: 11, color: palette.muted },
  labelActive: { color: palette.purpleDeep },
});
