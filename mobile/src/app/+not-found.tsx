import { router, Stack } from "expo-router";
import { View } from "react-native";

import { Lotl } from "@/components/lotl";
import { Body, Button, Screen, Title } from "@/components/ui";
import { LOTL_LINES } from "@/lib/lotl-lines";

/** Unknown address (mostly on the web): Lotl is confused and points the way home (FR-UI-03). */
export default function NotFound() {
  return (
    <Screen>
      <Stack.Screen options={{ title: "Not found" }} />
      <View style={{ alignItems: "center", gap: 12, paddingTop: 24 }}>
        <Lotl emotion="confused" size="lg" say={LOTL_LINES.notFound} />
        <Title>Page not found</Title>
        <Body>The link may be old or mistyped. Your cards and progress are safe.</Body>
      </View>
      <Button title="Back to home" onPress={() => router.replace("/")} />
    </Screen>
  );
}
