import Ionicons from "@expo/vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { fonts, palette } from "@/theme";

/** Where "I know about typing in my own language" is remembered on this device. */
export const NATIVE_TIP_KEY = "lotl.native-tip-dismissed";

/** Only these courses can tell a message in another language by its script (see the server). */
const SCRIPT_COURSES = new Set(["ja", "ko", "zh"]);

/**
 * 15 Dec: tells learners they can type in their own language when they do not know how to say
 * something, and Lotl will say it in the course language. Hidden once they dismiss it or have
 * used it (`used`), and for courses that cannot tell the two languages apart.
 */
export function NativeTip({ language, languageName, used }: { language: string; languageName: string; used: boolean }) {
  const [hidden, setHidden] = useState(true); // until the saved choice is read: no flash
  useEffect(() => {
    AsyncStorage.getItem(NATIVE_TIP_KEY)
      .then((v) => setHidden(v === "1"))
      .catch(() => setHidden(false));
  }, []);
  useEffect(() => {
    if (used) void AsyncStorage.setItem(NATIVE_TIP_KEY, "1").catch(() => undefined);
  }, [used]);

  if (hidden || used || !SCRIPT_COURSES.has(language)) return null;
  return (
    <View style={styles.tip} testID="native-tip">
      <Ionicons name="bulb-outline" size={18} color={palette.turquoiseDeep} />
      <Text style={styles.text}>
        Not sure how to say it? Type it in English (or any language you know) and Lotl will say it in {languageName} for you.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hide this tip"
        hitSlop={10}
        onPress={() => {
          setHidden(true);
          void AsyncStorage.setItem(NATIVE_TIP_KEY, "1").catch(() => undefined);
        }}
      >
        <Ionicons name="close" size={18} color={palette.muted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  tip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#E6F7F4",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  text: { flex: 1, fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: palette.ink },
});
