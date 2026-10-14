import { router } from "expo-router";
import { useState } from "react";

import { Body, Button, ErrorMessage, Field, Screen, Title } from "@/components/ui";
import { supabase } from "@/lib/supabase";

/** FR-AUTH-01: request a password-reset code by email. */
export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode() {
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return setError("Enter the email you signed up with.");

    setBusy(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail);
    setBusy(false);
    if (resetError) return setError(resetError.message);

    // Supabase does not reveal whether the email exists, so always continue.
    router.push({ pathname: "/verify-code", params: { mode: "recovery", email: trimmedEmail } });
  }

  return (
    <Screen>
      <Title>Reset your password</Title>
      <Body>We will email you a code. Enter it on the next screen with your new password.</Body>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <ErrorMessage message={error} />
      <Button title="Send code" onPress={sendCode} loading={busy} />
    </Screen>
  );
}
