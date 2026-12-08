import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Wordmark } from "@/components/brand";
import { WIDE_CONTENT_WIDTH } from "@/hooks/use-layout";
import { fonts, palette } from "@/theme";

type Link = { label: string; href: string };

/** Every activity, grouped the way learners think about them (ADR-026, 7 Dec reference). */
const COLUMNS: { title: string; links: Link[] }[] = [
  {
    title: "Practise",
    links: [
      { label: "Talk with Lotl", href: "/chat" },
      { label: "Speaking practice", href: "/practice" },
      { label: "Roleplay and 3D café", href: "/roleplay" },
      { label: "Listening", href: "/listening" },
    ],
  },
  {
    title: "Revise",
    links: [
      { label: "Review cards", href: "/review" },
      { label: "My decks", href: "/decks" },
      { label: "Browse my cards", href: "/cards" },
      { label: "Read & mine", href: "/read" },
      { label: "Weak points", href: "/weak-points" },
    ],
  },
  {
    title: "Exam",
    links: [
      { label: "Mock test", href: "/cert" },
      { label: "Exam centre", href: "/exam" },
      { label: "Progress", href: "/progress" },
    ],
  },
  {
    title: "Your account",
    links: [
      { label: "Profile and settings", href: "/profile" },
      { label: "Tutors", href: "/tutors" },
      { label: "Alphabet lessons", href: "/kana" },
    ],
  },
];

/** The laptop layout's page footer: link columns, then the brand line. */
export function WebFooter() {
  return (
    <View style={styles.root} accessibilityRole="contentinfo">
      <View style={styles.inner}>
        <View style={styles.columns}>
          {COLUMNS.map((column) => (
            <View key={column.title} style={styles.column}>
              <Text style={styles.title} accessibilityRole="header">
                {column.title}
              </Text>
              {column.links.map((link) => (
                <Pressable
                  key={link.href}
                  accessibilityRole="link"
                  onPress={() => router.push(link.href as Href)}
                  style={(state) => [styles.link, (state as { hovered?: boolean }).hovered && styles.linkHover]}
                >
                  {(state) => (
                    <Text
                      style={[styles.linkText, (state as { hovered?: boolean }).hovered && styles.linkTextHover]}
                    >
                      {link.label}
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
          ))}
        </View>
        <View style={styles.bottom}>
          <Wordmark size={20} />
          <Text style={styles.small}>© 2026 Lotl · Speak it. Keep it.</Text>
          <Text style={styles.small}>Free and open source</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: "100%",
    marginTop: 40,
    backgroundColor: palette.paper,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    alignItems: "center",
  },
  inner: { width: "100%", maxWidth: WIDE_CONTENT_WIDTH, paddingHorizontal: 36, paddingTop: 36, paddingBottom: 24 },
  columns: { flexDirection: "row", flexWrap: "wrap", gap: 24 },
  column: { flex: 1, minWidth: 180, gap: 4 },
  title: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink, marginBottom: 6 },
  link: { paddingVertical: 4, alignSelf: "flex-start", cursor: "pointer" },
  linkHover: {},
  linkText: { fontFamily: fonts.medium, fontSize: 14, color: palette.muted },
  linkTextHover: { color: palette.roseDeep, textDecorationLine: "underline" },
  bottom: {
    marginTop: 28,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: palette.line,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 18,
  },
  small: { fontFamily: fonts.medium, fontSize: 13, color: palette.muted },
});
