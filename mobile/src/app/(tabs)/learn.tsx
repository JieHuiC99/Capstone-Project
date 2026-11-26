import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { useFeatures } from "@/lib/features";
import { useProfile } from "@/providers/profile-provider";
import { Body, Eyebrow, PressCard, Screen } from "@/components/ui";
import { fonts, palette, type } from "@/theme";

type Activity = {
  href: Href;
  title: string;
  description: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  colors: readonly [string, string];
  tag?: string;
  /** Shown only when the server offers it (GET /api/features/). */
  feature?: "ar" | "live_rooms";
};

const ACTIVITIES: Activity[] = [
  {
    href: "/live" as Href,
    title: "Talk live",
    description: "Talk with a partner by text or voice; Lotl gives the topic, hints and private tips.",
    icon: "radio-outline",
    colors: [palette.turquoiseDeep, palette.rose],
    tag: "Live",
    feature: "live_rooms",
  },
  {
    href: "/ar" as Href,
    title: "Look & label",
    description: "Point your camera at things: Lotl names them, hunts due words and hears you say them.",
    icon: "camera-outline",
    colors: [palette.rose, palette.turquoise],
    tag: "Camera",
    feature: "ar",
  },
  {
    href: "/exam" as Href,
    title: "Exam centre",
    description: "Set your exam date, see what you will know on the day, and mark real past papers.",
    icon: "school-outline",
    colors: [palette.roseDeep, palette.lotlCoral],
    tag: "Exam",
  },
  {
    href: "/kana" as Href,
    title: "Hiragana & katakana",
    description: "New to Japanese? Learn the two alphabets with a chart, sounds and a quiz.",
    icon: "text-outline",
    colors: [palette.turquoise, palette.turquoiseLight],
    tag: "Beginners",
  },
  {
    href: "/chat",
    title: "Conversation",
    description: "Chat by text or voice; get grammar feedback and save new words.",
    icon: "chatbubbles-outline",
    colors: [palette.rose, palette.lotlCoral],
  },
  {
    href: "/tutors" as Href,
    title: "Tutors",
    description: "Share your progress with a tutor, get word lists, or request a lesson (demo, no payment).",
    icon: "people-outline",
    colors: [palette.turquoiseDeep, palette.lotlCoral],
  },
  {
    href: "/read" as Href,
    title: "Read & mine",
    description: "Read a text, tap new words and turn them into cards with their sentence.",
    icon: "book-outline",
    colors: [palette.roseDeep, palette.rose],
    tag: "New",
  },
  {
    href: "/roleplay",
    title: "Roleplay",
    description: "Order at a café or ask for directions, step by step.",
    icon: "cafe-outline",
    colors: [palette.lotlCoral, palette.blush],
  },
  {
    href: "/practice",
    title: "Speaking practice",
    description: "Read sentences aloud and see which words were recognised.",
    icon: "mic-outline",
    colors: [palette.turquoiseDeep, palette.turquoise],
  },
  {
    href: "/shadowing" as Href,
    title: "Shadowing",
    description: "Hear a sentence and repeat it straight away, three rounds, scored word by word.",
    icon: "repeat-outline",
    colors: [palette.turquoise, palette.rose],
  },
  {
    href: "/listening" as Href,
    title: "Listening",
    description: "Hear a sentence and type what you heard.",
    icon: "ear-outline",
    colors: [palette.blush, palette.turquoiseLight],
  },
  {
    href: "/cert",
    title: "Mock test",
    description: "20 exam-style questions and 2 translations, scored instantly.",
    icon: "document-text-outline",
    colors: [palette.amber, palette.sun],
  },
];

const ALPHABETS: Record<string, Pick<Activity, "title" | "description">> = {
  ko: { title: "Hangul 한글", description: "New to Korean? Learn the letters and how they join into syllable blocks." },
  zh: { title: "Pinyin and tones 拼音", description: "New to Chinese? Learn the sounds of Mandarin and hear the four tones." },
};

/** All practice activities in one place (Learn tab). */
export default function LearnScreen() {
  const language = useProfile().profile?.target_language ?? "ja";
  const features = useFeatures();
  // The alphabet entry follows the language: kana for Japanese, Hangul for Korean, none for
  // languages written in the Latin alphabet.
  const activities = ACTIVITIES.flatMap((a) => {
    if (a.feature && !features[a.feature]) return []; // camera AR or live rooms off on this server
    if (a.title !== "Hiragana & katakana" || language === "ja") return [a];
    const alphabet = ALPHABETS[language];
    return alphabet ? [{ ...a, ...alphabet }] : [];
  });
  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Learn</Eyebrow>
        <Text style={type.h1}>What would you like to practise?</Text>
        <Body>Everything works by text; conversation and roleplay also work by voice.</Body>
      </FadeUp>
      {activities.map((activity, i) => (
        <FadeUp key={activity.title} index={i + 1}>
          <PressCard
            accessibilityLabel={`${activity.title}. ${activity.description}`}
            onPress={() => router.push(activity.href)}
            style={styles.card}
          >
            <LinearGradient colors={activity.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.icon}>
              <Ionicons name={activity.icon} size={24} color="#FFFFFF" />
            </LinearGradient>
            <View style={styles.text}>
              <View style={styles.titleRow}>
                <Text style={type.h3}>{activity.title}</Text>
                {activity.tag ? <Text style={styles.tag}>{activity.tag}</Text> : null}
              </View>
              <Text style={[type.body, { fontSize: 14, lineHeight: 19 }]}>{activity.description}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={palette.muted} />
          </PressCard>
        </FadeUp>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 84 },
  icon: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 3 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  tag: {
    fontSize: 11,
    fontFamily: fonts.black,
    color: palette.ink,
    backgroundColor: palette.turquoiseSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: "hidden",
  },
});
