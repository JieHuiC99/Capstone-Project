import type { CafeLanguage, WorldObject } from "../cafe-state";

/**
 * What the street's signs and things say, per course (FR-WORLD-02). The street follows the
 * learner's course, so a tapped word can be saved as a card in that course (FR-WORLD-03).
 * Japanese readings are kana and English words are plain letters, which is what
 * POST /api/cards/from-word/ accepts; the English column's meaning is Malay, as in the café.
 */

export type StreetWordKey =
  | "station"
  | "bakery"
  | "bookshop"
  | "cafe"
  | "florist"
  | "convenience"
  | "post_office"
  | "bank"
  | "restaurant"
  | "greengrocer"
  | "pharmacy"
  | "park"
  | "vending_machine"
  | "postbox"
  | "bus_stop"
  | "bicycle"
  | "tree"
  | "apple"
  | "shrine"
  | "traffic_light"
  | "lantern"
  | "bench"
  | "truck";

/** [expression, reading] per language; for English, [word, Malay meaning]. */
type Row = { meaning: string; ja: [string, string]; zh: [string, string]; ko: [string, string]; en: [string, string] };

export const STREET_ROWS: Record<StreetWordKey, Row> = {
  station: { meaning: "station", ja: ["駅", "えき"], zh: ["火车站", "huǒchēzhàn"], ko: ["역", "yeok"], en: ["station", "stesen"] },
  bakery: { meaning: "bakery", ja: ["パン屋", "パンや"], zh: ["面包店", "miànbāodiàn"], ko: ["빵집", "ppangjip"], en: ["bakery", "kedai roti"] },
  bookshop: { meaning: "bookshop", ja: ["本屋", "ほんや"], zh: ["书店", "shūdiàn"], ko: ["서점", "seojeom"], en: ["bookshop", "kedai buku"] },
  cafe: { meaning: "café", ja: ["喫茶店", "きっさてん"], zh: ["咖啡店", "kāfēidiàn"], ko: ["카페", "kape"], en: ["cafe", "kafe"] },
  florist: { meaning: "flower shop", ja: ["花屋", "はなや"], zh: ["花店", "huādiàn"], ko: ["꽃집", "kkotjip"], en: ["flower shop", "kedai bunga"] },
  convenience: { meaning: "convenience store", ja: ["コンビニ", "コンビニ"], zh: ["便利店", "biànlìdiàn"], ko: ["편의점", "pyeonuijeom"], en: ["convenience store", "kedai serbaneka"] },
  post_office: { meaning: "post office", ja: ["郵便局", "ゆうびんきょく"], zh: ["邮局", "yóujú"], ko: ["우체국", "ucheguk"], en: ["post office", "pejabat pos"] },
  bank: { meaning: "bank", ja: ["銀行", "ぎんこう"], zh: ["银行", "yínháng"], ko: ["은행", "eunhaeng"], en: ["bank", "bank"] },
  restaurant: { meaning: "restaurant", ja: ["レストラン", "レストラン"], zh: ["饭馆", "fànguǎn"], ko: ["식당", "sikdang"], en: ["restaurant", "restoran"] },
  greengrocer: { meaning: "fruit and vegetable shop", ja: ["八百屋", "やおや"], zh: ["水果店", "shuǐguǒdiàn"], ko: ["과일 가게", "gwail gage"], en: ["fruit shop", "kedai buah"] },
  pharmacy: { meaning: "pharmacy", ja: ["薬屋", "くすりや"], zh: ["药店", "yàodiàn"], ko: ["약국", "yakguk"], en: ["pharmacy", "farmasi"] },
  park: { meaning: "park", ja: ["公園", "こうえん"], zh: ["公园", "gōngyuán"], ko: ["공원", "gongwon"], en: ["park", "taman"] },
  vending_machine: { meaning: "vending machine", ja: ["自動販売機", "じどうはんばいき"], zh: ["自动售货机", "zìdòng shòuhuòjī"], ko: ["자판기", "japangi"], en: ["vending machine", "mesin layan diri"] },
  postbox: { meaning: "postbox", ja: ["ポスト", "ポスト"], zh: ["邮筒", "yóutǒng"], ko: ["우체통", "uchetong"], en: ["postbox", "peti pos"] },
  bus_stop: { meaning: "bus stop", ja: ["バス停", "バスてい"], zh: ["公交车站", "gōngjiāo chēzhàn"], ko: ["버스 정류장", "beoseu jeongnyujang"], en: ["bus stop", "perhentian bas"] },
  bicycle: { meaning: "bicycle", ja: ["自転車", "じてんしゃ"], zh: ["自行车", "zìxíngchē"], ko: ["자전거", "jajeongeo"], en: ["bicycle", "basikal"] },
  tree: { meaning: "tree", ja: ["木", "き"], zh: ["树", "shù"], ko: ["나무", "namu"], en: ["tree", "pokok"] },
  apple: { meaning: "apple", ja: ["りんご", "りんご"], zh: ["苹果", "píngguǒ"], ko: ["사과", "sagwa"], en: ["apple", "epal"] },
  shrine: { meaning: "shrine", ja: ["神社", "じんじゃ"], zh: ["神社", "shénshè"], ko: ["신사", "sinsa"], en: ["shrine", "kuil"] },
  traffic_light: { meaning: "traffic light", ja: ["信号", "しんごう"], zh: ["红绿灯", "hónglǜdēng"], ko: ["신호등", "sinhodeung"], en: ["traffic light", "lampu isyarat"] },
  truck: { meaning: "truck", ja: ["トラック", "トラック"], zh: ["卡车", "kǎchē"], ko: ["트럭", "teureok"], en: ["truck", "lori"] },
  bench: { meaning: "bench", ja: ["ベンチ", "ベンチ"], zh: ["长椅", "chángyǐ"], ko: ["벤치", "benchi"], en: ["bench", "bangku"] },
  lantern: { meaning: "paper lantern", ja: ["提灯", "ちょうちん"], zh: ["灯笼", "dēnglong"], ko: ["초롱", "chorong"], en: ["lantern", "tanglung"] },
};

/** The course's language for the street; any other code falls back to Japanese. */
export function streetLanguage(code: string | null | undefined): CafeLanguage {
  return code === "zh" || code === "ko" || code === "en" ? code : "ja";
}

/** Every sign and thing on the street, in the learner's language. */
export function streetWords(language: CafeLanguage): Record<StreetWordKey, WorldObject> {
  const out = {} as Record<StreetWordKey, WorldObject>;
  for (const [id, row] of Object.entries(STREET_ROWS) as [StreetWordKey, Row][]) {
    const [expression, second] = row[language];
    out[id] =
      language === "en"
        ? { id, expression, reading: "", meaning: second }
        : { id, expression, reading: second, meaning: row.meaning };
  }
  return out;
}

/** The text painted on a sign: the word itself (signs do not carry readings). */
export function signText(word: WorldObject, language: CafeLanguage): string {
  return language === "en" ? word.expression.replace(/\b\w/g, (c) => c.toUpperCase()) : word.expression;
}
