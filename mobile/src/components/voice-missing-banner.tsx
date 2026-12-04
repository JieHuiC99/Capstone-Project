import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { installVoiceSteps } from "@/components/voice-notice";
import { LANGUAGE_NAMES, onVoiceMissing } from "@/lib/speech";
import { fonts, palette } from "@/theme";

const SHOW_MS = 7000;

/**
 * Every Listen button in the app is silent when the device has no voice for the language (it
 * never reads with another language's sounds). This banner says so the moment it happens,
 * with the steps to install one, instead of leaving the learner tapping a mute button.
 */
export function VoiceMissingBanner() {
  const insets = useSafeAreaInsets();
  const [language, setLanguage] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = onVoiceMissing((locale) => {
      setLanguage(LANGUAGE_NAMES[locale.slice(0, 2).toLowerCase()] ?? locale);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setLanguage(null), SHOW_MS);
    });
    return () => {
      stop();
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (!language) return null;
  return (
    <View
      style={[styles.wrap, { bottom: insets.bottom + 84 }]}
      pointerEvents="box-none"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Pressable
        style={styles.banner}
        onPress={() => setLanguage(null)}
        accessibilityLabel={`No ${language} voice on this device. Tap to close.`}
      >
        <Ionicons name="volume-mute-outline" size={20} color={palette.warn} />
        <View style={styles.texts}>
          <Text style={styles.title}>No {language} voice on this device</Text>
          <Text style={styles.text}>{installVoiceSteps(language)}</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 12, right: 12, alignItems: "center" },
  banner: {
    width: "100%",
    maxWidth: 520,
    flexDirection: "row",
    gap: 10,
    padding: 12,
    borderRadius: 16,
    backgroundColor: palette.warnSoft,
    borderWidth: 1,
    borderColor: palette.warnLine,
  },
  texts: { flex: 1, gap: 2 },
  title: { fontFamily: fonts.bold, fontSize: 14, color: palette.ink },
  text: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: palette.ink },
});
