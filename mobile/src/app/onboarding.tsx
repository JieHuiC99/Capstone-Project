import { useState } from "react";
import { Text, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { FadeUp } from "@/components/motion";
import { Body, Button, Card, ChoiceGroup, ErrorMessage, Eyebrow, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { LEVELS_BY_LANGUAGE, type Level } from "@/lib/profile";
import { useProfile } from "@/providers/profile-provider";
import { type } from "@/theme";

const LEVEL_ICON = ["leaf-outline", "flower-outline"] as const; // first and second level

const KANA_OPTIONS = [
  {
    value: "yes" as const,
    label: "Yes, I can read hiragana",
    description: "Start with N5 words straight away.",
    icon: "checkmark-circle-outline" as const,
  },
  {
    value: "no" as const,
    label: "Not yet: start me with kana",
    description: "Learn hiragana and katakana first, then words.",
    glyph: "あ",
  },
];

/** FR-AUTH-03: first-run onboarding asks for the level (and, for beginners, kana first). */
export default function OnboardingScreen() {
  const { profile, update } = useProfile();
  const [level, setLevel] = useState<Level | undefined>(undefined);
  const language = profile?.target_language ?? "ja";
  const levels = LEVELS_BY_LANGUAGE[language];
  const [readsKana, setReadsKana] = useState<"yes" | "no" | undefined>(undefined);
  const [name, setName] = useState(profile?.display_name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    if (!level) return setError("Choose your level to continue.");
    if (language === "ja" && !readsKana) {
      return setError("Tell us whether you can read hiragana yet.");
    }
    setBusy(true);
    try {
      // Once the profile has a level, the navigator moves on to the walkthrough.
      await update({ level, display_name: name.trim(), study_kana: readsKana === "no" });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <FadeUp style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Eyebrow>Step 1 of 2</Eyebrow>
          <Text style={type.h1}>Let&apos;s set your goal</Text>
        </View>
        <Lotl emotion="happy" size="md" decorative />
      </FadeUp>
      <Body>
        Choose the level you are working towards. Your practice and flashcards will match it. You can
        change this later in your profile.
      </Body>
      <ChoiceGroup
        options={levels.map((l, i) => ({ ...l, icon: LEVEL_ICON[i] ?? LEVEL_ICON[1] }))}
        value={level}
        onChange={setLevel}
      />
      {language === "ja" ? (
        <>
          <FadeUp index={3}>
            <Text style={type.h2}>Can you read hiragana yet?</Text>
          </FadeUp>
          <ChoiceGroup options={KANA_OPTIONS} value={readsKana} onChange={setReadsKana} />
        </>
      ) : null}
      <FadeUp index={5}>
        <Card>
          <Field
            label="What should we call you? (optional)"
            value={name}
            onChangeText={setName}
            maxLength={50}
            autoComplete="name"
          />
        </Card>
      </FadeUp>
      <ErrorMessage message={error} />
      <Button title="Start learning" onPress={save} loading={busy} />
    </Screen>
  );
}
