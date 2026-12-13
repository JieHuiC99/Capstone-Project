import {
  Urbanist_400Regular,
  Urbanist_500Medium,
  Urbanist_600SemiBold,
  Urbanist_700Bold,
  Urbanist_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/urbanist";
import { router, Stack, type Href } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { Platform, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { ServerWakeBanner } from "@/components/server-wake-banner";
import { CenteredLoading, colors } from "@/components/ui";
import { VoiceMissingBanner } from "@/components/voice-missing-banner";
import { serverWaker } from "@/lib/api";
import { journeyStage, resumeHref } from "@/lib/journey";
import { AuthProvider, useAuth } from "@/providers/auth-provider";
import { IntroProvider, useIntro } from "@/providers/intro-provider";
import { ProfileProvider, useProfile } from "@/providers/profile-provider";
import { fonts, palette } from "@/theme";
import { ALPHABET } from "@/lib/languages";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * One back arrow for every screen. With history it goes back to the actual previous screen; a page
 * opened directly or refreshed has no history (the stack would show no arrow at all and the learner
 * would be stuck), so there it goes Home.
 */
export function backArrow({ canGoBack, tintColor }: { canGoBack?: boolean; tintColor?: unknown }) {
  return (
    <Pressable
      onPress={() => (canGoBack && router.canGoBack() ? router.back() : router.replace("/"))}
      accessibilityRole="link"
      accessibilityLabel={canGoBack ? "Back" : "Home, back"}
      hitSlop={12}
      style={{ padding: 6 }}
      testID="header-back"
    >
      <Ionicons name="arrow-back" size={24} color={typeof tintColor === "string" ? tintColor : palette.roseDeep} />
    </Pressable>
  );
}

export default function RootLayout() {
  const [loaded, failed] = useFonts({
    Urbanist_400Regular,
    Urbanist_500Medium,
    Urbanist_600SemiBold,
    Urbanist_700Bold,
    Urbanist_800ExtraBold,
  });

  useEffect(() => {
    if (loaded || failed) void SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, failed]);

  // Wake the hosted API while the learner is still signing in, so the first screen after sign-in
  // does not wait for a cold start (12 Dec: a new account sometimes took long to load).
  useEffect(() => {
    void serverWaker.ensureAwake();
  }, []);

  // If the font cannot load, carry on with the system font rather than blocking the app.
  if (!loaded && !failed) return null;

  return (
    <AuthProvider>
      <ProfileProvider>
        <IntroProvider>
          <StatusBar style="dark" />
          <View style={{ flex: 1 }}>
            <ServerWakeBanner />
            <RootNavigator />
            <VoiceMissingBanner />
          </View>
        </IntroProvider>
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
  const { seen } = useIntro();
  // Web: the address the visit opened with, reopened once the learner is in the app.
  const opened = useRef(
    Platform.OS === "web" && typeof window !== "undefined"
      ? resumeHref(window.location.pathname, window.location.search)
      : null,
  );

  const stage = isLoading ? "loading" : journeyStage(session !== null, profile, seen);

  useEffect(() => {
    if (stage !== "ready" || !opened.current) return;
    const href = opened.current;
    opened.current = null;
    // After the ready screens have mounted.
    const timer = setTimeout(() => router.replace(href as Href), 0);
    return () => clearTimeout(timer);
  }, [stage]);

  if (isLoading) return <CenteredLoading />; // reading the stored session

  const alphabet = ALPHABET[profile?.target_language ?? "ja"];

  return (
    <Stack
      screenOptions={{
        headerTitleAlign: "center",
        headerShadowVisible: false,
        headerStyle: { backgroundColor: palette.wash },
        headerTintColor: palette.roseDeep,
        headerTitleStyle: { fontFamily: fonts.bold, color: palette.ink },
        contentStyle: { backgroundColor: colors.background },
        animation: "slide_from_right",
        headerLeft: backArrow,
      }}
    >
      <Stack.Protected guard={stage === "signed-out"}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="sign-up" options={{ headerShown: false }} />
        <Stack.Screen name="forgot-password" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={stage === "loading"}>
        <Stack.Screen name="loading" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={stage === "consent"}>
        <Stack.Screen name="consent" options={{ title: "Study consent", headerBackVisible: false, headerLeft: () => null }} />
      </Stack.Protected>

      <Stack.Protected guard={stage === "onboarding"}>
        <Stack.Screen name="onboarding" options={{ title: "Welcome", headerBackVisible: false, headerLeft: () => null }} />
      </Stack.Protected>

      <Stack.Protected guard={stage === "intro"}>
        <Stack.Screen name="intro" options={{ headerShown: false, animation: "fade" }} />
      </Stack.Protected>

      <Stack.Protected guard={stage === "ready"}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Home" }} />
        <Stack.Screen name="chat" options={{ title: "Talk with Lotl" }} />
        <Stack.Screen name="chats" options={{ title: "Your chats" }} />
        <Stack.Screen name="guide" options={{ title: "Getting started" }} />
        <Stack.Screen name="practice" options={{ title: "Speaking practice" }} />
        <Stack.Screen name="listening" options={{ title: "Listening" }} />
        <Stack.Screen name="weak-points" options={{ title: "Weak points" }} />
        <Stack.Screen name="summary/[id]" options={{ title: "Chat recap" }} />
        <Stack.Screen name="lotl-gallery" options={{ title: "Meet Lotl" }} />
        <Stack.Screen name="cards" options={{ title: "Browse cards" }} />
        <Stack.Screen name="study" options={{ title: "Study" }} />
        <Stack.Screen name="decks/index" options={{ title: "Decks" }} />
        <Stack.Screen name="decks/[id]/index" options={{ title: "Deck" }} />
        <Stack.Screen name="decks/[id]/study" options={{ title: "Study" }} />
        <Stack.Screen name="decks/[id]/cards" options={{ title: "Cards" }} />
        <Stack.Screen name="decks/card" options={{ title: "Card" }} />
        <Stack.Screen name="card/[id]" options={{ title: "Card info" }} />
        <Stack.Screen name="deck-options" options={{ title: "Study settings" }} />
        <Stack.Screen name="custom-study" options={{ title: "Custom study" }} />
        <Stack.Screen name="read" options={{ title: "Read & mine" }} />
        <Stack.Screen name="exam" options={{ title: "Exam centre" }} />
        <Stack.Screen name="paper/[id]" options={{ title: "Past paper" }} />
        <Stack.Screen name="tutors" options={{ title: "Tutors" }} />
        <Stack.Screen name="shadowing" options={{ title: "Shadowing" }} />
        <Stack.Screen
          name="ar"
          options={{
            title: "Look & label",
            // The camera fills the screen behind a see-through header (4 Dec feedback).
            headerTransparent: true,
            headerStyle: { backgroundColor: "rgba(0, 0, 0, 0.25)" },
            headerTintColor: "#FFFFFF",
            headerTitleStyle: { fontFamily: fonts.bold, color: "#FFFFFF" },
          }}
        />
        <Stack.Screen name="tutor-dashboard" options={{ title: "Tutor dashboard" }} />
        <Stack.Screen name="live/index" options={{ title: "Talk live" }} />
        <Stack.Screen name="live/[id]" options={{ title: "Live room" }} />
        <Stack.Screen name="live/summary/[id]" options={{ title: "Summary", headerBackVisible: false, headerLeft: () => null }} />
        <Stack.Screen name="kana" options={{ title: alphabet.title }} />
        <Stack.Screen name="kana-lesson/[id]" options={{ title: alphabet.lesson }} />
        <Stack.Screen name="cert/index" options={{ title: "Mock test" }} />
        <Stack.Screen name="cert/[id]" options={{ title: "Mock test" }} />
        <Stack.Screen name="roleplay/index" options={{ title: "Roleplay" }} />
        <Stack.Screen name="roleplay/[id]" options={{ title: "Roleplay" }} />
        <Stack.Screen name="street" options={{ title: "Lotl Street", headerShown: false }} />
      </Stack.Protected>

      {/* Available in every state: verifying a code signs the user in part-way through. */}
      <Stack.Screen name="verify-code" options={{ headerShown: false }} />
    </Stack>
  );
}
