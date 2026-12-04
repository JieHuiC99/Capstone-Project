import { Platform } from "react-native";

import type { Conversation } from "@/lib/chat";

/**
 * What the 3D café needs to know about a roleplay, kept apart from the three.js scene so the
 * roleplay screen and its tests can use it without loading a renderer.
 */

export type WorldObject = { id: string; expression: string; reading: string; meaning: string };

/** Where Lotl stands: greeted at the counter, seated at a table, back at the counter to pay. */
export type CafeSpot = "counter" | "table";

export type CafeProgress = {
  spot: CafeSpot;
  partnerTurns: number; // each new partner reply makes the barista talk
  completed: boolean; // a cup appears and Lotl cheers
};

/** The café scenarios: ja `cafe-order`, zh `zh-cafe-order`, ko `ko-cafe-order`, en `en-cafe-order`. */
export function isCafeScenario(slug: string | null | undefined): boolean {
  return Boolean(slug && /(^|-)cafe-order$/.test(slug));
}

/** FSM states where the learner is at the counter; every other state happens at the table. */
const COUNTER_STATES = new Set(["greet", "pay"]);

export function cafeProgress(conversation: Conversation): CafeProgress {
  const completed = Boolean(conversation.completed_at);
  return {
    spot: completed || !COUNTER_STATES.has(conversation.state) ? "table" : "counter",
    partnerTurns: conversation.transcript.filter((m) => m.role === "assistant").length,
    completed,
  };
}

type CafeWords = Record<"menu" | "cup" | "cake", WorldObject>;

const WORDS: Record<string, CafeWords> = {
  ja: {
    menu: { id: "menu", expression: "メニュー", reading: "メニュー", meaning: "menu" },
    cup: { id: "cup", expression: "コーヒー", reading: "コーヒー", meaning: "coffee" },
    cake: { id: "cake", expression: "ケーキ", reading: "ケーキ", meaning: "cake" },
  },
  zh: {
    menu: { id: "menu", expression: "菜单", reading: "càidān", meaning: "menu" },
    cup: { id: "cup", expression: "咖啡", reading: "kāfēi", meaning: "coffee" },
    cake: { id: "cake", expression: "蛋糕", reading: "dàngāo", meaning: "cake" },
  },
  ko: {
    menu: { id: "menu", expression: "메뉴", reading: "menyu", meaning: "menu" },
    cup: { id: "cup", expression: "커피", reading: "keopi", meaning: "coffee" },
    cake: { id: "cake", expression: "케이크", reading: "keikeu", meaning: "cake" },
  },
  en: {
    menu: { id: "menu", expression: "menu", reading: "", meaning: "menu" },
    cup: { id: "cup", expression: "coffee", reading: "", meaning: "kopi" },
    cake: { id: "cake", expression: "cake", reading: "", meaning: "kek" },
  },
};

/** The tappable objects' words, in the scenario's language (taken from the slug prefix). */
export function cafeWords(slug: string | null | undefined): CafeWords {
  const prefix = slug?.split("-")[0] ?? "";
  return WORDS[prefix] ?? WORDS.ja;
}

/**
 * Whether a WebGL canvas can be created. On web this probes a throwaway canvas; on Android
 * expo-gl has no up-front check, so the scene's error boundary is the fallback there.
 */
export function glAvailable(): boolean {
  if (Platform.OS !== "web") return true;
  try {
    if (typeof document === "undefined") return false;
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}
