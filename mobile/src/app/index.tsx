import { StyleSheet, Text, View } from "react-native";

// Placeholder home screen. Sign-in, onboarding and the profile screen
// replace this in Sprint 1 (FR-AUTH-01, FR-AUTH-02).
export default function Index() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Language Coach</Text>
      <Text>Prototype scaffold — authentication coming in Sprint 1.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: "600",
  },
});
