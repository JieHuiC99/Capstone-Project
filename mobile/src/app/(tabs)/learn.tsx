import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Body, colors, Screen, Title } from "@/components/ui";

type Activity = {
  href: Href;
  title: string;
  description: string;
  icon: ComponentProps<typeof Ionicons>["name"];
};

const ACTIVITIES: Activity[] = [
  {
    href: "/chat",
    title: "Conversation",
    description: "Chat by text or voice; get grammar feedback and save new words.",
    icon: "chatbubbles-outline",
  },
  {
    href: "/roleplay",
    title: "Roleplay",
    description: "Order at a café or ask for directions, step by step.",
    icon: "people-outline",
  },
  {
    href: "/practice",
    title: "Speaking practice",
    description: "Read sentences aloud and see which words were recognised.",
    icon: "mic-outline",
  },
  {
    href: "/cert",
    title: "Mock test",
    description: "20 JLPT-style questions and 2 translations, scored instantly.",
    icon: "document-text-outline",
  },
];

/** All practice activities in one place (Learn tab). */
export default function LearnScreen() {
  return (
    <Screen>
      <Title>What would you like to practise?</Title>
      <Body>Everything here works by text; conversation and roleplay also work by voice.</Body>
      {ACTIVITIES.map((activity) => (
        <Pressable
          key={activity.title}
          accessibilityRole="button"
          accessibilityLabel={`${activity.title}. ${activity.description}`}
          onPress={() => router.push(activity.href)}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
          <View style={styles.icon}>
            <Ionicons name={activity.icon} size={26} color={colors.primary} />
          </View>
          <View style={styles.text}>
            <Text style={styles.title}>{activity.title}</Text>
            <Text style={styles.description}>{activity.description}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    minHeight: 76,
  },
  pressed: { opacity: 0.7 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.selected,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: "600", color: colors.text },
  description: { fontSize: 14, lineHeight: 19, color: colors.muted },
});
