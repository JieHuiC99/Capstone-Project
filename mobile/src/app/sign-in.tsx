import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Body, Button, colors, ErrorMessage, Field, LinkText, Screen, Title } from "@/components/ui";
import { signInWithGoogle } from "@/lib/oauth";
import { supabase } from "@/lib/supabase";

/** FR-AUTH-01: sign in with email and password (Supabase Auth). */
export default function SignInScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** FR-AUTH-04: Google via Supabase; the navigator moves on when the session arrives. */
  async function google() {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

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
    <Screen>
      <View style={styles.brand}>
        <Text style={styles.brandMark}>日本語</Text>
        <Text style={styles.brandName}>Language Coach</Text>
      </View>
      <Title>Welcome back</Title>
      <Body>Practise Japanese conversation, speaking and revision for the JLPT.</Body>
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
      />
      <ErrorMessage message={error} />
      <Button title="Sign in" onPress={signIn} loading={busy} />
      <Button title="Continue with Google" variant="secondary" onPress={google} disabled={busy} />
      <LinkText title="Forgot your password?" onPress={() => router.push("/forgot-password")} />
      <LinkText title="New here? Create an account" onPress={() => router.push("/sign-up")} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: "center", gap: 2, marginTop: 8, marginBottom: 8 },
  brandMark: { fontSize: 34, fontWeight: "700", color: colors.primary },
  brandName: { fontSize: 15, fontWeight: "600", color: colors.muted, letterSpacing: 0.5 },
});
