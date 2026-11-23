import { useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";

import { Body, Button, ErrorMessage, LinkText, Screen, Title, colors } from "@/components/ui";
import { fonts } from "@/theme";
import { errorMessage } from "@/lib/api";
import { CONSENT_VERSION, recordConsent } from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import { useProfile } from "@/providers/profile-provider";

/** The statements are CONSENT_VERSION of docs/uat/consent-form.md (see lib/profile.ts). */
const REQUIRED = [
  "I have read the participant information sheet and could ask questions.",
  "I am 18 or older.",
  "Taking part is voluntary. I can withdraw at any time without giving a reason, and have my data deleted (Profile → Delete account).",
  "I agree to use the app and complete the questionnaire.",
  "My speech is processed by speech recognition on the researcher's laptop. Recordings are not stored; the recognised text is kept until the end of the study.",
  "Anonymous results (totals and averages, never my name) may be used in the project report and presentation.",
];

/** NFR-PRIV-01: research consent, asked once before first use. */
export default function ConsentScreen() {
  const { replace } = useProfile();
  const [retention, setRetention] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agree() {
    setError(null);
    setBusy(true);
    try {
      // With consent recorded, the navigator moves on to choosing a level.
      replace(await recordConsent(CONSENT_VERSION, retention));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title>Before you start</Title>
      <Body>
        This app is part of a final-year study at Sunway University. By tapping &quot;I agree&quot; you
        confirm each statement below.
      </Body>
      {REQUIRED.map((text, i) => (
        <View key={text} style={styles.item}>
          <Text style={styles.number}>{i + 1}.</Text>
          <Text style={styles.text}>{text}</Text>
        </View>
      ))}

      <Text style={styles.section}>Optional</Text>
      <View style={styles.switchRow}>
        <Body>
          I will review flashcards for about 5 minutes a day for 7–10 days, and my review results may be
          used for the memory-retention analysis.
        </Body>
        <Switch
          value={retention}
          onValueChange={setRetention}
          accessibilityLabel="Take part in the retention study"
        />
      </View>

      <Body>
        Camera AR (Learn → Look &amp; label) is optional and asks for the camera only when you open it.
        Small snapshots go to the researcher&apos;s laptop to label objects and are never stored;
        people are shown only as &quot;person&quot;, never identified (consent form item 9).
      </Body>

      <ErrorMessage message={error} />
      <Button title="I agree" onPress={agree} loading={busy} />
      <LinkText title="Not now (sign out)" onPress={() => void supabase.auth.signOut({ scope: "local" })} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: "row", gap: 8 },
  number: { fontSize: 15, color: colors.muted, width: 20 },
  text: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.text },
  section: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text, marginTop: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
});
