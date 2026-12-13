import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Lotl } from "@/components/lotl";
import { FadeUp } from "@/components/motion";
import { Body, Button, Card, Eyebrow, Screen } from "@/components/ui";
import { DAILY_ROUTINE, guideSteps, markGuideSeen, TIPS } from "@/lib/guide";
import { LANGUAGE_NAMES } from "@/lib/speech";
import { useProfile } from "@/providers/profile-provider";
import { fonts, palette, type } from "@/theme";

/** 15 Dec: "where do I start?" A short guide to what to do first and what each part gives you. */
export default function GuideScreen() {
  const { profile } = useProfile();
  const language = LANGUAGE_NAMES[profile?.target_language ?? "ja"] ?? "your language";
  useEffect(() => {
    void markGuideSeen();
  }, []);

  return (
    <Screen>
      <FadeUp style={styles.head}>
        <Lotl emotion="excited" size="sm" decorative />
        <View style={{ flex: 1, gap: 2 }}>
          <Eyebrow>Start here</Eyebrow>
          <Text style={type.h1}>Welcome to Lotl</Text>
        </View>
      </FadeUp>
      <Body>
        Lotl helps you learn {language} by using it, not only by memorising. Here is the best way to start, and what
        each part does for you.
      </Body>

      {guideSteps(language).map((step, i) => (
        <FadeUp key={step.title} index={i}>
          <Card style={styles.card}>
            <View style={styles.row}>
              <View style={styles.badge}>
                <Ionicons name={step.icon as never} size={22} color={palette.rose} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.title}>
                  {i + 1}. {step.title}
                </Text>
                <Text style={styles.what}>{step.what}</Text>
                <Text style={styles.why}>
                  <Text style={{ fontFamily: fonts.bold }}>Why it helps: </Text>
                  {step.why}
                </Text>
              </View>
            </View>
            <Button title={step.action} variant="secondary" onPress={() => router.push(step.href as Href)} />
          </Card>
        </FadeUp>
      ))}

      <Card style={styles.card}>
        <Text style={styles.title}>A good day takes about 15 minutes</Text>
        {DAILY_ROUTINE.map((line, i) => (
          <View key={line} style={styles.tipRow}>
            <Text style={styles.number}>{i + 1}</Text>
            <Text style={styles.what}>{line}</Text>
          </View>
        ))}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.title}>Handy to know</Text>
        {TIPS.map((tip) => (
          <View key={tip} style={styles.tipRow}>
            <Ionicons name="bulb-outline" size={18} color={palette.turquoiseDeep} />
            <Text style={styles.what}>{tip}</Text>
          </View>
        ))}
      </Card>

      <Button title="Let's go" onPress={() => router.replace("/" as Href)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  card: { gap: 12 },
  row: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  badge: { width: 44, height: 44, borderRadius: 22, backgroundColor: palette.roseSoft, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  what: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: palette.ink },
  why: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, color: palette.turquoiseDeep },
  tipRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  number: { fontFamily: fonts.bold, fontSize: 15, color: palette.rose, width: 18 },
});
