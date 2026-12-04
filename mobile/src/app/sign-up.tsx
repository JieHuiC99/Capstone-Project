import { router } from "expo-router";
import { useState } from "react";

import { AuthLayout } from "@/components/auth-layout";
import { Button, ErrorMessage, Field, LinkText } from "@/components/ui";
import { supabase } from "@/lib/supabase";

const MIN_PASSWORD_LENGTH = 8;

/** FR-AUTH-01: register with email and password (Supabase Auth). */
export default function SignUpScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signUp() {
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return setError("Enter your email address.");
    if (password.length < MIN_PASSWORD_LENGTH) {
      return setError(`Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    if (password !== confirm) return setError("The passwords do not match.");

    setBusy(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: trimmedEmail,
      password,
    });
    setBusy(false);
    if (signUpError) return setError(signUpError.message);

    // With email confirmation on, Supabase sends a code and returns no session yet.
    if (!data.session) {
      router.push({ pathname: "/verify-code", params: { mode: "signup", email: trimmedEmail } });
    }
    // Otherwise the new session moves the navigator on to onboarding.
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Your email is used only to sign in and to recover your password."
      say="Nice to meet you!"
      onBack={() => router.back()}
      footer={<LinkText title="Already have an account? Sign in" onPress={() => router.back()} />}
    >
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <Field
        label="Confirm password"
        value={confirm}
        onChangeText={setConfirm}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <ErrorMessage message={error} />
      <Button title="Create account" onPress={signUp} loading={busy} />
    </AuthLayout>
  );
}
