import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Button, Card } from "@/components/ui";
import {
  currentLearningLanguage,
  LANGUAGE_NAMES,
  LOCALES,
  resetVoiceCache,
  speakIn,
  voiceStatus,
  type VoiceStatus,
} from "@/lib/speech";
import { fonts, palette, type } from "@/theme";

const TEST_PHRASE: Record<string, string> = {
  ja: "こんにちは。あいうえお。",
  ko: "안녕하세요. 가나다라.",
  zh: "你好。我是学生。",
  en: "Hello. Nice to meet you.",
};

/** Where to install a voice, for the device the app is running on. */
export function installVoiceSteps(name: string): string {
  if (Platform.OS === "web") {
    return (
      `Use Chrome or Edge (they include online voices), or add one in Windows: Settings → Time & ` +
      `language → Speech → Add voices → ${name}. Then reload this page.`
    );
  }
  return (
    `Settings → Accessibility → Text-to-speech output → Preferred engine: Google → engine ` +
    `settings → Install voice data → ${name}. Then come back and tap Test voice.`
  );
}

/**
 * Shown when the phone has no text-to-speech voice for the language, with the steps to install
 * one. Without it the app stays silent rather than reading with another language's sounds.
 * `language` defaults to the one the learner is studying; kana screens pass "ja".
 */
export function VoiceNotice({ language }: { language?: string }) {
  const code = language ?? currentLearningLanguage();
  const locale = LOCALES[code] ?? "ja-JP";
  const name = LANGUAGE_NAMES[code] ?? "Japanese";
  const [status, setStatus] = useState<VoiceStatus>("unknown");
  const [tested, setTested] = useState<boolean | null>(null);

  useEffect(() => {
    void voiceStatus(locale).then(setStatus);
  }, [locale]);

  if (status !== "missing") return null;

  async function test() {
    resetVoiceCache();
    const spoke = await speakIn(locale, TEST_PHRASE[code] ?? TEST_PHRASE.ja);
    setTested(spoke);
    if (spoke) setStatus("ok");
  }

  return (
    <FadeUp>
      <Card tint={palette.warnSoft} style={styles.card}>
        <View style={styles.head}>
          <Ionicons name="volume-mute-outline" size={20} color={palette.warn} />
          <Text style={[type.h3, { flexShrink: 1 }]}>Install a {name} voice</Text>
        </View>
        <Text style={[type.body, styles.text]}>
          This device has no {name} voice, so sounds are switched off (rather than read with the
          wrong language).
        </Text>
        <Text style={styles.steps}>{installVoiceSteps(name)}</Text>
        <Button title="Test voice" variant="secondary" onPress={() => void test()} />
        {tested === false ? (
          <Text style={[type.micro, { color: palette.warn }]}>Still no {name} voice found.</Text>
        ) : null}
      </Card>
    </FadeUp>
  );
}

/** Kana screens: always about the Japanese voice. */
export const JapaneseVoiceNotice = () => <VoiceNotice language="ja" />;

const styles = StyleSheet.create({
  card: { borderColor: palette.warnLine },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { fontSize: 14 },
  steps: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 19, color: palette.ink },
});
