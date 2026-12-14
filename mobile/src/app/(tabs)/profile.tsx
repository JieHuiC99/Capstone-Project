import Ionicons from "@expo/vector-icons/Ionicons";
import { type Href, router } from "expo-router";
import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import { Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { ActionSheet } from "@/components/action-sheet";
import { GuestSave } from "@/components/guest-save";
import { Lotl } from "@/components/lotl";
import { FadeUp } from "@/components/motion";
import { Body, Button, Card, Chip, ChoiceGroup, ErrorMessage, Field, HeroBand, PageHeader, Screen, type IconName } from "@/components/ui";
import { useProfileSave, type SaveState } from "@/hooks/use-profile-save";
import { ApiError, errorMessage } from "@/lib/api";
import { ALPHABET, getLanguages, NATIVE_NAME, ROMANIZATION, SPEED_SAMPLE, type LanguageInfo } from "@/lib/languages";
import { levelLabel, levelOptions, type LanguageCode, type Level } from "@/lib/profile";
import { requestReminderPermission } from "@/lib/reminders";
import { LANGUAGE_NAMES, setSpeechRate, SPEECH_RATES, speakLearning, speechRate } from "@/lib/speech";
import { getStats } from "@/lib/stats";
import { supabase } from "@/lib/supabase";
import { deleteAccount, deleteVoiceData } from "@/lib/voice";
import { useAuth } from "@/providers/auth-provider";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";

const REMINDER_TIMES = [
  { value: "07:30:00", label: "07:30", description: "Before school or work" },
  { value: "12:30:00", label: "12:30", description: "Lunch break" },
  { value: "19:00:00", label: "19:00", description: "Evening" },
  { value: "21:30:00", label: "21:30", description: "Before bed" },
];

/** Push reminders exist only in the phone app (ADR-028); a browser always refuses permission. */
const canRemind = Platform.OS !== "web";

const RETENTION_OPTIONS = [
  { value: 0.8, label: "80%", description: "Fewer reviews; you will forget more often." },
  { value: 0.85, label: "85%", description: "A lighter review load." },
  { value: 0.9, label: "90% (recommended)", description: "A good balance of effort and memory." },
  { value: 0.95, label: "95%", description: "Many more reviews for stronger recall." },
];

/**
 * FR-AUTH-02 (Phase 6): the profile. A header card, then groups of settings: Account, Course and
 * level, Learning preferences, Voice and Privacy. Every preference saves as soon as it changes and
 * says so next to its group; the account's email is shown but cannot be edited here.
 */
export default function ProfileScreen() {
  const { profile, update } = useProfile();
  const isGuest = Boolean(useAuth().session?.user?.is_anonymous);
  const { view, save, status } = useProfileSave(profile, update);
  const course = profile?.target_language ?? "ja";
  const roman = ROMANIZATION[course];
  const [name, setName] = useState(profile?.display_name ?? "");
  // FR-AUTH-02: show the saved name whenever the profile's name changes (after a save, a refresh,
  // or the profile loading after this screen). Adjusted during render, React's pattern for state
  // derived from a changing prop, rather than in an effect.
  const savedName = profile?.display_name ?? "";
  const [syncedName, setSyncedName] = useState(savedName);
  if (savedName !== syncedName) {
    setSyncedName(savedName);
    setName(savedName);
  }
  const [nameState, setNameState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [nameError, setNameError] = useState<string | null>(null);
  const savingName = useRef(false);
  const [streak, setStreak] = useState<number | null>(null);
  const [courseError, setCourseError] = useState<string | null>(null);
  const [privacyNote, setPrivacyNote] = useState<string | null>(null);
  const [reminderNote, setReminderNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"voice" | "account" | null>(null);
  const [rate, setRate] = useState<number>(0.9);
  const [rateSaved, setRateSaved] = useState(false);

  useEffect(() => {
    void speechRate().then(setRate);
  }, []);
  useEffect(() => {
    getStats(7)
      .then((s) => setStreak(s.streak))
      .catch(() => setStreak(null));
  }, [course]);

  function chooseRate(value: number) {
    setRate(value);
    setRateSaved(false);
    void setSpeechRate(value)
      .then(() => setRateSaved(true))
      .then(() => speakLearning(SPEED_SAMPLE[course]));
  }

  /** FR-PRIV-01: erase recordings' data, spoken-message transcripts and reply audio. */
  async function deleteVoice() {
    setConfirm(null);
    try {
      const result = await deleteVoiceData();
      setPrivacyNote(`Deleted ${result.attempts} voice attempt(s) and ${result.transcripts} spoken message(s).`);
    } catch (e) {
      setPrivacyNote(errorMessage(e));
    }
  }

  /** FR-PRIV-01: delete the account and all data, then sign out. */
  async function deleteEverything() {
    setConfirm(null);
    try {
      await deleteAccount();
      await supabase.auth.signOut({ scope: "local" });
    } catch (e) {
      setPrivacyNote(errorMessage(e));
    }
  }

  if (!profile || !view) return null;

  /** FR-AUTH-02: the display name saves on its own (on blur, Enter or its Save button). */
  async function saveName() {
    const trimmed = name.trim();
    // Blur and the Save button can fire together: one request at a time, and never a blank name.
    if (!profile || !trimmed || trimmed === profile.display_name || savingName.current) return;
    savingName.current = true;
    setNameState("saving");
    setNameError(null);
    try {
      await update({ display_name: trimmed });
      setNameState("saved");
    } catch (e) {
      setNameState("error");
      setNameError(e instanceof ApiError ? (e.fieldErrors.display_name?.[0] ?? e.message) : errorMessage(e));
    } finally {
      savingName.current = false;
    }
  }
  const nameDirty = name.trim() !== profile.display_name;

  /** Reminders ask the browser or phone for permission first; a refusal only keeps them off. */
  async function toggleReminders(on: boolean) {
    setReminderNote(null);
    if (on && !view!.reminder_enabled && !(await requestReminderPermission())) {
      setReminderNote("Notifications are turned off for this app, so reminders stay off.");
      return;
    }
    await save("prefs", { reminder_enabled: on });
  }

  const romanOn = view.romanization?.[course as "ja"] ?? (course === "zh" ? view.show_furigana : false);
  const switchProps = { trackColor: { true: palette.rose, false: palette.line }, thumbColor: "#FFFFFF" };

  return (
    <Screen>
      <PageHeader title="Profile" />
      <HeroBand
        eyebrow="Your profile"
        title={profile.display_name || "Your profile"}
        body={isGuest ? "Guest mode: progress stays on this device" : `Signed in as ${profile.email ?? "unknown email"}`}
        art={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Meet Lotl: see all of Lotl's moods"
            onPress={() => router.push("/lotl-gallery" as Href)}
          >
            <Lotl emotion="happy" size="md" decorative />
          </Pressable>
        }
        testID="profile-header"
      >
        <View style={styles.chips}>
          <Chip icon="language-outline" label={`${NATIVE_NAME[course]} · ${LANGUAGE_NAMES[course]}`} />
          <Chip icon="ribbon-outline" tone="turquoise" label={levelLabel(profile.level) || "Choose a level"} />
          {streak !== null ? <Chip icon="flame-outline" tone="sun" label={`${streak}-day streak`} /> : null}
        </View>
      </HeroBand>

      <Group icon="person-outline" title="Account" caption="Who you are in Lotl" state={status.account} testID="group-account">
        <Field
          label="Display name"
          value={name}
          onChangeText={(text) => {
            setName(text);
            setNameState("idle");
          }}
          onBlur={() => void saveName()}
          onSubmitEditing={() => void saveName()}
          returnKeyType="done"
          maxLength={50}
          error={nameError ?? undefined}
        />
        <View style={styles.nameRow}>
          <Text style={[type.micro, nameState === "saved" && styles.saved]} accessibilityLiveRegion="polite">
            {nameState === "saving"
              ? "Saving…"
              : nameState === "saved"
                ? "Name saved."
                : nameDirty
                  ? "Unsaved: saves when you leave the field."
                  : "Shown on Home and in the top bar."}
          </Text>
          <Button
            title="Save name"
            variant="secondary"
            onPress={() => void saveName()}
            loading={nameState === "saving"}
            disabled={!nameDirty || !name.trim()}
          />
        </View>
        {isGuest ? (
          <GuestSave />
        ) : (
          <View style={styles.readOnly} accessible accessibilityLabel={`Email: ${profile.email ?? "unknown"}. Read only.`}>
            <Ionicons name="lock-closed-outline" size={18} color={palette.muted} />
            <View style={{ flex: 1 }}>
              <Text style={type.micro}>Email · part of your sign-in, so it can&apos;t be changed here</Text>
              <Text style={type.bodyStrong}>{profile.email ?? "unknown email"}</Text>
            </View>
          </View>
        )}
        <Row
          title="I am a tutor"
          body="Adds a tutor dashboard: link learners with their invite code and send them word lists."
        >
          <Switch
            value={view.role === "tutor"}
            onValueChange={(on) => void save("account", { role: on ? "tutor" : "learner" })}
            accessibilityLabel="I am a tutor"
            {...switchProps}
          />
        </Row>
        <Button title="Getting started guide" variant="secondary" icon="help-circle-outline" onPress={() => router.push("/guide" as Href)} />
        <Button title={isGuest ? "Leave guest mode" : "Sign out"} variant="secondary" icon="log-out-outline" onPress={() => void supabase.auth.signOut()} />
      </Group>

      <Group icon="school-outline" title="Course and level" caption="What you are learning" state={status.course} testID="group-course">
        <LanguagePicker
          current={profile.target_language}
          onChoose={async (code) => {
            setCourseError(null);
            // A language studied before comes back with its level; a new one asks for a level.
            const ok = await save("course", { target_language: code });
            if (!ok) setCourseError("Could not switch language. Try again.");
          }}
        />
        <Text style={styles.sub}>Level</Text>
        <ChoiceGroup
          options={levelOptions(profile.target_language).map((o) => ({
            value: o.value as Level,
            label: o.label,
            description: o.detail,
            locked: o.locked,
          }))}
          value={view.level || undefined}
          onChange={(level) => void save("course", { level })}
        />
        {courseError ? <Text style={styles.error}>{courseError}</Text> : null}
      </Group>

      <Group icon="options-outline" title="Learning preferences" caption="How Lotl schedules and shows things" state={status.prefs} testID="group-prefs">
        <Text style={styles.sub}>Target recall for flashcards</Text>
        <Body>
          How likely you want to be to remember a card when it comes up for review. Higher means more frequent reviews.
        </Body>
        <ChoiceGroup options={RETENTION_OPTIONS} value={view.desired_retention} onChange={(v) => void save("prefs", { desired_retention: v })} />
        {course !== "en" ? (
          <Row title={`Start with ${ALPHABET[course].name}`} body={`Show the ${ALPHABET[course].title} lessons first on Home.`}>
            <Switch
              value={view.study_kana}
              onValueChange={(on) => void save("prefs", { study_kana: on })}
              accessibilityLabel={`Start with ${ALPHABET[course].name}`}
              {...switchProps}
            />
          </Row>
        ) : null}
        <Row title="Turn my mistakes into reviews" body="Grammar slips and missed words come back as flashcards.">
          <Switch
            value={view.mistakes_to_reviews}
            onValueChange={(on) => void save("prefs", { mistakes_to_reviews: on })}
            accessibilityLabel="Turn my mistakes into reviews"
            {...switchProps}
          />
        </Row>
        {course === "ja" ? (
          <Row title="Show furigana" body="Readings above kanji in conversations and practice.">
            <Switch
              value={view.show_furigana}
              onValueChange={(on) => void save("prefs", { show_furigana: on })}
              accessibilityLabel="Show furigana"
              {...switchProps}
            />
          </Row>
        ) : null}
        {roman ? (
          <Row title={roman.label} body={roman.body}>
            <Switch
              value={romanOn}
              onValueChange={(on) => void save("prefs", { romanization: { ...view.romanization, [course]: on } })}
              accessibilityLabel={roman.label}
              {...switchProps}
            />
          </Row>
        ) : null}
        <Row
          title="Review reminders"
          body={canRemind ? "A notification when cards are due." : "Notifications need the phone app; they are not available in a browser (ADR-028)."}
        >
          <Switch
            value={view.reminder_enabled && canRemind}
            onValueChange={(on) => void toggleReminders(on)}
            disabled={!canRemind}
            accessibilityLabel="Review reminders"
            {...switchProps}
          />
        </Row>
        {reminderNote ? <Text style={styles.warn}>{reminderNote}</Text> : null}
        {view.reminder_enabled && canRemind ? (
          <ChoiceGroup
            options={REMINDER_TIMES}
            value={view.reminder_time ?? "19:00:00"}
            onChange={(time) => void save("prefs", { reminder_time: time })}
          />
        ) : null}
      </Group>

      <Group icon="mic-outline" title="Voice" caption="How Lotl speaks to you" testID="group-voice">
        <Body>Replies are read aloud by your device&apos;s {LANGUAGE_NAMES[course]} voice.</Body>
        <ChoiceGroup options={SPEECH_RATES.map((r) => ({ value: r.value, label: r.label }))} value={rate} onChange={chooseRate} />
        <Text style={[type.micro, rateSaved && styles.saved]}>
          {rateSaved ? "Saved on this device." : "Speaking speed is kept on this device."}
        </Text>
      </Group>

      <Group icon="shield-checkmark-outline" title="Privacy" caption="Your data, your choice" tint={palette.dangerSoft} testID="group-privacy">
        <Body>Recordings are processed on the server and not kept. Spoken replies are deleted after 24 hours.</Body>
        {privacyNote ? <Text style={styles.saved}>{privacyNote}</Text> : null}
        <Button title="Delete voice data" variant="secondary" onPress={() => setConfirm("voice")} />
        <Button title="Delete account" variant="secondary" onPress={() => setConfirm("account")} />
      </Group>

      {/* A sheet rather than Alert.alert, which does nothing in a web browser. */}
      <ActionSheet
        visible={confirm === "voice"}
        title="Delete voice data?"
        body="This removes your speaking-practice results, the text of messages you spoke, and any stored reply audio. It cannot be undone."
        actions={[
          { label: "Delete voice data", icon: "trash-outline", variant: "primary", onPress: () => void deleteVoice() },
          { label: "Cancel", onPress: () => setConfirm(null) },
        ]}
        onClose={() => setConfirm(null)}
      />
      <ActionSheet
        visible={confirm === "account"}
        title="Delete your account?"
        body="Your account, flashcards, review history, conversations and voice data will be permanently deleted. This cannot be undone."
        actions={[
          { label: "Delete account", icon: "trash-outline", variant: "primary", onPress: () => void deleteEverything() },
          { label: "Cancel", onPress: () => setConfirm(null) },
        ]}
        onClose={() => setConfirm(null)}
      />
    </Screen>
  );
}

/** A titled card for one group of settings, with its save state in the corner. */
function Group({
  icon,
  title,
  caption,
  state,
  tint,
  testID,
  children,
}: PropsWithChildren<{ icon: IconName; title: string; caption: string; state?: SaveState; tint?: string; testID?: string }>) {
  return (
    <FadeUp>
      <View testID={testID}>
        <Card tint={tint} style={{ gap: 14 }}>
          <View style={styles.groupHead}>
            <View style={styles.groupIcon}>
              <Ionicons name={icon} size={20} color={palette.roseDeep} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.h3} accessibilityRole="header">
                {title}
              </Text>
              <Text style={type.micro}>{caption}</Text>
            </View>
            <GroupStatus state={state} />
          </View>
          {children}
        </Card>
      </View>
    </FadeUp>
  );
}

/** "Saving…", "Saved" or what went wrong, next to the setting that was changed. */
function GroupStatus({ state }: { state?: SaveState }) {
  if (!state || state.state === "idle") return null;
  if (state.state === "saving") return <Text style={type.micro}>Saving…</Text>;
  if (state.state === "saved") {
    return (
      <View style={styles.statusRow} accessibilityLiveRegion="polite">
        <Ionicons name="checkmark-circle" size={16} color={palette.success} />
        <Text style={styles.saved}>Saved</Text>
      </View>
    );
  }
  return (
    <Text style={styles.error} accessibilityRole="alert">
      Couldn&apos;t save: {state.message}
    </Text>
  );
}

function Row({ title, body, children }: PropsWithChildren<{ title: string; body: string }>) {
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1 }}>
        <Text style={type.bodyStrong}>{title}</Text>
        <Text style={[type.body, { fontSize: 13 }]}>{body}</Text>
      </View>
      {children}
    </View>
  );
}

