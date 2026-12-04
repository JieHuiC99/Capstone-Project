import type { CafeLanguage } from "../cafe-state";
import type { NpcId } from "./layout";

/**
 * Short speaking drills for the café's customers and Lotl (the barista runs the real roleplay).
 * Each NPC says a line, then asks the learner to say one set phrase. In every language the
 * phrase is one of that language's seeded practice sentences, so the server can score a
 * recording of it (FR-VOICE-03); a server without speech input checks a typed answer instead.
 */

export type DrillNpc = Exclude<NpcId, "barista">;

export type Drill = {
  line: string; // what the NPC says
  lineMeaning: string;
  target: string; // what the learner should say
  meaning: string;
};

export const NPC_NAMES: Record<NpcId, string> = {
  barista: "the barista",
  yuki: "Yuki",
  ken: "Ken",
  lotl: "Lotl",
};

export const DRILLS: Record<CafeLanguage, Record<DrillNpc, Drill>> = {
  ja: {
    yuki: {
      line: "こんにちは！ゆきです。ここは初めてですか？",
      lineMeaning: "Hi! I'm Yuki. Is this your first time here?",
      target: "はじめまして、よろしくお願いします。",
      meaning: "Nice to meet you.",
    },
    ken: {
      line: "このカフェのコーヒーはおいしいですよ。あ、駅の近くのパン屋も…",
      lineMeaning: "The coffee here is good. Oh, and the bakery near the station… (too fast!)",
      target: "すみません、もう一度お願いします。",
      meaning: "Sorry, once more please.",
    },
    lotl: {
      line: "のどがかわいたね！きみは？",
      lineMeaning: "I'm thirsty! How about you?",
      target: "水を飲みたいです。",
      meaning: "I want to drink water.",
    },
  },
  zh: {
    yuki: {
      line: "你好！我叫小雪。我们是第一次见面吧？",
      lineMeaning: "Hi! I'm Xiaoxue. This is the first time we've met, right?",
      target: "我很高兴认识你。",
      meaning: "I am happy to meet you.",
    },
    ken: {
      line: "这家店的咖啡很好喝！你想喝什么？",
      lineMeaning: "The coffee here is really good! What would you like to drink?",
      target: "我想喝一杯咖啡。",
      meaning: "I would like a cup of coffee.",
    },
    lotl: {
      line: "我忘了戴手表……你可以帮我问问时间吗？",
      lineMeaning: "I forgot my watch… can you ask what time it is for me?",
      target: "现在几点？",
      meaning: "What time is it now?",
    },
  },
  ko: {
    yuki: {
      line: "안녕하세요! 저는 유키예요. 어느 나라 사람이에요?",
      lineMeaning: "Hi! I'm Yuki. Which country are you from?",
      target: "저는 말레이시아 사람이에요.",
      meaning: "I am Malaysian.",
    },
    ken: {
      line: "저는 아침마다 여기서 커피를 마셔요. 당신은요?",
      lineMeaning: "I drink coffee here every morning. How about you?",
      target: "커피를 마셔요.",
      meaning: "I drink coffee.",
    },
    lotl: {
      line: "목말라요! 물 좀 부탁해 볼래요?",
      lineMeaning: "I'm thirsty! Could you ask for some water?",
      target: "물을 주세요.",
      meaning: "Please give me water.",
    },
  },
  en: {
    yuki: {
      line: "Hi! I'm Yuki. Are you a student here?",
      lineMeaning: "Hai! Saya Yuki. Awak pelajar di sini?",
      target: "I am a student.",
      meaning: "Saya seorang pelajar.",
    },
    ken: {
      line: "The coffee here is great, and the bakery next to the station is also really, really…",
      lineMeaning: "Kopi di sini sedap, dan kedai roti sebelah stesen juga sangat… (terlalu laju!)",
      target: "Sorry, I don't understand.",
      meaning: "Maaf, saya tidak faham.",
    },
    lotl: {
      line: "I'm so thirsty! Can you ask for some water?",
      lineMeaning: "Saya sangat dahaga! Boleh awak minta air?",
      target: "Can I have some water, please?",
      meaning: "Boleh saya minta air?",
    },
  },
};

/** Ignores punctuation, spacing and case, so "水を飲みたいです" matches "水を飲みたいです。". */
export function normalisePhrase(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\s\p{P}\p{S}]/gu, "");
}

export function phraseMatches(answer: string, target: string): boolean {
  const a = normalisePhrase(answer);
  return a.length > 0 && a === normalisePhrase(target);
}
