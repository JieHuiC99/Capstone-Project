import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Body, Button, ErrorMessage, Field } from "@/components/ui";
import { saveGuestProgress } from "@/lib/guest";
import { fonts, palette } from "@/theme";

/**
 * FR-AUTH-05: shown on the profile of a guest. Explains that guest progress lives on this device
 * and offers to attach an email and password to the same account, so nothing is lost.
 */
export function GuestSave() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    if (!email.trim() || password.length < 6) {
      setError("Enter your email and a password of at least 6 characters.");
      return;
    }
    setBusy(true);
    const problem = await saveGuestProgress(email, password);
    setBusy(false);
    if (problem) setError(problem);
    else setSent(true);
  }

  return (
    <View style={styles.box} testID="guest-save">
      <Text style={styles.title}>You are using Lotl as a guest</Text>
      <Body>
        Your progress is kept on this device only. Add an email to keep it safe and use it on other devices. Nothing you
        have done is lost.
      </Body>
      {sent ? (
        <Text style={styles.sent} accessibilityLiveRegion="polite">
          Almost done: open the email we sent to {email.trim()} and tap the link to confirm.
        </Text>
      ) : (
        <>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
          <ErrorMessage message={error} />
          <Button title="Save my progress" icon="save-outline" onPress={save} loading={busy} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10 },
  title: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  sent: { fontFamily: fonts.semibold, fontSize: 14, color: palette.roseDeep },
});
