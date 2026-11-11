import { useEffect, useState } from "react";
import { Alert, StyleSheet, Switch, Text, View } from "react-native";

import { Mascot } from "@/components/mascot";
import { FadeUp } from "@/components/motion";
import {
  Body,
  Button,
  Card,
  ChoiceGroup,
  ErrorMessage,
  Eyebrow,
  Field,
  Screen,
} from "@/components/ui";
import { fonts, palette, type } from "@/theme";
import { ApiError, errorMessage } from "@/lib/api";
import { LEVELS, type Level } from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import { requestReminderPermission } from "@/lib/reminders";
import { setSpeechRate, SPEECH_RATES, speakJapanese, speechRate } from "@/lib/speech";
import { deleteAccount, deleteVoiceData } from "@/lib/voice";
import { useProfile } from "@/providers/profile-provider";

const REMINDER_TIMES = [
  { value: "07:30:00", label: "07:30", description: "Before school or work" },
  { value: "12:30:00", label: "12:30", description: "Lunch break" },
  { value: "19:00:00", label: "19:00", description: "Evening" },
  { value: "21:30:00", label: "21:30", description: "Before bed" },
];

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
  const [furigana, setFurigana] = useState(profile?.show_furigana ?? true);
  const [studyKana, setStudyKana] = useState(profile?.study_kana ?? false);
  const [reminders, setReminders] = useState(profile?.reminder_enabled ?? false);
  const [reminderTime, setReminderTime] = useState(profile?.reminder_time ?? "19:00:00");
  const [error, setError] = useState<ApiError | string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [privacyNote, setPrivacyNote] = useState<string | null>(null);
  const [rate, setRate] = useState<number>(0.9);
  useEffect(() => {
    void speechRate().then(setRate);
  }, []);

  function chooseRate(value: number) {
    setRate(value);
    void setSpeechRate(value).then(() => speakJapanese("こんにちは。よろしくお願いします。"));
  }

  /** FR-PRIV-01: erase recordings' data, spoken-message transcripts and reply audio. */
  function confirmDeleteVoiceData() {
    Alert.alert(
      "Delete voice data?",
      "This removes your speaking-practice results, the text of messages you spoke, and any stored reply audio. It cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const result = await deleteVoiceData();
              setPrivacyNote(
                `Deleted ${result.attempts} voice attempt(s) and ${result.transcripts} spoken message(s).`,
              );
            } catch (e) {
              setPrivacyNote(errorMessage(e));
            }
          },
        },
      ],
    );
  }

  /** FR-PRIV-01: delete the account and all data, then sign out. */
  function confirmDeleteAccount() {
    Alert.alert(
      "Delete your account?",
      "Your account, flashcards, review history, conversations and voice data will be permanently deleted. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteAccount();
              await supabase.auth.signOut({ scope: "local" });
            } catch (e) {
              setPrivacyNote(errorMessage(e));
            }
          },
        },
      ],
    );
  }

  if (!profile) return null;
  const fieldError = (field: string) =>
    error instanceof ApiError ? error.fieldErrors[field]?.[0] : undefined;

  async function save() {
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      if (reminders && !(await requestReminderPermission())) {
        setError("Notifications are turned off for this app in Android settings.");
        setReminders(false);
        return;
      }
      await update({
        display_name: name.trim(),
        level,
        desired_retention: retention,
        show_furigana: furigana,
        study_kana: studyKana,
        reminder_enabled: reminders,
        reminder_time: reminderTime,
      });
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError ? e : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const switchProps = { trackColor: { true: palette.purple, false: palette.line }, thumbColor: "#FFFFFF" };

  return (
    <Screen>
      <FadeUp style={styles.header}>
        <Mascot mood="wave" size={78} />
        <View style={{ flex: 1, gap: 2 }}>
          <Eyebrow>Profile</Eyebrow>
          <Text style={type.h1}>{profile.display_name || "Your profile"}</Text>
          <Text style={[type.micro]}>Signed in as {profile.email ?? "unknown email"}</Text>
        </View>
      </FadeUp>

      <FadeUp index={1}>
        <Card>
          <Field
            label="Display name"
            value={name}
            onChangeText={setName}
            maxLength={50}
            error={fieldError("display_name")}
          />
        </Card>
      </FadeUp>

      <FadeUp index={2}>
        <Text style={styles.section}>JLPT level</Text>
      </FadeUp>
      <ChoiceGroup options={LEVELS} value={level} onChange={setLevel} />

      <FadeUp index={3}>
        <Text style={styles.section}>Target recall for flashcards</Text>
        <Body>
          How likely you want to be to remember a card when it comes up for review. Higher means more
          frequent reviews.
        </Body>
      </FadeUp>
      <ChoiceGroup options={RETENTION_OPTIONS} value={retention} onChange={setRetention} />

      <FadeUp index={4}>
        <Card>
          <Text style={type.h3}>Learning</Text>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>Start with kana</Text>
              <Text style={[type.body, { fontSize: 13 }]}>Hiragana and katakana come first in Review.</Text>
            </View>
            <Switch value={studyKana} onValueChange={setStudyKana} accessibilityLabel="Start with kana" {...switchProps} />
          </View>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>Show furigana</Text>
              <Text style={[type.body, { fontSize: 13 }]}>Readings above kanji in conversations.</Text>
            </View>
            <Switch value={furigana} onValueChange={setFurigana} accessibilityLabel="Show furigana" {...switchProps} />
          </View>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>Review reminders</Text>
              <Text style={[type.body, { fontSize: 13 }]}>A notification when cards are due.</Text>
            </View>
            <Switch value={reminders} onValueChange={setReminders} accessibilityLabel="Review reminders" {...switchProps} />
          </View>
        </Card>
      </FadeUp>
      {reminders ? (
        <ChoiceGroup options={REMINDER_TIMES} value={reminderTime} onChange={setReminderTime} />
      ) : null}

      <FadeUp index={5}>
        <Text style={styles.section}>Speaking speed</Text>
        <Body>Replies are read aloud by your phone&apos;s Japanese voice.</Body>
      </FadeUp>
      <ChoiceGroup
        options={SPEECH_RATES.map((r) => ({ value: r.value, label: r.label }))}
        value={rate}
        onChange={chooseRate}
      />

      <ErrorMessage message={typeof error === "string" ? error : error?.message} />
      {saved ? <Text style={styles.saved}>Saved ✓</Text> : null}
      <Button title="Save changes" onPress={save} loading={busy} />
      <Button title="Sign out" variant="secondary" onPress={() => void supabase.auth.signOut()} />

      <Card tint={palette.dangerSoft} style={{ borderColor: "#F6C9D4" }}>
        <Text style={type.h3}>Privacy</Text>
        <Body>
          Recordings are processed on the server and not kept. Spoken replies are deleted after 24
          hours.
        </Body>
        {privacyNote ? <Text style={styles.saved}>{privacyNote}</Text> : null}
        <Button title="Delete voice data" variant="secondary" onPress={confirmDeleteVoiceData} />
        <Button title="Delete account" variant="secondary" onPress={confirmDeleteAccount} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 14 },
  section: { ...type.h3, marginTop: 4 },
  saved: { color: palette.success, fontSize: 14, fontFamily: fonts.semibold },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
});
