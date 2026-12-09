import Ionicons from "@expo/vector-icons/Ionicons";
import { Canvas, useThree } from "@react-three/fiber";
import {
  Component,
  forwardRef,
  Suspense,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { PerspectiveCamera } from "three";
import { useReducedMotion } from "react-native-reanimated";

import { colors } from "@/components/ui";
import { useFullScalePage } from "@/hooks/use-full-scale-page";
import { fonts } from "@/theme";

import { cafeLanguage, cafeWords, type WorldObject } from "../cafe-state";
import { CafeScene, type Pick } from "./cafe-scene";
import { DrillSheet, panelStyle, sheetStyle } from "./drill-sheet";
import { DRILLS, NPC_NAMES } from "./drills";
import { createInput, useKeyboardWalk } from "./input";
import { SPAWN, type NpcId, type Point } from "./layout";
import { preloadModels } from "./models";
import { Player } from "./player";
import { TouchControls } from "./touch-controls";

/** Catches a canvas, GL or model-loading failure so the screen can fall back to 2D. */
class SceneBoundary extends Component<{ onError: (error: unknown) => void; children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Props = {
  slug: string;
  partnerTurns: number;
  completed: boolean;
  /** The roleplay conversation, shown in a sheet while talking to the barista. */
  conversation: ReactNode;
  onError: (error: unknown) => void;
  /** The back button: leave the café (the screen has no header in landscape). */
  onLeave?: () => void;
};

/** Touch screens have no hover: tapped things flash and nearby ones pulse instead. */
const TOUCH = Platform.OS !== "web";

/**
 * Keeps about a 90° view across, whatever the screen's shape: a wide landscape phone needs a
 * smaller vertical angle, a tall portrait window a bigger one (clamped so it never fish-eyes).
 */
function FieldOfView() {
  const { camera, size } = useThree();
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const vertical = (2 * Math.atan(Math.tan(Math.PI / 4) / aspect) * 180) / Math.PI;
    const cam = camera as PerspectiveCamera;
    cam.fov = Math.max(50, Math.min(80, vertical));
    cam.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}

type TipHandle = { move: (point: { x: number; y: number } | null) => void };

/** The little label that follows the mouse over something clickable (web). */
const HoverTip = forwardRef<TipHandle, { text: string | null }>(function HoverTip({ text }, ref) {
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  useImperativeHandle(ref, () => ({ move: setPoint }), []);
  if (!text || !point) return null;
  return (
    <View style={[styles.tip, { left: point.x + 16, top: point.y + 12 }]} pointerEvents="none" testID="cafe-hover-tip">
      <Ionicons name="sparkles" size={13} color={colors.primary} />
      <Text style={styles.tipText}>{text}</Text>
    </View>
  );
});

const HELP =
  Platform.OS === "web"
    ? "WASD or arrows to walk · drag to look · click things to see the word · walk up to people to talk"
    : "Left stick to walk · drag to look · tap things to see the word · walk up to people to talk";

/**
 * The café roleplay as a first-person 3D café (FR-RP-01): walk around, tap objects for their
 * word in the learner's language, talk to the barista to play the ordering roleplay, and to
 * the customers and Lotl for short speaking drills.
 */
export function CafeWorld({ slug, partnerTurns, completed, conversation, onError, onLeave }: Props) {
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
  const words = cafeWords(slug);
  const language = cafeLanguage(slug);

  input.paused = talking !== null;
  useKeyboardWalk(input, talking === null);
  useFullScalePage(); // web: no laptop 90 % zoom under the canvas (FR-WORLD, Phase 1.1)

  useEffect(() => {
    preloadModels();
  }, []);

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
        setHelp(false);
        input.flash = { x: (x / width) * 2 - 1, y: -((y / height) * 2 - 1) };
      } else if (hit.npc === near) {
        setTalking(hit.npc);
      } else {
        setNotice(`Walk closer to talk to ${NPC_NAMES[hit.npc]}.`);
      }
    },
    [words, near, input],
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
          <Player input={input} staticView={reduceMotion} position={player} onNearNpc={setNear} />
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
          style={styles.back}
          onPress={onLeave}
          accessibilityRole="button"
          accessibilityLabel="Leave the café"
          hitSlop={8}
          testID="cafe-back"
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      ) : null}

      {talking === null ? (
        <View style={[styles.top, onLeave && styles.topBesideBack]} pointerEvents="box-none">
          {word ? (
            <Pressable
              style={styles.word}
              onPress={() => setWord(null)}
              accessibilityRole="button"
              accessibilityLabel={`${word.expression}, ${word.meaning}. Tap to close.`}
              accessibilityLiveRegion="polite"
              testID="cafe-word"
            >
              <Text style={styles.expression}>{word.expression}</Text>
              {word.reading && word.reading !== word.expression ? (
                <Text style={styles.reading}>{word.reading}</Text>
              ) : null}
              <Text style={styles.meaning}>{word.meaning}</Text>
            </Pressable>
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
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" hitSlop={12}>
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.flex}>{conversation}</View>
        </View>
      ) : talking ? (
        <DrillSheet
          npc={talking}
          drill={DRILLS[language][talking]}
          language={language}
          onClose={close}
          landscape={landscape}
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
  topBesideBack: { left: 64, right: 64 },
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
  tip: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  tipText: { fontSize: 12, fontFamily: fonts.bold, color: colors.text },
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
  word: {
    minWidth: 170,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: "center",
  },
  expression: { fontSize: 32, fontFamily: fonts.black, color: colors.text },
  reading: { fontSize: 15, color: colors.text },
  meaning: { fontSize: 14, color: colors.muted },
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
  sheetTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
});
