import { StyleSheet, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { Backdrop, Body, Button, CenteredLoading, ErrorMessage, Title } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { useProfile } from "@/providers/profile-provider";

/** Shown while the signed-in learner's profile loads from the API, or if it fails. */
export default function LoadingScreen() {
  const { error, isLoading, refresh } = useProfile();

  if (!error) return <CenteredLoading label="Loading your profile…" />;

  return (
    <Backdrop>
    <View style={styles.container}>
      <View style={{ alignItems: "center" }}>
        <Lotl emotion="thinking" size="md" decorative />
      </View>
      <Title>Can&apos;t load your profile</Title>
      <Body>You are signed in, but the app could not reach the learning server.</Body>
      <ErrorMessage message={error} />
      <Button title="Try again" onPress={refresh} loading={isLoading} />
      <Button
        title="Sign out"
        variant="secondary"
        onPress={() => void supabase.auth.signOut({ scope: "local" })}
      />
    </View>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 20, gap: 16 },
});
