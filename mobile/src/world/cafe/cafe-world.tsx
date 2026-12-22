import Ionicons from "@expo/vector-icons/Ionicons";
import { Canvas } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { Chip, colors } from "@/components/ui";
import { useFullScalePage } from "@/hooks/use-full-scale-page";
import { canSpeak, useFeatures } from "@/lib/features";
import { speakLearning } from "@/lib/speech";
import { fonts } from "@/theme";

import { cafeLanguage, cafeWords, type WorldObject } from "../cafe-state";
import { FieldOfView, HoverTip, SceneBoundary, WordCard, type TipHandle } from "../hud";
import { CafeScene, type Pick } from "./cafe-scene";
import { QuestCard } from "../quest-card";
import { CAFE_QUESTS, useQuests } from "../quests";
import { DrillSheet, panelStyle, sheetStyle } from "./drill-sheet";
import { DRILLS, NPC_NAMES } from "./drills";
import { createInput, useKeyboardWalk } from "./input";
import { SPAWN, type NpcId, type Point } from "./layout";
import { preloadModels } from "./models";
import { Player } from "./player";
import { TouchControls } from "./touch-controls";
import { useCafeMusic } from "./music";

type Props = {
  slug: string;
  partnerTurns: number;
  completed: boolean;
  /** The roleplay conversation, shown in a sheet while talking to the barista. */
  conversation: ReactNode;
  /** The barista's latest line: she says it aloud when the learner walks up to talk. */
  baristaLine?: string;
  onError: (error: unknown) => void;
  /** The back button: leave the café (the screen has no header in landscape). */
  onLeave?: () => void;
  /** The course's reading switch (romaji / romaja / pinyin), for the barista and the customers. */
  reading?: { label: string; on: boolean } | null;
  onReading?: (on: boolean) => void;
  /** Whether the meaning is shown under the barista's lines, and its switch. */
  translation?: boolean;
  onTranslation?: (on: boolean) => void;
};

/** Touch screens have no hover: tapped things flash and nearby ones pulse instead. */
const TOUCH = Platform.OS !== "web";

const HELP =
  Platform.OS === "web"
    ? "WASD or arrows to walk · drag to look · click things to see the word · walk up to people to talk"
    : "Left stick to walk · drag to look · tap things to see the word · walk up to people to talk";

/**
 * The café roleplay as a first-person 3D café (FR-RP-01): walk around, tap objects for their
 * word in the learner's language, talk to the barista to play the ordering roleplay, and to
 * the customers and Lotl for short speaking drills.
 */
