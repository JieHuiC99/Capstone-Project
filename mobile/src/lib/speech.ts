import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Speech from "expo-speech";
import { Platform } from "react-native";

/**
 * Spoken text using the phone's own text-to-speech (FR-VOICE-02, ADR-006, ADR-011).
 * Runs entirely on the device: no server, no download, works in Expo Go.
 *
 * Phone test 11 Nov: asking only for a language let Android fall back to its default
 * English voice. A voice for the exact language is now chosen explicitly, and if the
 * phone has none, nothing is spoken (never another language).
 */
const RATE_KEY = "speech.rate.v1";
export const SPEECH_RATES = [
  { value: 0.7, label: "Slow" },
  { value: 0.9, label: "Normal" },
  { value: 1.1, label: "Fast" },
] as const;
const DEFAULT_RATE = 0.9;

/** Phone voice locale for each language the app teaches. */
export const LOCALES: Record<string, string> = { ja: "ja-JP", ko: "ko-KR", zh: "zh-CN", en: "en-US" };
export const LANGUAGE_NAMES: Record<string, string> = {
  ja: "Japanese",
  ko: "Korean",
  zh: "Chinese",
  en: "English",
};

let cachedRate: number | null = null;
let learningLanguage = "ja";

/** Set by the profile provider: the language the learner is studying now. */
export function setLearningLanguage(code: string) {
  learningLanguage = LOCALES[code] ? code : "ja";
}
export const currentLearningLanguage = () => learningLanguage;

export async function speechRate(): Promise<number> {
  if (cachedRate !== null) return cachedRate;
  try {
    const stored = await AsyncStorage.getItem(RATE_KEY);
    cachedRate = stored ? Number(stored) : DEFAULT_RATE;
  } catch {
    cachedRate = DEFAULT_RATE;
  }
  return cachedRate;
}

export async function setSpeechRate(rate: number) {
  cachedRate = rate;
  await AsyncStorage.setItem(RATE_KEY, String(rate)).catch(() => undefined);
}

type VoiceLike = { identifier: string; language: string; quality?: string; name?: string };

const languagePart = (tag: string) => tag.toLowerCase().replace("_", "-").split("-")[0];
const isNetwork = (v: VoiceLike) => /network/i.test(v.identifier) || /network/i.test(v.name ?? "");

/**
 * The best voice for a locale: same language, then same region (zh-CN not zh-TW), on-device
 * before network voices, then Enhanced quality. Null when none is installed.
 */
export function chooseVoice(voices: VoiceLike[], locale: string): VoiceLike | null {
  const lang = languagePart(locale);
  const region = locale.toLowerCase().replace("_", "-").split("-")[1];
  const matching = voices.filter((v) => languagePart(v.language) === lang);
  if (!matching.length) return null;
  // 13 Dec: the browser's natural voices first (Edge "… Online (Natural)", then Chrome's Google
  // voices), as they sound far friendlier than the installed ones; Android's network voices last.
  const score = (v: VoiceLike) =>
    (/natural/i.test(v.name ?? "") ? 16 : 0) +
    (/^google/i.test(v.name ?? "") ? 8 : 0) +
    (region && v.language.toLowerCase().replace("_", "-").endsWith(region) ? 4 : 0) +
    (isNetwork(v) ? 0 : 2) +
    (v.quality === "Enhanced" ? 1 : 0);
  return [...matching].sort((a, b) => score(b) - score(a))[0];
}

export const chooseJapaneseVoice = (voices: VoiceLike[]) => chooseVoice(voices, "ja-JP");

export type VoiceStatus = "ok" | "missing" | "unknown";

const voiceCache = new Map<string, Promise<{ status: VoiceStatus; identifier?: string }>>();

/**
 * How long to wait for the voice list. In a browser expo-speech waits for `voiceschanged`, which
 * may never fire (or fire for another caller only), so an unbounded wait made Listen silent for
 * the rest of the session (user test, 5 Dec).
 */
export const VOICE_LOOKUP_MS = 1500;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | "timeout"> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve("timeout"), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Looks the voice up once per locale per app run (the list can be empty until the engine starts). */
function voiceFor(locale: string) {
  let pending = voiceCache.get(locale);
  if (!pending) {
    pending = withTimeout(Speech.getAvailableVoicesAsync(), VOICE_LOOKUP_MS)
      .then((voices) => {
        if (voices === "timeout" || !voices.length) {
          voiceCache.delete(locale); // engine not ready yet: ask again next time
          return { status: "unknown" as const };
        }
        const voice = chooseVoice(voices, locale);
        return voice ? { status: "ok" as const, identifier: voice.identifier } : { status: "missing" as const };
      })
      .catch(() => {
        voiceCache.delete(locale);
        return { status: "unknown" as const };
      });
    voiceCache.set(locale, pending);
  }
  return pending;
}

