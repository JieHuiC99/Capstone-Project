import { router } from "expo-router";
import { useState } from "react";

import { AuthLayout } from "@/components/auth-layout";
import { Button, ErrorMessage, Field, LinkText } from "@/components/ui";
import { supabase } from "@/lib/supabase";

/** FR-AUTH-01: sign in with email and password (Supabase Auth). */
export default function SignInScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn() {
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    // On success the session changes and the navigator moves on by itself.
    if (signInError) setError(signInError.message);
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Practise conversation, speaking and revision for your language exam."
      footer={
        <>
          <LinkText title="Forgot your password?" onPress={() => router.push("/forgot-password")} />
          <LinkText title="New here? Create an account" onPress={() => router.push("/sign-up")} />
        </>
      }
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
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={signIn}
      />
      <ErrorMessage message={error} />
      <Button title="Sign in" onPress={signIn} loading={busy} />
    </AuthLayout>
  );
}
