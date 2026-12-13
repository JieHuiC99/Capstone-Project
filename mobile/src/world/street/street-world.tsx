import Ionicons from "@expo/vector-icons/Ionicons";
import { Canvas } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { colors } from "@/components/ui";
import { useFullScalePage } from "@/hooks/use-full-scale-page";
import { fonts } from "@/theme";

import type { CafeLanguage, WorldObject } from "../cafe-state";
import { DrillSheet } from "../cafe/drill-sheet";
import { QuestCard } from "../quest-card";
import { STREET_QUESTS, useQuests } from "../quests";
import { createInput, useKeyboardWalk } from "../cafe/input";
import type { Point } from "../cafe/layout";
import { preloadModels } from "../cafe/models";
import { Player } from "../cafe/player";
import { TouchControls } from "../cafe/touch-controls";
import { readingToggle } from "@/lib/subtitles";
import { useProfile } from "@/providers/profile-provider";

import { useWorldMusic } from "../cafe/music";
import { HOTBAR, ITEM_ROWS, itemWords, slotForKey, stepSlot } from "./items";
import { HeldItem, REAL_SHADOWS } from "./life";
import { FieldOfView, HoverTip, SceneBoundary, WordCard, type TipHandle } from "../hud";
import { STREET_DRILLS, STREET_NAMES } from "./drills";
import { SPAWN, STREET_AREA, type StreetNpcId, type StreetSpot } from "./layout";
import { StreetScene, type StreetPick } from "./street-scene";
import { streetWords } from "./words";

type Props = {
  language: CafeLanguage;
  onError: (error: unknown) => void;
  /** Walk in through the café door: the screen starts the café roleplay. */
  onEnterCafe: () => void;
  /** The café is being opened: the door is busy and the street fades out. */
  entering?: boolean;
  /** A problem opening the café, shown on the street. */
  enterError?: string | null;
  onLeave?: () => void;
  /** False while the café is open on top: the street stops drawing frames but keeps its place. */
  active?: boolean;
};

/** Touch screens have no hover: tapped things flash and nearby ones pulse instead. */
const TOUCH = Platform.OS !== "web";
/** No 1–6 key labels on the hotbar where there is no keyboard. */
const TOUCH_HINTS = TOUCH || !REAL_SHADOWS;

const HELP =
  Platform.OS === "web"
    ? "WASD or arrows to walk · drag to look · click a sign to read it · 1–6 to hold things"
    : "Left stick to walk · drag to look · tap a sign to read it · tap the bar to hold things";

const isPerson = (spot: StreetSpot | null): spot is StreetNpcId => spot !== null && spot !== "cafe-door";

/**
 * Lotl Street (FR-WORLD-01..05): a first-person shopping street in the learner's course
 * language. Signs and things teach their word and can be saved as cards; the people on the
 * street run short speaking drills (asking the way, buying fruit); the café door leads into
 * the 3D café roleplay.
 */
