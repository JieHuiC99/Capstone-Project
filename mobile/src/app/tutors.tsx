import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Share, StyleSheet, Switch, Text, View } from "react-native";

import { FadeUp } from "@/components/motion";
import { TutorPreview } from "@/components/tutor-preview";
import { Body, Button, Card, Chip, ErrorMessage, Eyebrow, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import {
  acceptAssignment,
  createLink,
  myAssignments,
  myLinks,
  revokeLink,
  updateScopes,
  type Assignment,
  type Scopes,
  type TutorLink,
} from "@/lib/tutoring";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";

const SCOPE_LABEL: Record<keyof Scopes, string> = {
  progress: "Progress, memory and streak",
  weak_points: "Weak points (recurring errors)",
  exam_results: "Mock tests and past papers",
};

/** FR-TUTOR-01/02: share progress with your tutor (with consent) and add the words they send. */
export default function TutorsScreen() {
  const { profile } = useProfile();
  const [links, setLinks] = useState<TutorLink[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    myLinks().then(setLinks).catch((e) => setError(errorMessage(e)));
    myAssignments().then(setAssignments).catch(() => setAssignments([]));
  }, []);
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
                  accessibilityLabel={SCOPE_LABEL[scope]}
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

      <TutorPreview linkedTutor={active.some((l) => l.status !== "waiting")} />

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
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { fontFamily: fonts.bold, fontSize: 17, color: palette.ink, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  code: { fontFamily: fonts.black, fontSize: 22, letterSpacing: 2, color: palette.roseDeep },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: palette.ink },
  ok: { fontFamily: fonts.semibold, color: palette.success },
});
