import Ionicons from "@expo/vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StyleSheet, Text, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { FadeUp } from "@/components/motion";
import { Body, Button, Card, Eyebrow, Screen } from "@/components/ui";
import { fonts, palette, type } from "@/theme";

/** Where "I have read how flashcards work" is remembered on this device. */
export const STUDY_INTRO_KEY = "lotl.study-intro-seen";

export const hasSeenStudyIntro = () =>
  AsyncStorage.getItem(STUDY_INTRO_KEY)
    .then((v) => v === "1")
    .catch(() => false);
export const markStudyIntroSeen = () => AsyncStorage.setItem(STUDY_INTRO_KEY, "1").catch(() => undefined);

/** What the four buttons mean, in the learner's words (15 Dec: "what do Again/Hard/Good/Easy mean?"). */
export const BUTTON_MEANINGS: { label: string; meaning: string; color: string }[] = [
  { label: "Again", meaning: "You forgot it. It comes back very soon.", color: palette.danger },
  { label: "Hard", meaning: "You remembered, but it took effort. It comes back sooner.", color: palette.warn },
  { label: "Good", meaning: "You remembered it. It comes back after a little while.", color: palette.turquoiseDeep },
  { label: "Easy", meaning: "No problem at all. It comes back much later.", color: palette.rose },
];

const STEPS = [
  "Look at the card and try to remember what it means before you peek.",
  "Tap Show answer to check yourself.",
  "Tell Lotl how it went with the four buttons.",
];

const BENEFITS = [
  "Words stay in your memory for good, not just until tomorrow.",
  "A few minutes a day is enough. It works better than one long cram.",
  "You skip what you already know and spend your time on what is slipping away.",
];

/**
 * Shown before the first flashcard session (and from "How does this work?"): how a card works,
 * what the buttons mean, why cards repeat and what the learner gets from it.
 */
export function StudyIntro({ onStart, startLabel = "Got it, start studying" }: { onStart: () => void; startLabel?: string }) {
  return (
    <Screen>
      <FadeUp style={styles.head}>
        <Lotl emotion="happy" size="sm" decorative />
        <View style={{ flex: 1, gap: 2 }}>
          <Eyebrow>Before you start</Eyebrow>
          <Text style={type.h1}>How flashcards work</Text>
        </View>
      </FadeUp>

      <Card style={styles.card}>
        <Text style={styles.section}>Each card, in three steps</Text>
        {STEPS.map((step, i) => (
          <View key={step} style={styles.row}>
            <Text style={styles.number}>{i + 1}</Text>
            <Text style={styles.text}>{step}</Text>
          </View>
        ))}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.section}>What the buttons mean</Text>
        {BUTTON_MEANINGS.map((b) => (
          <View key={b.label} style={styles.row}>
            <Text style={[styles.button, { color: b.color }]}>{b.label}</Text>
            <Text style={styles.text}>{b.meaning}</Text>
          </View>
        ))}
        <Text style={type.micro}>The time under each button tells you when you will see the card again.</Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.section}>Why do cards repeat?</Text>
        <Body>
          You forget new words quickly, but every time you remember one just before it fades, you hold it for longer.
          Lotl works out the right moment for each card: hard words come back soon, easy ones weeks later.
        </Body>
        <Text style={styles.section}>What you get</Text>
        {BENEFITS.map((b) => (
          <View key={b} style={styles.row}>
            <Ionicons name="checkmark-circle" size={20} color={palette.turquoiseDeep} />
            <Text style={styles.text}>{b}</Text>
          </View>
        ))}
        <Text style={type.micro}>Be honest with the buttons. That is how Lotl knows what to show you next.</Text>
      </Card>

      <Button title={startLabel} onPress={onStart} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  card: { gap: 10 },
  section: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  number: { fontFamily: fonts.bold, fontSize: 15, color: palette.rose, width: 18 },
  button: { fontFamily: fonts.bold, fontSize: 15, width: 56 },
  text: { flex: 1, fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: palette.ink },
});
