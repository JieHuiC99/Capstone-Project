import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { CenteredLoading, colors } from "@/components/ui";
import { journeyStage } from "@/lib/journey";
import { AuthProvider, useAuth } from "@/providers/auth-provider";
import { ProfileProvider, useProfile } from "@/providers/profile-provider";

export default function RootLayout() {
  return (
    <AuthProvider>
      <ProfileProvider>
        <StatusBar style="dark" />
        <RootNavigator />
      </ProfileProvider>
    </AuthProvider>
  );
}

/**
 * Which screens exist depends on the learner's state. Stack.Protected hides a
 * group when its guard is false; navigating to a hidden screen falls back to the
 * first available screen, so the groups are listed in journey order.
 */
function RootNavigator() {
  const { session, isLoading } = useAuth();
  const { profile } = useProfile();

  if (isLoading) return <CenteredLoading />; // reading the stored session

  const stage = journeyStage(session !== null, profile);

  return (
    <Stack
      screenOptions={{
        headerTitleAlign: "center",
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Protected guard={stage === "signed-out"}>
        <Stack.Screen name="sign-in" options={{ title: "Sign in" }} />
        <Stack.Screen name="sign-up" options={{ title: "Create account" }} />
        <Stack.Screen name="forgot-password" options={{ title: "Reset password" }} />
      </Stack.Protected>

      <Stack.Protected guard={stage === "loading"}>
        <Stack.Screen name="loading" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={stage === "consent"}>
        <Stack.Screen name="consent" options={{ title: "Study consent", headerBackVisible: false }} />
      </Stack.Protected>

      <Stack.Protected guard={stage === "onboarding"}>
        <Stack.Screen name="onboarding" options={{ title: "Welcome", headerBackVisible: false }} />
      </Stack.Protected>

      <Stack.Protected guard={stage === "ready"}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Home" }} />
        <Stack.Screen name="chat" options={{ title: "Conversation" }} />
        <Stack.Screen name="practice" options={{ title: "Speaking practice" }} />
        <Stack.Screen name="cert/index" options={{ title: "Mock test" }} />
        <Stack.Screen name="cert/[id]" options={{ title: "Mock test" }} />
        <Stack.Screen name="roleplay/index" options={{ title: "Roleplay" }} />
        <Stack.Screen name="roleplay/[id]" options={{ title: "Roleplay" }} />
      </Stack.Protected>

      {/* Available in every state: verifying a code signs the user in part-way through. */}
      <Stack.Screen name="verify-code" options={{ title: "Enter code" }} />
      <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
    </Stack>
  );
}
