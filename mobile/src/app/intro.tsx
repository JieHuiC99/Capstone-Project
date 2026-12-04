import { useRef, useState } from "react";
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import Animated, { useAnimatedStyle, withSpring } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";

import { Wordmark } from "@/components/brand";

import { Lotl, type LotlEmotion } from "@/components/lotl";
import { FadeUp, FloatingBlob } from "@/components/motion";
import { Backdrop, Button, Eyebrow, LinkText, type IconName } from "@/components/ui";
import { useIntro } from "@/providers/intro-provider";
import { MAX_CONTENT_WIDTH, palette, type } from "@/theme";

export const SLIDES: {
  eyebrow: string;
  title: string;
  body: string;
  emotion: LotlEmotion;
  icon: IconName;
  /** The gradient "stage" behind Lotl on this card. */
  stage: readonly [string, string];
}[] = [
  {
    eyebrow: "Review",
    title: "A few cards a day, at the right time",
    body: "The scheduler shows each word just before you would forget it. Rate how well you remembered and it plans the next review.",
    emotion: "happy",
    icon: "albums-outline",
    stage: ["#FFB3C7", "#FFE3EC"],
  },
  {
    eyebrow: "Learn",
    title: "Talk, role-play and test yourself",
    body: "Chat with grammar tips, act out a café order, practise speaking aloud, and try a mock exam.",
    emotion: "thinking",
    icon: "chatbubbles-outline",
    stage: ["#7FE0D6", "#E3F8F5"],
  },
  {
    eyebrow: "Progress",
    title: "See yourself improve",
    body: "Your daily goal, streak, recall rate and readiness are worked out from what you actually do. New to the alphabet? Start with the lessons.",
    emotion: "excited",
    icon: "stats-chart-outline",
    stage: ["#FFD58A", "#FFF3D6"],
  },
];

function Dot({ active }: { active: boolean }) {
  const style = useAnimatedStyle(() => ({
    width: withSpring(active ? 22 : 8),
    backgroundColor: active ? palette.rose : palette.line,
  }));
  return <Animated.View style={[styles.dot, style]} />;
}

/** FR-UI-04: three swipeable cards shown once, after consent and the level choice. */
export default function IntroScreen() {
  const { markSeen } = useIntro();
  const { width, height } = useWindowDimensions();
  const pageWidth = Math.min(width, MAX_CONTENT_WIDTH);
  // A short phone gets a smaller picture, so the text and the button still fit on screen.
  const stageSize = Math.max(140, Math.min(230, Math.round(height * 0.3)));
  const [page, setPage] = useState(0);
  const list = useRef<FlatList<(typeof SLIDES)[number]>>(null);
  const last = page === SLIDES.length - 1;

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    setPage(Math.round(e.nativeEvent.contentOffset.x / pageWidth));
  }

  function next() {
    if (last) return void markSeen();
    list.current?.scrollToIndex({ index: page + 1, animated: true });
    setPage(page + 1);
  }

  return (
    <Backdrop>
      <SafeAreaView style={styles.safe}>
        <FloatingBlob size={220} style={{ top: -60, right: -70 }} />
        <FloatingBlob size={160} style={{ bottom: 120, left: -60 }} colors={[palette.turquoiseLight, palette.roseSoft]} duration={6400} />
        <View style={styles.top}>
          <Wordmark size={30} />
          <LinkText title="Skip" onPress={() => void markSeen()} />
        </View>
        <View style={{ flex: 1, alignItems: "center" }}>
          <FlatList
            ref={list}
            data={SLIDES}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onScroll}
            keyExtractor={(s) => s.eyebrow}
            style={{ width: pageWidth }}
            getItemLayout={(_, index) => ({ length: pageWidth, offset: pageWidth * index, index })}
            renderItem={({ item }) => (
              <ScrollView
                style={{ width: pageWidth }}
                contentContainerStyle={styles.slide}
                showsVerticalScrollIndicator={false}
              >
                <FadeUp style={styles.center}>
                  <LinearGradient
                    colors={item.stage}
                    start={{ x: 0.2, y: 0 }}
                    end={{ x: 0.8, y: 1 }}
                    style={[styles.stage, { width: stageSize, height: stageSize, borderRadius: stageSize / 2 }]}
                  >
                    <Lotl emotion={item.emotion} size={stageSize < 200 ? "md" : "lg"} />
                  </LinearGradient>
                </FadeUp>
                <FadeUp index={1} style={styles.center}>
                  <View style={styles.iconBadge}>
                    <Ionicons name={item.icon} size={24} color={palette.roseDeep} />
                  </View>
                  <Eyebrow>{item.eyebrow}</Eyebrow>
                  <Text style={[type.h1, styles.text]}>{item.title}</Text>
                  <Text style={[type.body, styles.text]}>{item.body}</Text>
                </FadeUp>
              </ScrollView>
            )}
          />
        </View>
        <View style={styles.bottom}>
          <View style={styles.dots} accessibilityLabel={`Page ${page + 1} of ${SLIDES.length}`}>
            {SLIDES.map((s, i) => (
              <Dot key={s.eyebrow} active={i === page} />
            ))}
          </View>
          <Button title={last ? "Let's start" : "Next"} onPress={next} />
        </View>
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, overflow: "hidden" },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  stage: { alignItems: "center", justifyContent: "center" },
  slide: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 28, paddingVertical: 12, gap: 18 },
  center: { alignItems: "center", gap: 10 },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: palette.roseSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { textAlign: "center" },
  bottom: { padding: 24, gap: 18, width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center" },
  dots: { flexDirection: "row", justifyContent: "center", gap: 8 },
  dot: { height: 8, borderRadius: 4 },
});
