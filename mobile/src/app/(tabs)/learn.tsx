import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useRef, type ComponentProps, type ComponentRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { useFeatures } from "@/lib/features";
import { offers } from "@/lib/offers";
import { useProfile } from "@/providers/profile-provider";
import { Body, Chip, Eyebrow, Grid, PageHeader, PressCard, Screen } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { fonts, palette, type } from "@/theme";

type Activity = {
  href: Href;
  title: string;
  description: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  colors: readonly [string, string];
  tag?: string;
  group: Group;
  /** Rough length of one session, shown on the card (sets expectations). */
  minutes: number;
  /** Shown only when the server offers it (GET /api/features/). */
  feature?: "ar" | "live_rooms";
};

type Group = "speak" | "read" | "explore" | "exam";

/** 16 Dec feedback: too many features. These three are the heart of the app and come first. */
const MAIN: string[] = ["Talk with Lotl", "3D roleplay"];

/** Gestalt grouping: activities by skill, so the list reads as four short sets, not twelve rows. */
const GROUPS: { key: Group; title: string; line: string }[] = [
  { key: "speak", title: "Speak", line: "Talk, roleplay and practise pronunciation" },
  { key: "read", title: "Writing", line: "Learn the alphabet and sounds first" },
  { key: "explore", title: "Explore", line: "Learn from the world around you" },
  { key: "exam", title: "Exam", line: "Plan for the certification and test yourself" },
];

