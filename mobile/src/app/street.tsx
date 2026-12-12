import { router, Stack, useIsFocused } from "expo-router";
import { useCallback, useState } from "react";

import { Body, Button, Screen, Title } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { listScenarios, startScenario } from "@/lib/chat";
import { useProfile } from "@/providers/profile-provider";
import { glAvailable, isCafeScenario } from "@/world/cafe-state";
import { Sideways } from "@/world/sideways";
import { StreetWorld } from "@/world/street/street-world";
import { streetLanguage } from "@/world/street/words";

/**
 * Lotl Street (FR-WORLD-01): the 3D shopping street in the learner's course language. Its
 * café door starts the café roleplay, which opens on top; leaving the café comes back out
 * onto the street where the learner was standing. Without WebGL the street is not shown.
 */
export default function StreetScreen() {
  const language = streetLanguage(useProfile().profile?.target_language);
  const focused = useIsFocused();
  const [failed, setFailed] = useState(() => !glAvailable());
  const [entering, setEntering] = useState(false);
  const [enterError, setEnterError] = useState<string | null>(null);

  const enterCafe = useCallback(async () => {
    setEntering(true);
    setEnterError(null);
    try {
      const cafe = (await listScenarios()).find((s) => isCafeScenario(s.slug));
      if (!cafe) {
        setEnterError("The café is closed for this course.");
        return;
      }
      const conversation = await startScenario(cafe.id);
      router.push({ pathname: "/roleplay/[id]", params: { id: String(conversation.id) } });
    } catch (e) {
      setEnterError(errorMessage(e));
    } finally {
      setEntering(false);
    }
  }, []);

  if (failed) {
    return (
      <Screen>
        <Stack.Screen options={{ orientation: "portrait", headerShown: true, title: "Lotl Street" }} />
        <Title>Lotl Street needs 3D graphics</Title>
        <Body>This browser or device cannot draw the 3D street. You can still order at the café as a chat roleplay.</Body>
        <Button title="Open the café roleplay" onPress={() => router.replace("/roleplay?start=cafe")} />
      </Screen>
    );
  }

  return (
    <>
      <Stack.Screen options={{ orientation: "landscape", headerShown: false }} />
      <Sideways>
      <StreetWorld
        language={language}
        active={focused}
        entering={entering}
        enterError={enterError}
        onEnterCafe={() => void enterCafe()}
        onError={(e) => {
          console.warn("[street] 3D street failed", e);
          setFailed(true);
        }}
        onLeave={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      />
      </Sideways>
    </>
  );
}