/** Languages with content, as text chips (no flags). */
function LanguagePicker({ current, onChoose }: { current: LanguageCode; onChoose: (code: LanguageCode) => Promise<void> }) {
  const [all, setAll] = useState<LanguageInfo[]>([]);
  useEffect(() => {
    getLanguages()
      .then(setAll)
      .catch(() => setAll([]));
  }, []);
  const offered = all.filter((l) => l.available || l.code === current);
  if (offered.length < 2) {
    return <Body>More languages will appear here as they are added.</Body>;
  }
  return (
    <View style={styles.chips}>
      {offered.map((l) => (
        <Chip
          key={l.code}
          label={`${l.native} · ${l.name}`}
          selected={l.code === current}
          onPress={() => (l.code === current ? undefined : void onChoose(l.code))}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  groupIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: palette.roseSoft, alignItems: "center", justifyContent: "center" },
  sub: { ...type.h3, fontSize: 16, marginTop: 4 },
  saved: { color: palette.success, fontSize: 14, fontFamily: fonts.semibold },
  warn: { color: palette.warn, fontSize: 14, fontFamily: fonts.semibold },
  error: { color: palette.danger, fontSize: 13, fontFamily: fonts.semibold },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  nameRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
  readOnly: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: palette.canvas, borderRadius: 14, padding: 12 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
});
