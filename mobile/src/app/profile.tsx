import { useState } from "react";
import { StyleSheet, Text } from "react-native";

import {
  Body,
  Button,
  ChoiceGroup,
  colors,
  ErrorMessage,
  Field,
  Screen,
  Title,
} from "@/components/ui";
import { ApiError, errorMessage } from "@/lib/api";
import { LEVELS, type Level } from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import { useProfile } from "@/providers/profile-provider";

const RETENTION_OPTIONS = [
  { value: 0.8, label: "80%", description: "Fewer reviews; you will forget more often." },
  { value: 0.85, label: "85%", description: "A lighter review load." },
  { value: 0.9, label: "90% (recommended)", description: "A good balance of effort and memory." },
  { value: 0.95, label: "95%", description: "Many more reviews for stronger recall." },
];

/** FR-AUTH-02: view and edit the profile stored by the Django API. */
export default function ProfileScreen() {
  const { profile, update } = useProfile();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [level, setLevel] = useState<Level | undefined>(profile?.level || undefined);
  const [retention, setRetention] = useState(profile?.desired_retention ?? 0.9);
  const [error, setError] = useState<ApiError | string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!profile) return null;
  const fieldError = (field: string) =>
    error instanceof ApiError ? error.fieldErrors[field]?.[0] : undefined;

  async function save() {
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      await update({ display_name: name.trim(), level, desired_retention: retention });
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError ? e : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>Your profile</Title>
      <Body>Signed in as {profile.email ?? "unknown email"}</Body>

      <Field
        label="Display name"
        value={name}
        onChangeText={setName}
        maxLength={50}
        error={fieldError("display_name")}
      />

      <Text style={styles.section}>JLPT level</Text>
      <ChoiceGroup options={LEVELS} value={level} onChange={setLevel} />

      <Text style={styles.section}>Target recall for flashcards</Text>
      <Body>
        How likely you want to be to remember a card when it comes up for review. Higher means more
        frequent reviews.
      </Body>
      <ChoiceGroup options={RETENTION_OPTIONS} value={retention} onChange={setRetention} />

      <ErrorMessage message={typeof error === "string" ? error : error?.message} />
      {saved ? <Text style={styles.saved}>Saved.</Text> : null}
      <Button title="Save changes" onPress={save} loading={busy} />
      <Button
        title="Sign out"
        variant="secondary"
        onPress={() => void supabase.auth.signOut()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 16, fontWeight: "600", color: colors.text, marginTop: 8 },
  saved: { color: "#067647", fontSize: 14 },
});
