import { router, type Href } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";

import { Chip } from "@/components/ui";
import { NATIVE_NAME } from "@/lib/languages";
import type { LanguageCode } from "@/lib/profile";
import { useProfile } from "@/providers/profile-provider";

/**
 * FR-LANG-05: the languages this learner studies, as chips at the top of Home. Tapping one
 * switches everything (cards, chat, stats) to that language; its level is remembered on the
 * server, so switching back never repeats onboarding. "+ Add" opens Profile to pick a new one.
 */
export function LanguageSwitcher() {
  const { profile, update } = useProfile();
  const [busy, setBusy] = useState<LanguageCode | null>(null);
  if (!profile) return null;
  const studied = profile.studied_languages?.length ? profile.studied_languages : [profile.target_language];

  async function choose(code: LanguageCode) {
    if (code === profile?.target_language || busy) return;
    setBusy(code);
    try {
      await update({ target_language: code });
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityLabel="Languages you are learning"
    >
      {studied.map((code) => (
        <Chip
          key={code}
          label={NATIVE_NAME[code] ?? code}
          selected={code === profile.target_language}
          onPress={() => void choose(code)}
        />
      ))}
      <Chip label="Add" icon="add" tone="turquoise" onPress={() => router.push("/profile" as Href)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingVertical: 2 },
});
