import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Body, CenteredLoading, colors, ErrorMessage, Screen, Title } from "@/components/ui";
import { fonts } from "@/theme";
import { errorMessage } from "@/lib/api";
import { listScenarios, startScenario, type Scenario } from "@/lib/chat";
import { isCafeScenario } from "@/world/cafe-state";

/** Choose a human-authored roleplay scenario (FR-RP-01). */
export default function ScenarioListScreen() {
  const [scenarios, setScenarios] = useState<Scenario[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<number | null>(null);
  // "/roleplay?start=cafe" (Home and sidebar shortcuts) opens the 3D café straight away.
  const { start: startParam } = useLocalSearchParams<{ start?: string }>();
  const autoStarted = useRef(false);

  useFocusEffect(
    useCallback(() => {
      listScenarios()
        .then(setScenarios)
        .catch((e) => setError(errorMessage(e)));
    }, []),
  );

  async function start(scenario: Scenario, replace = false) {
    setStarting(scenario.id);
    setError(null);
    try {
      const conversation = await startScenario(scenario.id);
      const target = { pathname: "/roleplay/[id]" as const, params: { id: String(conversation.id) } };
      if (replace) router.replace(target);
      else router.push(target);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setStarting(null);
    }
  }

  useEffect(() => {
    if (startParam !== "cafe" || !scenarios || autoStarted.current) return;
    const cafe = scenarios.find((s) => isCafeScenario(s.slug));
    if (!cafe) return; // this course has no café scene: show the list
    autoStarted.current = true;
    void start(cafe, true);
  }, [startParam, scenarios]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!scenarios && !error) return <CenteredLoading />;

  return (
    <Screen>
      <Title>Roleplay</Title>
      <Body>
        Practise a real situation. Your partner follows a script written for beginners; tips
        appear above the input if you get stuck.
      </Body>
      <ErrorMessage message={error} />
      {scenarios?.map((scenario) => (
        <Pressable
          key={scenario.id}
          accessibilityRole="button"
          onPress={() => start(scenario)}
          disabled={starting !== null}
          style={({ pressed }) => [styles.card, (pressed || starting === scenario.id) && styles.dimmed]}
        >
          <View style={styles.row}>
            <Text style={styles.title}>{scenario.title}</Text>
            <Text style={styles.level}>
              {isCafeScenario(scenario.slug) ? "3D · " : ""}
              {scenario.level}
            </Text>
          </View>
          <Text style={styles.description}>{scenario.description}</Text>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 6,
  },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  title: { fontSize: 17, fontFamily: fonts.semibold, color: colors.text, flexShrink: 1 },
  level: { fontSize: 13, fontFamily: fonts.bold, color: colors.primary },
  description: { fontSize: 14, lineHeight: 20, color: colors.muted },
  dimmed: { opacity: 0.6 },
});
