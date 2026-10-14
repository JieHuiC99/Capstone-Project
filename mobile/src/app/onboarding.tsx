import { useState } from "react";

import { Body, Button, ChoiceGroup, ErrorMessage, Field, Screen, Title } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { LEVELS, type Level } from "@/lib/profile";
import { useProfile } from "@/providers/profile-provider";

/** FR-AUTH-03: first-run onboarding asks for the learner's JLPT level. */
export default function OnboardingScreen() {
  const { profile, update } = useProfile();
  const [level, setLevel] = useState<Level | undefined>(undefined);
  const [name, setName] = useState(profile?.display_name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    if (!level) return setError("Choose your level to continue.");
    setBusy(true);
    try {
      // Once the profile has a level, the navigator moves to the home screen.
      await update({ level, display_name: name.trim() });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>Let&apos;s set your goal</Title>
      <Body>
        Choose the JLPT level you are working towards. Your practice and flashcards will match it.
        You can change this later in your profile.
      </Body>
      <ChoiceGroup options={LEVELS} value={level} onChange={setLevel} />
      <Field
        label="What should we call you? (optional)"
        value={name}
        onChangeText={setName}
        maxLength={50}
        autoComplete="name"
      />
      <ErrorMessage message={error} />
      <Button title="Start learning" onPress={save} loading={busy} />
    </Screen>
  );
}
