import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { Body, Button, ErrorMessage, Field, Screen, Title } from "@/components/ui";
import { supabase } from "@/lib/supabase";

const MIN_PASSWORD_LENGTH = 8;

/**
 * Enter the code Supabase emailed, either to confirm a new account
 * (mode=signup) or to reset a password (mode=recovery). Codes avoid deep
 * links, which are unreliable in Expo Go.
 */
export default function VerifyCodeScreen() {
  const { mode, email } = useLocalSearchParams<{ mode?: string; email?: string }>();
  const isRecovery = mode === "recovery";
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify() {
    setError(null);
    const token = code.trim();
    if (!email) return setError("Missing email address. Go back and start again.");
    if (!/^\d{6,10}$/.test(token)) return setError("Enter the numeric code from the email.");
    if (isRecovery && password.length < MIN_PASSWORD_LENGTH) {
      return setError(`Use a new password of at least ${MIN_PASSWORD_LENGTH} characters.`);
    }

    setBusy(true);
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email,
      token,
      type: isRecovery ? "recovery" : "email",
    });
    if (verifyError) {
      setBusy(false);
      return setError(verifyError.message);
    }

    // A valid recovery code signs the user in; now set the new password.
    if (isRecovery) {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setBusy(false);
        return setError(`Code accepted, but the new password was not saved: ${updateError.message}`);
      }
    }
    setBusy(false);
    router.replace("/");
  }

  return (
    <Screen>
      <Title>{isRecovery ? "Choose a new password" : "Confirm your email"}</Title>
      <Body>Enter the code we sent to {email ?? "your email"}.</Body>
      <Field
        label="Code"
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={10}
      />
      {isRecovery ? (
        <Field
          label="New password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
      ) : null}
      <ErrorMessage message={error} />
      <Button title={isRecovery ? "Save new password" : "Confirm"} onPress={verify} loading={busy} />
    </Screen>
  );
}