const ACTIVITIES: Activity[] = [
  {
    href: "/live" as Href,
    group: "speak",
    minutes: 10,
    title: "Talk live",
    description: "Talk with a partner by text or voice; Lotl gives the topic, hints and private tips.",
    icon: "radio-outline",
    colors: [palette.turquoiseDeep, palette.rose],
    tag: "Live",
    feature: "live_rooms",
  },
  {
    href: "/ar" as Href,
    group: "explore",
    minutes: 5,
    title: "Look & label",
    description: "Point your camera at things and Lotl names them live, in the language you are learning.",
    icon: "camera-outline",
    colors: [palette.rose, palette.turquoise],
    feature: "ar",
  },
  {
    href: "/exam" as Href,
    group: "exam",
    minutes: 5,
    title: "Exam centre",
    description: "Set your exam date, see what you will know on the day, and mark real past papers.",
    icon: "school-outline",
    colors: [palette.roseDeep, palette.lotlCoral],
    tag: "Exam",
  },
  {
    href: "/kana" as Href,
    group: "read",
    minutes: 10,
    title: "Hiragana & katakana",
    description: "New to Japanese? Learn the two alphabets with a chart, sounds and a quiz.",
    icon: "text-outline",
    colors: [palette.turquoise, palette.turquoiseLight],
    tag: "Beginners",
  },
  {
    href: "/chat",
    group: "speak",
    minutes: 5,
    title: "Talk with Lotl",
    description: "Speak (press and hold) or type; grammar tips, subtitles and new words to save.",
    icon: "chatbubbles-outline",
    colors: [palette.rose, palette.lotlCoral],
  },
  {
    href: "/tutors" as Href,
    group: "explore",
    minutes: 3,
    title: "Tutors",
    description: "Share your progress with your tutor and add the word lists they send.",
    icon: "people-outline",
    colors: [palette.turquoiseDeep, palette.lotlCoral],
  },
  {
    // One 3D roleplay (10 Dec): the street, with the café entered through its door.
    href: "/street" as Href,
    group: "speak",
    minutes: 10,
    title: "3D roleplay",
    description: "Walk Lotl Street, read the signs, ask the way, then step into the café to order.",
    icon: "cafe-outline",
    colors: [palette.lotlCoral, palette.turquoise],
  },
  {
    href: "/cert",
    group: "exam",
    minutes: 20,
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

/** All practice activities in one place (Learn tab), grouped by skill; a grid on laptops. */
export default function LearnScreen() {
  const language = useProfile().profile?.target_language ?? "ja";
  const features = useFeatures();
  // The alphabet entry follows the language: kana for Japanese, Hangul for Korean, none for
  // languages written in the Latin alphabet.
  const all = ACTIVITIES.flatMap((a) => {
    if (a.feature && !offers(features, a.feature)) return []; // camera AR or live rooms off on this server
    if (a.title !== "Hiragana & katakana" || language === "ja") return [a];
    const alphabet = ALPHABETS[language];
    return alphabet ? [{ ...a, ...alphabet }] : [];
  });
  const main = all.filter((a) => MAIN.includes(a.title));
  const activities = all.filter((a) => !MAIN.includes(a.title));
  const { wide, columns } = useLayout();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Phone: chips that jump to each group (long list, so let the learner skip ahead).
  const groupY = useRef<Partial<Record<Group, number>>>({});
  const present = GROUPS.filter((g) => activities.some((a) => a.group === g.key));
  let index = 0;
  return (
    <Screen wide scrollRef={scroll}>
      <PageHeader title="Learn" />
      <FadeUp>
        {wide ? <Eyebrow>Learn</Eyebrow> : null}
        <Text style={wide ? type.mega : type.h2}>What would you like to practise?</Text>
        <Body>New here? Start with the three main features. The rest are extras for when you want more.</Body>
      </FadeUp>
      <View style={styles.group} testID="main-features">
        <FadeUp index={index++} style={styles.groupHead}>
          <Text style={type.h2}>Main features</Text>
          <Text style={type.micro}>Start here: these three do the most for your learning</Text>
        </FadeUp>
        <Grid columns={wide ? Math.min(columns, 3) : 1} gap={12}>
          {[
            {
              href: "/review" as Href,
              title: "Flashcards",
              description: "Short daily sessions: each word comes back just before you forget it.",
              icon: "albums-outline" as const,
              colors: [palette.rose, palette.roseDeep] as const,
              minutes: 5,
            },
            ...main,
          ].map((activity) => (
            <FadeUp key={activity.title} index={index++} style={{ flex: 1 }}>
              <PressCard
                accessibilityLabel={`${activity.title}, about ${activity.minutes} minutes. ${activity.description}`}
                onPress={() => router.push(activity.href)}
                style={styles.mainCard}
              >
                <LinearGradient colors={activity.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.icon}>
                  <Ionicons name={activity.icon} size={26} color="#FFFFFF" />
                </LinearGradient>
                <View style={styles.text}>
                  <Text style={type.h3}>{activity.title}</Text>
                  <Text style={[type.body, { fontSize: 14, lineHeight: 19 }]}>{activity.description}</Text>
                  <Text style={styles.minutes}>
                    <Ionicons name="time-outline" size={12} color={palette.muted} /> ~{activity.minutes} min
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={palette.muted} />
              </PressCard>
            </FadeUp>
          ))}
        </Grid>
      </View>
      {!wide && present.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.jump}>
          {present.map((g) => (
            <Chip
              key={g.key}
              label={g.title}
              tone={g.key === "explore" ? "turquoise" : g.key === "exam" ? "sun" : "rose"}
              onPress={() => scroll.current?.scrollTo({ y: Math.max(0, (groupY.current[g.key] ?? 0) + 10), animated: true })}
            />
          ))}
        </ScrollView>
      ) : null}
      {GROUPS.map((group) => {
        const items = activities.filter((a) => a.group === group.key);
        if (!items.length) return null;
        return (
          <View
            key={group.key}
            style={styles.group}
            onLayout={(e) => {
              groupY.current[group.key] = e.nativeEvent.layout.y;
            }}
          >
            <FadeUp index={index++} style={styles.groupHead}>
              <Text style={type.h2}>{group.title}</Text>
              <Text style={type.micro}>{group.line}</Text>
            </FadeUp>
            <Grid columns={wide ? columns : 2} gap={12}>
              {items.map((activity) => (
                <FadeUp key={activity.title} index={index++} style={{ flex: 1 }}>
                  <PressCard
                    accessibilityLabel={`${activity.title}, about ${activity.minutes} minutes. ${activity.description}`}
                    onPress={() => router.push(activity.href)}
                    style={wide ? [styles.card, styles.cardWide] : styles.tile}
                  >
                    <LinearGradient colors={activity.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.icon}>
                      <Ionicons name={activity.icon} size={24} color="#FFFFFF" />
                    </LinearGradient>
                    <View style={styles.text}>
                      <View style={styles.titleRow}>
                        <Text style={wide ? type.h3 : styles.tileTitle}>{activity.title}</Text>
                        {activity.tag ? <Text style={styles.tag}>{activity.tag}</Text> : null}
                      </View>
                      {/* Phones show the title alone (recognition over reading); the label keeps the full text. */}
                      {wide ? (
                        <Text style={[type.body, { fontSize: 14, lineHeight: 19 }]} numberOfLines={2}>
                          {activity.description}
                        </Text>
                      ) : null}
                      <Text style={styles.minutes}>
                        <Ionicons name="time-outline" size={12} color={palette.muted} /> ~{activity.minutes} min
                      </Text>
                    </View>
                    {wide ? <Ionicons name="chevron-forward" size={20} color={palette.muted} /> : null}
                  </PressCard>
                </FadeUp>
              ))}
            </Grid>
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  mainCard: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 96, borderWidth: 2, borderColor: palette.rose },
  groupHead: { flexDirection: "row", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginTop: 6 },
  card: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 84 },
  // Every tile in a grid has the same size (7 Dec feedback): fixed height, two-line descriptions.
  cardWide: { flex: 1, height: 124 },
  tile: { flex: 1, gap: 10, height: 132, padding: 14 },
  tileTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: palette.ink },
  jump: { gap: 8, paddingVertical: 2 },
  minutes: { fontFamily: fonts.semibold, fontSize: 12, color: palette.muted, marginTop: 2 },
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
