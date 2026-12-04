import type { CafeLanguage } from "../cafe-state";
import type { NpcId } from "./layout";

/**
 * Short speaking drills for the café's customers and Lotl (the barista runs the real roleplay).
 * Each NPC says a line, then asks the learner to say one set phrase. For Japanese the phrase is
 * one of the seeded practice sentences, so the server can score a recording of it
 * (FR-VOICE-03); other languages, or a server without speech input, check a typed answer.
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
      line: "你好！我叫小雪。你是第一次来吗？",
      lineMeaning: "Hi! I'm Xiaoxue. Is this your first time here?",
      target: "你好，很高兴认识你。",
      meaning: "Hello, nice to meet you.",
    },
    ken: {
      line: "这家咖啡店的咖啡很好喝。对了，车站旁边的面包店也……",
      lineMeaning: "The coffee here is good. Oh, and the bakery by the station… (too fast!)",
      target: "对不起，请再说一遍。",
      meaning: "Sorry, please say it again.",
    },
    lotl: {
      line: "我好渴啊！你呢？",
      lineMeaning: "I'm so thirsty! And you?",
      target: "我想喝水。",
      meaning: "I want to drink water.",
    },
  },
  ko: {
    yuki: {
      line: "안녕하세요! 저는 유키예요. 여기 처음 오셨어요?",
      lineMeaning: "Hi! I'm Yuki. Is this your first time here?",
      target: "안녕하세요, 만나서 반갑습니다.",
      meaning: "Hello, nice to meet you.",
    },
    ken: {
      line: "이 카페 커피가 정말 맛있어요. 아, 역 앞에 있는 빵집도…",
      lineMeaning: "The coffee here is really good. Oh, and the bakery by the station… (too fast!)",
      target: "죄송하지만 다시 한 번 말해 주세요.",
      meaning: "Sorry, please say it once more.",
    },
    lotl: {
      line: "목말라요! 당신은요?",
      lineMeaning: "I'm thirsty! And you?",
      target: "물을 마시고 싶어요.",
      meaning: "I want to drink water.",
    },
  },
  en: {
    yuki: {
      line: "Hi! I'm Yuki. Is this your first time here?",
      lineMeaning: "Hai! Saya Yuki. Pertama kali ke sini?",
      target: "Nice to meet you.",
      meaning: "Selamat berkenalan.",
    },
    ken: {
      line: "The coffee here is great. Oh, and the bakery next to the station…",
      lineMeaning: "Kopi di sini sedap. Oh, dan kedai roti sebelah stesen… (terlalu laju!)",
      target: "Sorry, could you say that again?",
      meaning: "Maaf, boleh ulang sekali lagi?",
    },
    lotl: {
      line: "I'm so thirsty! Are you?",
      lineMeaning: "Saya sangat dahaga! Awak?",
      target: "I would like some water, please.",
      meaning: "Saya mahu air, tolong.",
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
