import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Mascot } from "@/components/mascot";
import { FadeUp, FloatingBlob, Underline } from "@/components/motion";
import { Body, Button, Card, Chip, ErrorMessage, Field, LinkText, Screen, Title } from "@/components/ui";
import { fonts, palette } from "@/theme";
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
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
    <Screen>
      <View style={styles.hero}>
        <FloatingBlob size={200} style={{ top: -50, right: -60 }} />
        <FloatingBlob
          size={140}
          style={{ top: 60, left: -50 }}
          colors={[palette.turquoiseLight, palette.purpleSoft]}
          duration={6800}
        />
        <FadeUp style={styles.brand}>
          <Mascot mood="wave" size={112} />
          <Text style={styles.brandMark}>Lotl</Text>
          <Underline width={130} />
          <Text style={styles.brandName}>Speak it. Keep it.</Text>
        </FadeUp>
        <FadeUp index={1} style={styles.chips}>
          <Chip icon="albums-outline" label="Flashcards" tone="purple" />
          <Chip icon="chatbubbles-outline" label="Conversation" tone="turquoise" />
          <Chip icon="mic-outline" label="Speaking" tone="sun" />
        </FadeUp>
      </View>
      <FadeUp index={2}>
        <Title>Welcome back</Title>
        <Body>Practise conversation, speaking and revision for your language exam.</Body>
      </FadeUp>
      <FadeUp index={3}>
      <Card>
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
      </Card>
      </FadeUp>
      <FadeUp index={4}>
        <LinkText title="Forgot your password?" onPress={() => router.push("/forgot-password")} />
        <LinkText title="New here? Create an account" onPress={() => router.push("/sign-up")} />
      </FadeUp>
    </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: 14, paddingTop: 8 },
  brand: { alignItems: "center", gap: 2 },
  brandMark: { fontSize: 40, fontFamily: fonts.black, color: palette.purple, marginTop: 6 },
  brandName: { fontSize: 15, fontFamily: fonts.semibold, color: palette.muted, letterSpacing: 0.5 },
  chips: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
});