/** Whether the phone can speak a locale (drives the "install a voice" notice). */
export async function voiceStatus(locale: string): Promise<VoiceStatus> {
  return (await voiceFor(locale)).status;
}
export const japaneseVoiceStatus = () => voiceStatus("ja-JP");

/** Forget the cached voices (after the learner installs one and taps "Test voice"). */
export function resetVoiceCache() {
  voiceCache.clear();
}

type MissingListener = (locale: string) => void;
const missingListeners = new Set<MissingListener>();

/** Called whenever something could not be spoken because the device has no voice for it. */
export function onVoiceMissing(listener: MissingListener) {
  missingListeners.add(listener);
  return () => {
    missingListeners.delete(listener);
  };
}

/** A touch brighter than the default voice, so Lotl sounds friendly (13 Dec). */
export const VOICE_PITCH = 1.08;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Speak text in a locale, interrupting anything already speaking. Resolves false (and says
 * nothing) when the device has no voice for that language; listeners from `onVoiceMissing`
 * are told, so the app can say why it is silent instead of doing nothing.
 */
export async function speakIn(locale: string, text: string, onDone?: () => void): Promise<boolean> {
  if (Platform.OS === "web" && typeof window !== "undefined" && "speechSynthesis" in window) {
    return speakInBrowser(locale, text, onDone);
  }
  await Speech.stop();
  // Chrome drops an utterance queued in the same moment as cancel().
  if (Platform.OS === "web") await pause(60);
  const voice = await voiceFor(locale);
  if (voice.status === "missing") {
    missingListeners.forEach((listener) => listener(locale));
    onDone?.();
    return false;
  }
  Speech.speak(text, {
    language: locale,
    ...(voice.identifier ? { voice: voice.identifier } : {}),
    rate: await speechRate(),
    pitch: VOICE_PITCH,
    onDone,
    onStopped: onDone,
    onError: onDone,
  });
  return true;
}

/**
 * Browser path: the Web Speech API directly, with no waiting before `speak` (a voice-list
 * lookup could stall and the tap's sound was lost). Uses the best voice for the locale when the
 * list is ready; otherwise the browser picks one from `lang`.
 */
async function speakInBrowser(locale: string, text: string, onDone?: () => void): Promise<boolean> {
  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  const voice = voices.length
    ? chooseVoice(voices.map((v) => ({ identifier: v.voiceURI, language: v.lang, name: v.name })), locale)
    : null;
  if (voices.length && !voice) {
    missingListeners.forEach((listener) => listener(locale));
    onDone?.();
    return false;
  }
  const match = voice ? voices.find((v) => v.voiceURI === voice.identifier) : undefined;
  const rate = await speechRate();
  const say = (v: SpeechSynthesisVoice | undefined, fallback: boolean) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    if (v) utterance.voice = v;
    utterance.rate = rate;
    utterance.pitch = VOICE_PITCH;
    utterance.onend = () => onDone?.();
    utterance.onerror = (e) => {
      // An online natural voice can fail (offline, blocked): say it again with an installed one.
      const local = voices.find((x) => x.localService && x.lang.toLowerCase().startsWith(locale.slice(0, 2).toLowerCase()));
      if (fallback && local && e.error !== "interrupted" && e.error !== "canceled") say(local, false);
      else onDone?.();
    };
    synth.speak(utterance);
  };
  synth.cancel();
  synth.resume(); // Chrome can stay paused after a cancel
  say(match, !!match && !match.localService);
  return true;
}

/** Kana and kana lessons: always Japanese. */
export const speakJapanese = (text: string, onDone?: () => void) => speakIn("ja-JP", text, onDone);

/** Everything else: the language the learner is studying now. */
export const speakLearning = (text: string, onDone?: () => void) =>
  speakIn(LOCALES[learningLanguage], text, onDone);

export const stopSpeaking = () => Speech.stop();

/** Kept for existing callers: true unless the phone definitely has no Japanese voice. */
export async function hasJapaneseVoice(): Promise<boolean> {
  return (await japaneseVoiceStatus()) !== "missing";
}
