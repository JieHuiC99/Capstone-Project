import { router, type Href } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Button, Card } from "@/components/ui";
import { fonts, palette, type } from "@/theme";

type Line = { from: "tutor" | "you"; text: string; meaning?: string; words?: string[] };

/** An example session (Japanese course), clearly labelled: it is not a real conversation. */
const EXAMPLE: Line[] = [
  { from: "tutor", text: "こんにちは！今日はレストランの言葉を練習しましょう。", meaning: "Hi! Today let's practise restaurant words." },
  { from: "tutor", text: "Word list: At the restaurant", words: ["メニュー · menu", "注文 · order", "お水 · water", "おいしい · tasty"] },
  { from: "you", text: "はい、お願いします！", meaning: "Yes, please!" },
  { from: "tutor", text: "いいですね！「お水をください」と言ってみてください。", meaning: "Great! Try saying 'Water, please.'" },
  { from: "you", text: "お水をください。", meaning: "Water, please." },
  { from: "tutor", text: "Tip: your ください was clear. Next time, add すみません first to sound polite.", meaning: undefined },
];

/**
 * What a session with a human tutor looks like, from the learner's side (13 Dec, for the demo
 * where only one account is at hand). It is an example, labelled as one; the real features are
 * the link with a tutor, the word lists they send, and a live room opened with them.
 */
export function TutorPreview({ linkedTutor }: { linkedTutor: boolean }) {
  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.head}>
        <Text style={styles.title}>A session with your tutor</Text>
        <Text style={styles.badge}>Example</Text>
      </View>
      <Text style={type.micro}>
        This is a sample of what you and your tutor see. Your tutor sends word lists and tips, and you practise together in a live room.
      </Text>
      {EXAMPLE.map((line, i) => (
        <View key={i} style={[styles.bubble, line.from === "you" ? styles.you : styles.tutor]}>
          <Text style={styles.who}>{line.from === "you" ? "You" : "Tutor"}</Text>
          <Text style={styles.text}>{line.text}</Text>
          {line.meaning ? <Text style={styles.meaning}>{line.meaning}</Text> : null}
          {line.words ? (
            <View style={styles.words}>
              {line.words.map((w) => (
                <Text key={w} style={styles.word}>
                  {w}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ))}
      <Button
        title={linkedTutor ? "Start a live session with your tutor" : "Try a live room"}
        icon="radio-outline"
        variant="secondary"
        onPress={() => router.push("/live" as Href)}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  badge: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: palette.roseDeep,
    backgroundColor: palette.roseSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
    textTransform: "uppercase",
  },
  bubble: { maxWidth: "86%", padding: 10, borderRadius: 14, gap: 3 },
  tutor: { alignSelf: "flex-start", backgroundColor: "#F3F6FA", borderTopLeftRadius: 4 },
  you: { alignSelf: "flex-end", backgroundColor: palette.roseSoft, borderTopRightRadius: 4 },
  who: { fontFamily: fonts.bold, fontSize: 11, color: palette.muted },
  text: { fontFamily: fonts.semibold, fontSize: 15, color: palette.ink },
  meaning: { fontFamily: fonts.medium, fontSize: 13, color: palette.turquoiseDeep },
  words: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  word: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: palette.ink,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: "hidden",
  },
});
