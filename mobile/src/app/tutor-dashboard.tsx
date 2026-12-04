import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Button, Card, Chip, ErrorMessage, Eyebrow, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useFeatures } from "@/lib/features";
import {
  assignWords,
  joinWithCode,
  learnerSummary,
  myBookings,
  myLearners,
  ownTutorProfile,
  parseWordList,
  respondBooking,
  saveTutorProfile,
  type Booking,
  type LearnerSummary,
  type TutorLink,
} from "@/lib/tutoring";
import { fonts, palette, radius, type } from "@/theme";
import { WORD_LIST_EXAMPLE } from "@/lib/languages";
import type { LanguageCode } from "@/lib/profile";

const pct = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v * 100)}%`);

/** FR-TUTOR-02/03: a tutor's view: linked learners (only what they share), requests, profile. */
export default function TutorDashboard() {
  const features = useFeatures();
  const [learners, setLearners] = useState<TutorLink[]>([]);
  const [incoming, setIncoming] = useState<Booking[]>([]);
  const [code, setCode] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    myLearners().then(setLearners).catch((e) => setError(errorMessage(e)));
    myBookings()
      .then((b) => setIncoming(b.incoming))
      .catch(() => setIncoming([]));
  }, []);
  useFocusEffect(load);

  async function join() {
    setError(null);
    try {
      await joinWithCode(code);
      setCode("");
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Tutor dashboard</Eyebrow>
        <Text style={type.h1}>Your learners</Text>
        <Body>You see only what each learner chooses to share. They can stop sharing at any time.</Body>
      </FadeUp>

      <Card style={styles.joinRow}>
        <View style={{ flex: 1 }}>
          <Field label="Learner's invite code" value={code} onChangeText={setCode} autoCapitalize="characters" />
        </View>
        <Button title="Link" onPress={join} disabled={!code.trim()} />
      </Card>
      <ErrorMessage message={error} />

      {learners.length === 0 ? <Body>No learners yet. Ask a learner for their invite code (Learn → Tutors).</Body> : null}
      {learners.map((l) => (
        <Card key={l.id} style={{ gap: 8 }}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{l.learner}</Text>
              <Text style={type.micro}>
                {l.language} · {l.level}
              </Text>
            </View>
            <Chip label={open === l.id ? "Hide" : "Open"} onPress={() => setOpen(open === l.id ? null : l.id)} />
          </View>
          {open === l.id ? <LearnerDetail id={l.id} /> : null}
          {features.live_rooms ? (
            <Chip
              icon="radio-outline"
              tone="turquoise"
              label="Live session"
              onPress={() =>
                router.push({ pathname: "/live", params: { tutor_link: String(l.id), learner: l.learner ?? "" } } as unknown as Href)
              }
            />
          ) : null}
        </Card>
      ))}

      {incoming.length ? (
        <>
          <Text style={styles.section}>Lesson requests</Text>
          {incoming.map((b) => (
            <Card key={b.id} style={{ gap: 6 }}>
              <Text style={styles.name}>{b.learner}</Text>
              <Text style={type.micro}>
                {b.slot} · {b.minutes} min · RM {b.fee_myr} (no payment in this prototype){b.share_report ? " · shares progress" : ""}
              </Text>
              {b.message ? <Body>{b.message}</Body> : null}
              {b.status === "requested" ? (
                <View style={styles.row}>
                  <Button title="Accept" onPress={() => void respondBooking(b.id, true).then(load)} />
                  <Button title="Decline" variant="secondary" onPress={() => void respondBooking(b.id, false).then(load)} />
                </View>
              ) : (
                <Text style={styles.status}>{b.status}</Text>
              )}
            </Card>
          ))}
        </>
      ) : null}

      <DirectoryProfile />
    </Screen>
  );
}

function LearnerDetail({ id }: { id: number }) {
  const [data, setData] = useState<LearnerSummary | null>(null);
  const [title, setTitle] = useState("");
  const [words, setWords] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      learnerSummary(id)
        .then(setData)
        .catch((e) => setError(errorMessage(e)));
    }, [id]),
  );

  async function send() {
    setError(null);
    try {
      const list = parseWordList(words);
      await assignWords(id, title.trim() || "Words from your tutor", list);
      setSent(`${list.length} words sent. The learner adds them when they are ready.`);
      setWords("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (!data) return error ? <ErrorMessage message={error} /> : <Text style={type.micro}>Loading…</Text>;
  return (
    <View style={{ gap: 8 }}>
      {data.progress ? (
        <Text style={type.micro}>
          Streak {data.progress.streak} d · recall {pct(data.progress.retention.rate)} (n={data.progress.retention.n}) · {data.progress.cards.total} cards,{" "}
          {data.progress.cards.due_now} due · expected recall now {pct(data.progress.learner_model.expected_recall)}
        </Text>
      ) : (
        <Text style={type.micro}>Progress not shared.</Text>
      )}
      {data.progress?.learner_model.at_risk.length ? (
        <Text style={type.micro}>
          At risk: {data.progress.learner_model.at_risk.slice(0, 6).map((w) => `${w.expression} ${pct(w.recall)}`).join(", ")}
        </Text>
      ) : null}
      {data.weak_points ? (
        <Text style={type.micro}>
          Recurring errors: {data.weak_points.grammar.slice(0, 4).map((g) => `${g.rule} ×${g.count}`).join(", ") || "none"}
        </Text>
      ) : (
        <Text style={type.micro}>Weak points not shared.</Text>
      )}
      {data.exam_results ? (
        <Text style={type.micro}>
          Exams:{" "}
          {[
            ...data.exam_results.past_papers.map((p) => `${p.label} ${p.total}/${p.total_max}`),
            ...data.exam_results.mock_tests.map((m) => `mock ${m.score}/${m.max}`),
          ].join(", ") || "none yet"}
        </Text>
      ) : (
        <Text style={type.micro}>Exam results not shared.</Text>
      )}
      <Text style={styles.label}>Send a word list</Text>
      <Field label="Title" value={title} onChangeText={setTitle} />
      <TextInput
        style={styles.words}
        multiline
        value={words}
        onChangeText={setWords}
        placeholder={"One word per line, e.g.\n" + WORD_LIST_EXAMPLE[(data?.link.language ?? "ja") as LanguageCode]}
        placeholderTextColor={palette.muted}
        accessibilityLabel="Word list"
      />
      <Button title="Send words" variant="secondary" disabled={!words.trim()} onPress={send} />
      {sent ? <Text style={styles.ok}>{sent}</Text> : null}
      <ErrorMessage message={error} />
    </View>
  );
}

function DirectoryProfile() {
  const [name, setName] = useState("");
  const [languages, setLanguages] = useState("");
  const [levels, setLevels] = useState("");
  const [rate, setRate] = useState("");
  const [bio, setBio] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      ownTutorProfile()
        .then((p) => {
          if (!p) return;
          setName(p.name);
          setLanguages(p.languages.join(" "));
          setLevels(p.levels.join(" "));
          setRate(p.rate_myr);
          setBio(p.bio);
        })
        .catch(() => undefined);
    }, []),
  );

  async function save() {
    setError(null);
    setSaved(false);
    try {
      await saveTutorProfile({
        display_name: name,
        languages: languages.split(/[\s,]+/).filter(Boolean),
        levels: levels.split(/[\s,]+/).filter(Boolean),
        rate_myr: rate,
        bio,
      });
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.section}>Your directory profile</Text>
      <Field label="Name shown to learners" value={name} onChangeText={setName} />
      <Field label="Languages (ja ko zh en)" value={languages} onChangeText={setLanguages} autoCapitalize="none" />
      <Field label="Levels (e.g. N5 N4)" value={levels} onChangeText={setLevels} autoCapitalize="characters" />
      <Field label="Rate per hour (MYR, shown only)" value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
      <Field label="About you" value={bio} onChangeText={setBio} />
      <ErrorMessage message={error} />
      {saved ? <Text style={styles.ok}>Saved. Learners can now find you.</Text> : null}
      <Button title="Save profile" onPress={save} />
    </Card>
  );
}

const styles = StyleSheet.create({
  joinRow: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  section: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink },
  name: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  label: { fontFamily: fonts.semibold, color: palette.ink },
  status: { fontFamily: fonts.bold, color: palette.roseDeep, textTransform: "capitalize" },
  ok: { fontFamily: fonts.semibold, color: palette.success },
  words: {
    minHeight: 90,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: radius.field,
    padding: 10,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: palette.ink,
    backgroundColor: palette.paper,
    textAlignVertical: "top",
  },
});
