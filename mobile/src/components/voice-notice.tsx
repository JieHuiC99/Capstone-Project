import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Button, Card } from "@/components/ui";
import { japaneseVoiceStatus, resetVoiceCache, speakJapanese, type VoiceStatus } from "@/lib/speech";
import { fonts, palette, type } from "@/theme";

/**
 * Shown when the phone has no Japanese text-to-speech voice, with the steps to install one.
 * Without it the app stays silent rather than reading Japanese with English sounds.
 */
export function JapaneseVoiceNotice() {
  const [status, setStatus] = useState<VoiceStatus>("unknown");
  const [tested, setTested] = useState<boolean | null>(null);

  useEffect(() => {
    void japaneseVoiceStatus().then(setStatus);
  }, []);

  if (status !== "missing") return null;

  async function test() {
    resetVoiceCache();
    const spoke = await speakJapanese("こんにちは。あいうえお。");
    setTested(spoke);
    if (spoke) setStatus("ok");
  }

  return (
    <FadeUp>
      <Card tint={palette.warnSoft} style={styles.card}>
        <View style={styles.head}>
          <Ionicons name="volume-mute-outline" size={20} color={palette.warn} />
          <Text style={type.h3}>Install a Japanese voice</Text>
        </View>
        <Text style={[type.body, styles.text]}>
          Your phone has no Japanese voice, so sounds are switched off (rather than read in English).
        </Text>
        <Text style={styles.steps}>
          Settings → Accessibility → Text-to-speech output → Preferred engine: Google → engine settings → Install
          voice data → 日本語 (Japanese). Then come back and tap Test voice.
        </Text>
        <Button title="Test voice" variant="secondary" onPress={() => void test()} />
        {tested === false ? (
          <Text style={[type.micro, { color: palette.warn }]}>Still no Japanese voice found.</Text>
        ) : null}
      </Card>
    </FadeUp>
  );
}

const styles = StyleSheet.create({
  card: { borderColor: "#F3D7AE" },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { fontSize: 14 },
  steps: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 19, color: palette.ink },
});
