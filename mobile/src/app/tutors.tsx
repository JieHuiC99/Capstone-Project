import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Share, StyleSheet, Switch, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { Body, Button, Card, Chip, ErrorMessage, Eyebrow, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import {
  acceptAssignment,
  createLink,
  findTutors,
  myAssignments,
  myBookings,
  myLinks,
  requestBooking,
  revokeLink,
  updateScopes,
  type Assignment,
  type Booking,
  type Scopes,
  type Tutor,
  type TutorLink,
} from "@/lib/tutoring";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";

const SCOPE_LABEL: Record<keyof Scopes, string> = {
  progress: "Progress, memory and streak",
  weak_points: "Weak points (recurring errors)",
  exam_results: "Mock tests and past papers",
};

/** FR-TUTOR-01/03: share progress with your tutor (with consent), and find a tutor. */
export default function TutorsScreen() {
  const { profile } = useProfile();
  const [links, setLinks] = useState<TutorLink[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [booking, setBooking] = useState<Tutor | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    myLinks().then(setLinks).catch((e) => setError(errorMessage(e)));
    myAssignments().then(setAssignments).catch(() => setAssignments([]));
    findTutors(profile?.target_language).then(setTutors).catch(() => setTutors([]));
    myBookings()
      .then((b) => setBookings(b.requested))
      .catch(() => setBookings([]));
  }, [profile?.target_language]);
  useFocusEffect(load);

  const run = (task: () => Promise<unknown>) => () =>
    void task()
      .then(load)
      .catch((e) => setError(errorMessage(e)));

  const active = links.filter((l) => l.status !== "revoked");

  return (
    <Screen>
      <FadeUp>
        <Eyebrow>Tutors</Eyebrow>
        <Text style={type.h1}>Learn with a human tutor</Text>
        <Body>Share exactly what you choose with your tutor, and they can send you word lists. You can stop sharing at any time.</Body>
      </FadeUp>
      <ErrorMessage message={error} />

      <Text style={styles.section}>Your tutor</Text>
      {active.length === 0 ? (
        <Card style={{ gap: 8 }}>
          <Body>Create an invite code and give it to your tutor. They enter it in their Lotl tutor account.</Body>
          <Button title="Create invite code" icon="key-outline" onPress={run(() => createLink())} />
        </Card>
      ) : (
        active.map((link) => (
          <Card key={link.id} style={{ gap: 10 }}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{link.tutor ?? "Waiting for your tutor"}</Text>
                {link.status === "waiting" ? (
                  <Text style={styles.code} selectable>
                    Code: {link.code}
                  </Text>
                ) : (
                  <Text style={type.micro}>Linked {link.accepted_at ? new Date(link.accepted_at).toLocaleDateString() : ""}</Text>
                )}
              </View>
              {link.status === "waiting" && link.code ? (
                <Chip label="Share" icon="share-outline" onPress={() => void Share.share({ message: `My Lotl tutor code: ${link.code}` })} />
              ) : null}
            </View>
            <Text style={type.micro}>Your tutor can see:</Text>
            {(Object.keys(SCOPE_LABEL) as (keyof Scopes)[]).map((scope) => (
              <View key={scope} style={styles.row}>
                <Text style={[styles.label, { flex: 1 }]}>{SCOPE_LABEL[scope]}</Text>
                <Switch
                  value={link.scopes[scope]}
                  onValueChange={(on) => run(() => updateScopes(link.id, { [scope]: on }))()}
                  trackColor={{ true: palette.rose, false: palette.line }}
                />
              </View>
            ))}
            <Button title="Stop sharing" variant="secondary" onPress={run(() => revokeLink(link.id))} />
          </Card>
        ))
      )}

      {assignments.length ? (
        <>
          <Text style={styles.section}>From your tutor</Text>
          {assignments.map((a) => (
            <Card key={a.id} style={{ gap: 6 }}>
              <Text style={styles.name}>{a.title}</Text>
              <Text style={type.micro}>
                {a.tutor} · {a.words.length} words: {a.words.slice(0, 6).map((w) => w.expression).join(", ")}
                {a.words.length > 6 ? "…" : ""}
              </Text>
              {a.accepted ? (
                <Text style={styles.ok}>Added to your reviews</Text>
              ) : (
                <Button title="Add these words to my cards" onPress={run(() => acceptAssignment(a.id))} />
              )}
            </Card>
          ))}
        </>
      ) : null}

      <Text style={styles.section}>Find a tutor</Text>
      {booking ? (
        <BookingFlow tutor={booking} onDone={() => { setBooking(null); load(); }} />
      ) : (
        tutors.map((t) => (
          <Card key={t.id} style={{ gap: 6 }}>
            <View style={styles.row}>
              <Text style={[styles.name, { flex: 1 }]}>{t.name}</Text>
              {t.is_demo ? <Text style={styles.demo}>Demo profile</Text> : null}
            </View>
            <Text style={type.micro}>
              {t.levels.join(", ")} · RM {t.rate_myr}/hour · {t.availability}
            </Text>
            <Body>{t.bio}</Body>
            <Button title="Request a lesson" variant="secondary" onPress={() => setBooking(t)} />
          </Card>
        ))
      )}

      {bookings.length ? (
        <>
          <Text style={styles.section}>Your lesson requests</Text>
          {bookings.map((b) => (
            <Card key={b.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{b.tutor.name}</Text>
                <Text style={type.micro}>
                  {b.slot} · {b.minutes} min · RM {b.fee_myr}
                </Text>
              </View>
              <Text style={[styles.status, b.status === "declined" && { color: palette.danger }]}>{b.status}</Text>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

/** Request a lesson. There is no payment: the last step only shows a demo notice. */
function BookingFlow({ tutor, onDone }: { tutor: Tutor; onDone: () => void }) {
  const [slot, setSlot] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [message, setMessage] = useState("");
  const [share, setShare] = useState(false);
  const [step, setStep] = useState<"details" | "confirm" | "sent">("details");
  const [error, setError] = useState<string | null>(null);
  const fee = ((Number(tutor.rate_myr) * minutes) / 60).toFixed(2);

  async function send() {
    try {
      await requestBooking({ tutor: tutor.id, slot, minutes, message, share_report: share });
      setStep("sent");
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (step === "sent") {
    return (
      <Card style={{ gap: 8 }}>
        <Text style={styles.name}>Request sent to {tutor.name}</Text>
        <Body>{tutor.is_demo ? "This is a demo tutor, so the request was accepted automatically." : "They will accept or decline it in their tutor account."}</Body>
        <Button title="Done" onPress={onDone} />
      </Card>
    );
  }

  return (
    <Card stamp style={{ gap: 10 }}>
      <Text style={styles.name}>Lesson with {tutor.name}</Text>
      {step === "details" ? (
        <>
          <Field label="When? (e.g. Sat 10:00)" value={slot} onChangeText={setSlot} />
          <View style={styles.chipsRow}>
            {[30, 45, 60, 90].map((m) => (
              <Chip key={m} label={`${m} min`} selected={minutes === m} onPress={() => setMinutes(m)} />
            ))}
          </View>
          <Field label="Message (optional)" value={message} onChangeText={setMessage} />
          <View style={styles.row}>
            <Text style={[styles.label, { flex: 1 }]}>Share my progress report with this tutor</Text>
            <Switch value={share} onValueChange={setShare} trackColor={{ true: palette.rose, false: palette.line }} />
          </View>
          <Button title="Continue" disabled={!slot.trim()} onPress={() => setStep("confirm")} />
          <Button title="Cancel" variant="secondary" onPress={onDone} />
        </>
      ) : (
        <>
          <Text style={styles.big}>RM {fee}</Text>
          <Text style={type.micro}>
            {minutes} minutes at RM {tutor.rate_myr}/hour · {slot}
          </Text>
          <View style={styles.demoBox}>
            <Text style={styles.demoTitle}>Demo only: no payment is taken</Text>
            <Text style={type.micro}>
              Lotl is a student prototype. It never asks for card or bank details; the fee is shown so you can see how a
              booking would work.
            </Text>
          </View>
          <ErrorMessage message={error} />
          <Button title="Send request (no payment)" onPress={send} />
          <Button title="Back" variant="secondary" onPress={() => setStep("details")} />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  name: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  code: { fontFamily: fonts.black, fontSize: 22, letterSpacing: 2, color: palette.roseDeep },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: palette.ink },
  ok: { fontFamily: fonts.semibold, color: palette.success },
  demo: { fontFamily: fonts.bold, fontSize: 11, color: palette.warn, backgroundColor: palette.warnSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  status: { fontFamily: fonts.bold, color: palette.roseDeep, textTransform: "capitalize" },
  big: { fontFamily: fonts.black, fontSize: 30, color: palette.ink },
  demoBox: { backgroundColor: palette.warnSoft, borderColor: palette.warnLine, borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  demoTitle: { fontFamily: fonts.bold, color: palette.warn },
});