export function CafeWorld({
  slug,
  partnerTurns,
  completed,
  conversation,
  baristaLine,
  onError,
  onLeave,
  reading = null,
  onReading,
  translation = true,
  onTranslation,
}: Props) {
  const music = useCafeMusic();
  const dims = useWindowDimensions();
  const landscape = dims.width > dims.height;
  const tip = useRef<TipHandle>(null);
  const [hovered, setHovered] = useState<Pick>(null);
  const reduceMotion = Boolean(useReducedMotion());
  const input = useRef(createInput()).current;
  const player = useRef<Point>({ x: SPAWN.x, z: SPAWN.z });
  const pickRef = useRef<((nx: number, ny: number) => Pick) | null>(null);
  const mountedAt = useRef(performance.now());
  const [loaded, setLoaded] = useState(false);
  const [near, setNear] = useState<NpcId | null>(null);
  const [talking, setTalking] = useState<NpcId | null>(null);
  const [word, setWord] = useState<WorldObject | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [help, setHelp] = useState(true);
  const quests = useQuests(CAFE_QUESTS);
  const { mark } = quests;
  const words = cafeWords(slug);
  const language = cafeLanguage(slug);
  const features = useFeatures();
  const typedOnly = features.loaded && !canSpeak(features, language); // no microphone on this server

  input.paused = talking !== null;
  useKeyboardWalk(input, talking === null);
  useFullScalePage(); // web: no laptop 90 % zoom under the canvas (FR-WORLD, Phase 1.1)

  useEffect(() => {
    preloadModels();
  }, []);

  // The barista speaks first: opening her sheet says her latest line aloud, once per visit.
  const line = useRef(baristaLine);
  line.current = baristaLine;
  useEffect(() => {
    if (talking === "barista" && line.current) void speakLearning(line.current);
  }, [talking]);

  useEffect(() => {
    if (talking === "barista") mark("barista");
  }, [talking, mark]);
  useEffect(() => {
    if (completed) mark("order");
  }, [completed, mark]);

  // The help line and notices fade out on their own.
  useEffect(() => {
    const timer = setTimeout(() => setHelp(false), 9000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const onFirstFrame = useCallback(() => {
    setLoaded(true);
    if (__DEV__) console.log(`[cafe] first frame after ${Math.round(performance.now() - mountedAt.current)} ms`);
  }, []);

  const onTap = useCallback(
    (x: number, y: number, width: number, height: number) => {
      const hit = pickRef.current?.((x / width) * 2 - 1, -((y / height) * 2 - 1)) ?? null;
      if (!hit) {
        setWord(null);
        return;
      }
      if ("word" in hit) {
        setWord(words[hit.word]);
        mark("words", String(hit.word));
        setHelp(false);
        input.flash = { x: (x / width) * 2 - 1, y: -((y / height) * 2 - 1) };
      } else if (hit.npc === near) {
        setTalking(hit.npc);
      } else {
        setNotice(`Walk closer to talk to ${NPC_NAMES[hit.npc]}.`);
      }
    },
    [words, near, input, mark],
  );

  const close = () => setTalking(null);
  const onPointer = useCallback((point: { x: number; y: number } | null) => tip.current?.move(point), []);
  const tipText = !hovered
    ? null
    : "word" in hovered
      ? "Click to see the word"
      : hovered.npc === near
        ? `Click to talk to ${NPC_NAMES[hovered.npc]}`
        : `Walk closer to talk to ${NPC_NAMES[hovered.npc]}`;

  return (
    <View style={styles.root} testID="cafe-world">
      <SceneBoundary onError={onError}>
        <Canvas
          style={styles.canvas}
          gl={{ antialias: Platform.OS === "web" }}
          dpr={[1, 1.5]}
          camera={{ fov: 70, near: 0.05, far: 40 }}
        >
          <FieldOfView />
          <Player<NpcId> input={input} staticView={reduceMotion} position={player} onNearNpc={setNear} />
          <Suspense fallback={null}>
            <CafeScene
              input={input}
              touch={TOUCH}
              onHover={setHovered}
              partnerTurns={partnerTurns}
              completed={completed}
              staticScene={reduceMotion}
              player={player}
              pickRef={pickRef}
              onFirstFrame={onFirstFrame}
            />
          </Suspense>
        </Canvas>
      </SceneBoundary>

      {talking === null ? (
        <TouchControls
          input={input}
          onTap={onTap}
          onPointer={onPointer}
          cursor={hovered && ("word" in hovered || hovered.npc === near) ? "pointer" : "grab"}
        />
      ) : null}
      {talking === null ? <HoverTip ref={tip} text={tipText} /> : null}

      {!loaded ? (
        <View style={styles.loading} pointerEvents="none">
          <Text style={styles.loadingText}>Opening the café…</Text>
        </View>
      ) : null}

      {talking === null && onLeave ? (
        <Pressable
          style={({ pressed }) => [styles.leave, pressed && { opacity: 0.85 }]}
          onPress={onLeave}
          accessibilityRole="button"
          hitSlop={8}
          testID="cafe-back"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
          <Text style={styles.leaveText}>Back to the street</Text>
        </Pressable>
      ) : null}

      {talking === null && loaded ? <QuestCard items={quests.items} testID="cafe-quests" /> : null}

      {music.available ? (
        <Pressable
          style={styles.music}
          onPress={music.toggle}
          accessibilityRole="switch"
          accessibilityState={{ checked: !music.muted }}
          accessibilityLabel="Café music"
          hitSlop={8}
        >
          <Ionicons name={music.muted ? "volume-mute" : "musical-notes"} size={20} color={colors.text} />
        </Pressable>
      ) : null}

      {talking === null ? (
        <View style={[styles.top, onLeave && styles.topBesideBack]} pointerEvents="box-none">
          {word ? (
            <WordCard key={word.id} word={word} onClose={() => setWord(null)} testID="cafe-word" />
          ) : help && loaded ? (
            <Text style={styles.chip}>{HELP}</Text>
          ) : notice ? (
            <Text style={styles.chip}>{notice}</Text>
          ) : completed ? (
            <Text style={styles.chip}>Order complete! Your coffee is on the counter.</Text>
          ) : null}
        </View>
      ) : null}

      {talking === null && near ? (
        <Pressable
          style={({ pressed }) => [styles.talk, pressed && { opacity: 0.85 }]}
          onPress={() => setTalking(near)}
          accessibilityRole="button"
          testID="cafe-talk"
        >
          <Ionicons name="chatbubble-ellipses" size={18} color="#FFFFFF" />
          <Text style={styles.talkText}>Talk to {NPC_NAMES[near]}</Text>
        </Pressable>
      ) : null}

      {talking === "barista" ? (
        <View style={landscape ? panelStyle : [sheetStyle, styles.conversation]} testID="barista-sheet">
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>Ordering at the counter</Text>
            <View style={styles.sheetActions}>
              {onLeave ? (
                <Pressable onPress={onLeave} accessibilityRole="button" hitSlop={8} testID="barista-leave">
                  <Text style={styles.sheetLeave}>Back to the street</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" hitSlop={12}>
                <Ionicons name="close" size={24} color={colors.text} />
              </Pressable>
            </View>
          </View>
          <View style={styles.switches}>
            <Chip
              label="Translation"
              icon={translation ? "eye" : "eye-off"}
              selected={translation}
              onPress={() => onTranslation?.(!translation)}
            />
            {reading ? (
              <Chip
                label={reading.label}
                icon="text"
                tone="turquoise"
                selected={reading.on}
                onPress={() => onReading?.(!reading.on)}
              />
            ) : null}
          </View>
          {typedOnly ? (
            <Text style={styles.typedOnly} testID="barista-typed-only">
              Speaking isn&apos;t available right now, so type your reply.
            </Text>
          ) : null}
          <View style={styles.flex}>{conversation}</View>
        </View>
      ) : talking ? (
        <DrillSheet
          name={NPC_NAMES[talking]}
          drill={DRILLS[language][talking]}
          language={language}
          onClose={close}
          onPass={() => mark("drill", talking)}
          landscape={landscape}
          reading={reading}
          onReading={onReading}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#CDE8F5" },
  canvas: { flex: 1 },
  flex: { flex: 1 },
  loading: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#CDE8F5",
  },
  loadingText: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  top: { position: "absolute", top: 12, left: 12, right: 12, alignItems: "center" },
  topBesideBack: { left: 200, right: 64 },
  music: { position: "absolute", top: 12, right: 12, width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.88)" },
  back: {
    position: "absolute",
    top: 12,
    left: 12,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.88)",
  },
  leave: {
    position: "absolute",
    top: 12,
    left: 12,
    height: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 10,
    paddingRight: 16,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.92)",
  },
  leaveText: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
  chip: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: colors.text,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    overflow: "hidden",
    textAlign: "center",
  },
  talk: {
    position: "absolute",
    right: 20,
    bottom: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  talkText: { color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 16 },
  conversation: { height: "80%", maxHeight: "80%" },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 4,
  },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text, flexShrink: 1 },
  typedOnly: { fontFamily: fonts.medium, fontSize: 13, color: colors.muted, paddingHorizontal: 16, paddingBottom: 6 },
  switches: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingBottom: 6 },
  sheetActions: { flexDirection: "row", alignItems: "center", gap: 14 },
  sheetLeave: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
});
