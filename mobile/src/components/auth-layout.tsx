import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import type { PropsWithChildren, ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Wordmark } from "@/components/brand";
import { Lotl } from "@/components/lotl";
import { FadeUp, FloatingBlob } from "@/components/motion";
import { Backdrop, type IconName } from "@/components/ui";
import { useLayout } from "@/hooks/use-layout";
import { fonts, gradients, palette, radius, shadows, type } from "@/theme";

const PROMISES: { icon: IconName; title: string; line: string }[] = [
  { icon: "chatbubbles", title: "Talk with Lotl", line: "Chat or speak at your level, with gentle grammar tips." },
  { icon: "cafe", title: "Walk into the 3D café", line: "Order in your new language, then point your camera at things." },
  { icon: "albums", title: "Cards that remember for you", line: "FSRS shows each word just before you would forget it." },
];

type Props = PropsWithChildren<{
  title: string;
  subtitle?: string;
  /** Links under the form (create account, forgot password). */
  footer?: ReactNode;
  /** Shows a back link above the form (screens without a navigation bar). */
  onBack?: () => void;
  /** Lotl's line in the speech bubble. */
  say?: string;
}>;

/**
 * Sign-in, sign-up and password screens (4 Dec redesign). Laptop: a split screen with the brand
 * story on a gradient panel and the form on the right. Phone: a gradient hero with Lotl and the
 * wordmark, and the form card rising over its lower edge.
 */
export function AuthLayout({ title, subtitle, footer, onBack, say = "Hi! Ready to talk?", children }: Props) {
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();

  const form = (
    <FadeUp index={1} style={[styles.card, wide && styles.cardWide]}>
      {onBack ? (
        <Pressable accessibilityRole="link" accessibilityLabel="Back" onPress={onBack} style={styles.back} hitSlop={10}>
          <Ionicons name="arrow-back" size={18} color={palette.roseDeep} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
      ) : null}
      <View style={{ gap: 4 }}>
        <Text style={type.h1} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      <View style={styles.fields}>{children}</View>
    </FadeUp>
  );

  if (wide) {
    return (
      <View style={styles.split}>
        <LinearGradient colors={gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.story}>
          <FloatingBlob size={320} style={{ top: -90, right: -80 }} colors={["rgba(255,255,255,0.55)", "rgba(127,224,214,0.4)"]} />
          <FloatingBlob size={220} style={{ bottom: -60, left: -50 }} colors={["rgba(127,224,214,0.45)", "rgba(255,255,255,0.4)"]} duration={7000} />
          <View style={styles.storyInner}>
            <FadeUp style={styles.storyBrand}>
              <Wordmark size={76} color={palette.ink} />
              <Text style={styles.tagline}>Speak it. Keep it.</Text>
            </FadeUp>
            <FadeUp index={1}>
              <Lotl emotion="happy" size="lg" say={say} />
            </FadeUp>
            <View style={styles.promises}>
              {PROMISES.map((p, i) => (
                <FadeUp key={p.title} index={2 + i} style={styles.promise}>
                  <View style={styles.promiseIcon}>
                    <Ionicons name={p.icon} size={20} color={palette.roseDeep} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.promiseTitle}>{p.title}</Text>
                    <Text style={styles.promiseLine}>{p.line}</Text>
                  </View>
                </FadeUp>
              ))}
            </View>
            <Text style={styles.small}>Japanese, Korean, Mandarin and English · free and open source</Text>
          </View>
        </LinearGradient>
        <Backdrop style={styles.formSide}>
          <ScrollView contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled">
            {form}
            {footer ? <FadeUp index={2} style={styles.footer}>{footer}</FadeUp> : null}
          </ScrollView>
        </Backdrop>
      </View>
    );
  }

  return (
    <Backdrop>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} keyboardShouldPersistTaps="handled">
        <LinearGradient
          colors={gradients.hero}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.hero, { paddingTop: insets.top + 18 }]}
        >
          <FloatingBlob size={200} style={{ top: -60, right: -60 }} colors={["rgba(255,255,255,0.55)", "rgba(127,224,214,0.4)"]} />
          <FadeUp style={styles.heroRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <Wordmark size={52} color={palette.ink} />
              <Text style={styles.tagline}>Speak it. Keep it.</Text>
            </View>
            <Lotl emotion="happy" size="md" decorative />
          </FadeUp>
        </LinearGradient>
        <View style={styles.phoneBody}>
          {form}
          {footer ? <FadeUp index={2} style={styles.footer}>{footer}</FadeUp> : null}
        </View>
      </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  split: { flex: 1, flexDirection: "row" },
  story: { flex: 1.1, overflow: "hidden", justifyContent: "center", padding: 56 },
  storyInner: { maxWidth: 520, gap: 28, alignSelf: "center", width: "100%" },
  storyBrand: { gap: 6 },
  tagline: { fontFamily: fonts.semibold, fontSize: 17, color: palette.ink, opacity: 0.75, letterSpacing: 0.3 },
  promises: { gap: 14 },
  promise: { flexDirection: "row", alignItems: "center", gap: 14 },
  promiseIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.75)",
    alignItems: "center",
    justifyContent: "center",
  },
  promiseTitle: { fontFamily: fonts.bold, fontSize: 16, color: palette.ink },
  promiseLine: { fontFamily: fonts.regular, fontSize: 14, color: palette.ink, opacity: 0.75 },
  small: { fontFamily: fonts.medium, fontSize: 12, color: palette.ink, opacity: 0.6 },
  formSide: { flex: 1 },
  formScroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 40, gap: 18 },
  hero: {
    paddingHorizontal: 24,
    paddingBottom: 56,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: "hidden",
  },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  phoneBody: { paddingHorizontal: 18, marginTop: -36, gap: 18, width: "100%", maxWidth: 520, alignSelf: "center" },
  card: {
    backgroundColor: palette.paper,
    borderRadius: radius.panel,
    borderWidth: 1,
    borderColor: palette.line,
    padding: 22,
    gap: 18,
    ...shadows.lift,
  },
  cardWide: { width: "100%", maxWidth: 440, padding: 32 },
  subtitle: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: palette.muted },
  fields: { gap: 14 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 32 },
  backText: { fontFamily: fonts.semibold, fontSize: 14, color: palette.roseDeep },
  footer: { alignItems: "center", gap: 6, width: "100%", maxWidth: 440 },
});
