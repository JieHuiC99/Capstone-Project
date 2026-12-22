import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Button, Card, CenteredLoading, Chip, ErrorMessage, Eyebrow, Field, Screen } from "@/components/ui";
import { getDeckSettings, saveDeckSettings, type DeckSettings } from "@/lib/deck-tools";
import { ApiError, errorMessage } from "@/lib/api";
import { NATIVE_NAME } from "@/lib/languages";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";

const RETENTIONS = [0.8, 0.85, 0.9, 0.95];
const CARD_TYPES: { value: DeckSettings["card_types"][number]; label: string }[] = [
  { value: "reverse", label: "Reverse (meaning → word)" },
  { value: "listening", label: "Listening (audio first)" },
  { value: "cloze", label: "Fill in the gap (sentence with a blank)" },
];

const steps = (text: string) =>
  text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((s) => Number(s));

/** FR-FSRS-07: study options for the current language's deck, in plain words. */
export default function DeckOptionsScreen() {
  const { profile } = useProfile();
  const language = profile?.target_language ?? "ja";
  const [deck, setDeck] = useState<DeckSettings | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [retention, setRetention] = useState<number | null>(null);
  const [random, setRandom] = useState(false);
  const [types, setTypes] = useState<DeckSettings["card_types"]>([]);
  const [error, setError] = useState<string | ApiError | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [advanced, setAdvanced] = useState(false);

  useEffect(() => {
    getDeckSettings(language)
      .then((d) => {
        setDeck(d);
        setForm({
          new_per_day: String(d.new_per_day),
          max_reviews_per_day: String(d.max_reviews_per_day),
          learning_steps: (d.learning_steps.length ? d.learning_steps : [1, 10]).join(" "),
          relearning_steps: (d.relearning_steps.length ? d.relearning_steps : [10]).join(" "),
          maximum_interval_days: String(d.maximum_interval_days),
          leech_threshold: String(d.leech_threshold),
        });
        setRetention(d.desired_retention);
        setRandom(d.new_order === "random");
        setTypes(d.card_types);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [language]);

  if (!deck) {
    return error ? (
      <Screen>
        <ErrorMessage message={error instanceof ApiError ? error.message : error} />
      </Screen>
    ) : (
      <CenteredLoading label="Loading deck options…" />
    );
  }

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const next = await saveDeckSettings(language, {
        new_per_day: Number(form.new_per_day),
        max_reviews_per_day: Number(form.max_reviews_per_day),
        learning_steps: steps(form.learning_steps),
        relearning_steps: steps(form.relearning_steps),
        maximum_interval_days: Number(form.maximum_interval_days),
        leech_threshold: Number(form.leech_threshold),
        desired_retention: retention,
        new_order: random ? "random" : "sequence",
        card_types: types,
      });
      setDeck(next);
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError ? e : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const fieldErrors = error instanceof ApiError ? error.fieldErrors : {};
  const set = (key: string) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Study settings · {NATIVE_NAME[language]}</Eyebrow>
        <Text style={type.h1}>How you study</Text>
        <Body>
          Choose how many cards you see each day and how much you want to remember. The defaults work well, so you
          can leave everything as it is.
        </Body>
      </FadeUp>

      <Card style={styles.card}>
        <Text style={styles.section}>Daily limits</Text>
        <Field label="New cards per day" keyboardType="number-pad" value={form.new_per_day} onChangeText={set("new_per_day")} error={fieldErrors.new_per_day?.[0]} />
        <Text style={type.micro}>How many brand-new cards you start each day.</Text>
        <Field label="Most reviews per day" keyboardType="number-pad" value={form.max_reviews_per_day} onChangeText={set("max_reviews_per_day")} error={fieldErrors.max_reviews_per_day?.[0]} />
        <Text style={type.micro}>Cards you have seen before and need to see again. Any extra wait until tomorrow.</Text>
        <View style={styles.switchRow}>
          <Text style={styles.label}>Show new cards in random order</Text>
          <Switch value={random} onValueChange={setRandom} accessibilityLabel="Show new cards in random order" trackColor={{ true: palette.rose, false: palette.line }} />
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.section}>How much you want to remember</Text>
        <View style={styles.chips}>
          <Chip label={`Recommended (${Math.round((deck.profile_retention ?? 0.9) * 100)}%)`} selected={retention === null} onPress={() => setRetention(null)} />
          {RETENTIONS.map((r) => (
            <Chip key={r} label={`${Math.round(r * 100)}%`} selected={retention === r} onPress={() => setRetention(r)} />
          ))}
        </View>
        <Text style={type.micro}>
          Higher means you forget fewer words, but each card comes back more often, so you review more.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.section}>Extra cards for new words</Text>
        <Text style={type.micro}>Each new word also gets these cards, so you practise it in different ways.</Text>
        {CARD_TYPES.map((t) => (
          <View key={t.value} style={styles.switchRow}>
            <Text style={styles.label}>{t.label}</Text>
            <Switch
              accessibilityLabel={t.label}
              value={types.includes(t.value)}
              onValueChange={(on) => setTypes((all) => (on ? [...all, t.value] : all.filter((x) => x !== t.value)))}
              trackColor={{ true: palette.rose, false: palette.line }}
            />
          </View>
        ))}
      </Card>

      <Card style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: advanced }}
          onPress={() => setAdvanced((v) => !v)}
          style={styles.switchRow}
          testID="advanced-toggle"
        >
          <Text style={styles.section}>Advanced</Text>
          <Text style={styles.toggle}>{advanced ? "Hide" : "Show"}</Text>
        </Pressable>
        {advanced ? (
          <>
            <Field label="Quick retries for new cards (minutes)" value={form.learning_steps} onChangeText={set("learning_steps")} error={fieldErrors.learning_steps?.[0]} />
            <Text style={type.micro}>
              A new card comes back after these gaps before it moves to longer ones. &quot;1 10&quot; means after 1 minute,
              then after 10 minutes.
            </Text>
            <Field label="Quick retries after you forget (minutes)" value={form.relearning_steps} onChangeText={set("relearning_steps")} error={fieldErrors.relearning_steps?.[0]} />
            <Text style={type.micro}>The same idea, used when you press Again on a card you already knew.</Text>
            <Field label="Longest wait between reviews (days)" keyboardType="number-pad" value={form.maximum_interval_days} onChangeText={set("maximum_interval_days")} error={fieldErrors.maximum_interval_days?.[0]} />
            <Text style={type.micro}>No card is ever pushed further away than this.</Text>
            <Field label="Set a card aside after this many times forgotten (0 = never)" keyboardType="number-pad" value={form.leech_threshold} onChangeText={set("leech_threshold")} error={fieldErrors.leech_threshold?.[0]} />
            <Text style={type.micro}>
              A card you keep forgetting is paused so you can fix it, for example with a memory trick or a new example.
            </Text>
          </>
        ) : null}
      </Card>

      <ErrorMessage message={error instanceof ApiError ? error.message : error} />
      {saved ? <Text style={styles.saved}>Saved. The next review session uses these options.</Text> : null}
      <Button title="Save options" onPress={save} loading={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  section: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: palette.ink, flex: 1 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  saved: { fontFamily: fonts.semibold, color: palette.success },
  toggle: { fontFamily: fonts.semibold, fontSize: 14, color: palette.rose },
});