export function StreetWorld({
  language,
  onError,
  onEnterCafe,
  entering = false,
  enterError = null,
  onLeave,
  active = true,
}: Props) {
  const dims = useWindowDimensions();
  const landscape = dims.width > dims.height;
  const tip = useRef<TipHandle>(null);
  const [hovered, setHovered] = useState<StreetPick | null>(null);
  const reduceMotion = Boolean(useReducedMotion());
  const input = useRef(createInput()).current;
  const player = useRef<Point>({ x: SPAWN.x, z: SPAWN.z });
  const pickRef = useRef<((nx: number, ny: number) => StreetPick | null) | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [near, setNear] = useState<StreetSpot | null>(null);
  const [talking, setTalking] = useState<StreetNpcId | null>(null);
  const [word, setWord] = useState<WorldObject | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [help, setHelp] = useState(true);
  const words = streetWords(language);
  const music = useWorldMusic("street", active);
  const { profile, update } = useProfile();
  const reading = profile && profile.target_language === language ? readingToggle(profile) : null;
  const items = itemWords(language);
  const quests = useQuests(STREET_QUESTS);
  const { mark } = quests;
  const [slot, setSlot] = useState<number | null>(null);
  const held = slot === null ? null : HOTBAR[slot];

  /** Holding an item shows its word; choosing it again puts it away. */
  const choose = useCallback(
    (next: number | null) => {
      setSlot((current) => {
        const value = next === current ? null : next;
        setWord(value === null ? null : items[HOTBAR[value]]);
        return value;
      });
      setHelp(false);
    },
    [items],
  );

  // Laptop: keys 1–6 and the mouse wheel pick an item, as in a game's hotbar.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !active) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const n = slotForKey(e.code);
      if (n !== null) choose(n);
    };
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.deltaY || performance.now() - last < 120) return;
      last = performance.now();
      setSlot((current) => {
        const value = stepSlot(current, e.deltaY > 0 ? 1 : -1);
        setWord(items[HOTBAR[value]]);
        return value;
      });
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
    };
  }, [active, choose, items]);

  input.paused = talking !== null || entering;
  useKeyboardWalk(input, active && talking === null && !entering);
  useFullScalePage(); // web: no laptop 90 % zoom under the canvas

  useEffect(() => {
    preloadModels();
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setHelp(false), 9000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (enterError) setNotice(enterError);
  }, [enterError]);

  const onFirstFrame = useCallback(() => setLoaded(true), []);

  const enter = useCallback(() => {
    if (entering) return;
    mark("cafe");
    onEnterCafe();
  }, [entering, onEnterCafe, mark]);
  useEffect(() => {
    if (slot !== null) mark("item", String(slot));
  }, [slot, mark]);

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
      } else if ("door" in hit) {
        if (near === "cafe-door") enter();
        else setNotice("Walk up to the café door to go in.");
      } else if (hit.npc === near) {
        setTalking(hit.npc);
      } else {
        setNotice(`Walk closer to talk to ${STREET_NAMES[hit.npc]}.`);
      }
    },
    [words, near, input, enter, mark],
  );

  const onPointer = useCallback((point: { x: number; y: number } | null) => tip.current?.move(point), []);
  const tipText = !hovered
    ? null
    : "word" in hovered
      ? "Click to read the sign"
      : "door" in hovered
        ? near === "cafe-door"
          ? "Click to go into the café"
          : "Walk up to the door to go in"
        : hovered.npc === near
          ? `Click to talk to ${STREET_NAMES[hovered.npc]}`
          : `Walk closer to talk to ${STREET_NAMES[hovered.npc]}`;
  const clickable = hovered && ("word" in hovered || ("door" in hovered ? near === "cafe-door" : hovered.npc === near));
  const free = talking === null && !entering;

  return (
    <View style={styles.root} testID="street-world">
      <SceneBoundary onError={onError}>
        <Canvas
          style={styles.canvas}
          frameloop={active ? "always" : "never"}
          gl={{ antialias: Platform.OS === "web" }}
          dpr={[1, 1.5]}
          camera={{ fov: 70, near: 0.05, far: 70 }}
          shadows={REAL_SHADOWS}
        >
          <HeldItem item={free && loaded ? held : null} />
          <FieldOfView />
          <Player<StreetSpot> input={input} staticView={reduceMotion} position={player} onNearNpc={setNear} area={STREET_AREA} />
          <Suspense fallback={null}>
            <StreetScene
              input={input}
              touch={TOUCH}
              onHover={setHovered}
              staticScene={reduceMotion}
              player={player}
              pickRef={pickRef}
              onFirstFrame={onFirstFrame}
              words={words}
              language={language}
            />
          </Suspense>
        </Canvas>
      </SceneBoundary>

      {free ? (
        <TouchControls input={input} onTap={onTap} onPointer={onPointer} cursor={clickable ? "pointer" : "grab"} />
      ) : null}
      {free ? <HoverTip ref={tip} text={tipText} testID="street-hover-tip" /> : null}

      {!loaded || entering ? (
        <View style={styles.loading} pointerEvents="none" testID={entering ? "street-entering" : undefined}>
          <Text style={styles.loadingText}>{entering ? "Opening the café…" : "Walking to Lotl Street…"}</Text>
        </View>
      ) : null}

      {free && onLeave ? (
        <Pressable
          style={[styles.back, styles.exit]}
          onPress={onLeave}
          accessibilityRole="button"
          accessibilityLabel="Leave the street"
          hitSlop={8}
          testID="street-back"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
          <Text style={styles.exitText}>Exit</Text>
        </Pressable>
      ) : null}

      {free && loaded ? <QuestCard items={quests.items} testID="street-quests" /> : null}

      {free ? (
        <View style={[styles.top, onLeave && styles.topBesideBack]} pointerEvents="box-none">
          {word ? (
            <WordCard key={word.id} word={word} onClose={() => setWord(null)} testID="street-word" />
          ) : notice ? (
            <Text style={styles.chip} accessibilityLiveRegion="polite">
              {notice}
            </Text>
          ) : help && loaded ? (
            <Text style={styles.chip}>{HELP}</Text>
          ) : null}
        </View>
      ) : null}

      {free && loaded && music.available ? (
        <Pressable
          style={styles.music}
          onPress={music.toggle}
          accessibilityRole="switch"
          accessibilityState={{ checked: !music.muted }}
          accessibilityLabel="Street music"
          hitSlop={8}
        >
          <Ionicons name={music.muted ? "volume-mute" : "musical-notes"} size={20} color={colors.text} />
        </Pressable>
      ) : null}

      {free && loaded ? (
        <View style={styles.hotbarRow} pointerEvents="box-none">
        <View style={styles.hotbar} accessibilityRole="tablist" accessibilityLabel="Things you can hold" testID="street-hotbar">
          {HOTBAR.map((key, i) => (
            <Pressable
              key={key}
              onPress={() => choose(i)}
              accessibilityRole="tab"
              accessibilityState={{ selected: slot === i }}
              accessibilityLabel={`${i + 1}: ${items[key].expression}, ${items[key].meaning}`}
              style={[styles.slot, slot === i && styles.slotOn]}
              testID={`hotbar-${key}`}
            >
              <Ionicons name={ITEM_ROWS[key].icon as never} size={20} color={slot === i ? "#FFFFFF" : colors.text} />
              {TOUCH_HINTS ? null : <Text style={[styles.slotKey, slot === i && styles.slotKeyOn]}>{i + 1}</Text>}
            </Pressable>
          ))}
        </View>
        </View>
      ) : null}

      {free && near === "cafe-door" ? (
        <Pressable
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.85 }]}
          onPress={enter}
          accessibilityRole="button"
          testID="street-enter-cafe"
        >
          <Ionicons name="cafe" size={18} color="#FFFFFF" />
          <Text style={styles.actionText}>Go into Lotl&apos;s café</Text>
        </Pressable>
      ) : free && isPerson(near) ? (
        <Pressable
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.85 }]}
          onPress={() => setTalking(near)}
          accessibilityRole="button"
          testID="street-talk"
        >
          <Ionicons name="chatbubble-ellipses" size={18} color="#FFFFFF" />
          <Text style={styles.actionText}>Talk to {STREET_NAMES[near]}</Text>
        </Pressable>
      ) : null}

      {talking ? (
        <DrillSheet
          name={STREET_NAMES[talking]}
          drill={STREET_DRILLS[language][talking]}
          language={language}
          onClose={() => setTalking(null)}
          onPass={() => mark("drill", talking)}
          landscape={landscape}
          reading={reading}
          onReading={(on) => reading && void update(reading.changes(on)).catch(() => undefined)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#CDE8F5" },
  canvas: { flex: 1 },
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
  topBesideBack: { left: 108, right: 64 },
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
  music: { position: "absolute", top: 12, right: 12, width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.88)" },
  exit: { width: "auto", minWidth: 42, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 10, paddingRight: 18 },
  exitText: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
  hotbarRow: { position: "absolute", left: 0, right: 0, bottom: 12, alignItems: "center" },
  hotbar: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 12,
    backgroundColor: "rgba(40,30,30,0.35)",
  },
  slot: {
    width: 42,
    height: 42,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.85)",
    borderWidth: 2,
    borderColor: "transparent",
  },
  slotOn: { backgroundColor: colors.primary, borderColor: "#FFFFFF" },
  slotKey: { position: "absolute", top: 1, left: 4, fontSize: 9, fontFamily: fonts.bold, color: colors.text },
  slotKeyOn: { color: "#FFFFFF" },
  action: {
    position: "absolute",
    right: 20,
    bottom: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  actionText: { color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 16 },
});
