import { Platform } from "react-native";

import type { Conversation } from "@/lib/chat";

/**
 * What the 3D café needs to know about a roleplay and its words, kept apart from the three.js
 * scene so the roleplay screen and its tests can use it without loading a renderer.
 */

export type WorldObject = { id: string; expression: string; reading: string; meaning: string };

export type CafeProgress = {
  partnerTurns: number; // each new partner reply makes the barista gesture
  completed: boolean; // the coffee appears on the counter and Lotl cheers
};

/** The café scenarios: ja `cafe-order`, zh `zh-cafe-order`, ko `ko-cafe-order`, en `en-cafe-order`. */
export function isCafeScenario(slug: string | null | undefined): boolean {
  return Boolean(slug && /(^|-)cafe-order$/.test(slug));
}

export function cafeProgress(conversation: Conversation): CafeProgress {
  return {
    partnerTurns: conversation.transcript.filter((m) => m.role === "assistant").length,
    completed: Boolean(conversation.completed_at),
  };
}

export type CafeWordKey =
  | "menu"
  | "cake"
  | "coffee"
  | "cup"
  | "chair"
  | "table"
  | "window"
  | "plant"
  | "door"
  | "clock"
  | "book"
  | "sofa"
  | "bin"
  | "fridge"
  | "lamp"
  | "water"
  | "spoon"
  | "plate"
  | "sugar"
  | "milk"
  | "bread"
  | "flower"
  | "picture"
  | "laptop"
  | "money"
  | "register"
  | "fan"
  | "pillow"
  | "microwave"
  | "cat";

type CafeWords = Record<CafeWordKey, WorldObject>;

/** [expression, reading] per language; the English column's meaning is Malay (en learners). */
type Row = { meaning: string; ja: [string, string]; zh: [string, string]; ko: [string, string]; en: [string, string] };

const ROWS: Record<CafeWordKey, Row> = {
  menu: { meaning: "menu", ja: ["メニュー", "メニュー"], zh: ["菜单", "càidān"], ko: ["메뉴", "menyu"], en: ["menu", "menu"] },
  cake: { meaning: "cake", ja: ["ケーキ", "ケーキ"], zh: ["蛋糕", "dàngāo"], ko: ["케이크", "keikeu"], en: ["cake", "kek"] },
  coffee: { meaning: "coffee", ja: ["コーヒー", "コーヒー"], zh: ["咖啡", "kāfēi"], ko: ["커피", "keopi"], en: ["coffee", "kopi"] },
  cup: { meaning: "cup", ja: ["カップ", "カップ"], zh: ["杯子", "bēizi"], ko: ["컵", "keop"], en: ["cup", "cawan"] },
  chair: { meaning: "chair", ja: ["椅子", "いす"], zh: ["椅子", "yǐzi"], ko: ["의자", "uija"], en: ["chair", "kerusi"] },
  table: { meaning: "table", ja: ["テーブル", "テーブル"], zh: ["桌子", "zhuōzi"], ko: ["테이블", "teibeul"], en: ["table", "meja"] },
  window: { meaning: "window", ja: ["窓", "まど"], zh: ["窗户", "chuānghu"], ko: ["창문", "changmun"], en: ["window", "tingkap"] },
  plant: { meaning: "plant", ja: ["植物", "しょくぶつ"], zh: ["植物", "zhíwù"], ko: ["식물", "sikmul"], en: ["plant", "tumbuhan"] },
  door: { meaning: "door", ja: ["ドア", "ドア"], zh: ["门", "mén"], ko: ["문", "mun"], en: ["door", "pintu"] },
  clock: { meaning: "clock", ja: ["時計", "とけい"], zh: ["钟", "zhōng"], ko: ["시계", "sigye"], en: ["clock", "jam"] },
  book: { meaning: "book", ja: ["本", "ほん"], zh: ["书", "shū"], ko: ["책", "chaek"], en: ["book", "buku"] },
  sofa: { meaning: "sofa", ja: ["ソファー", "ソファー"], zh: ["沙发", "shāfā"], ko: ["소파", "sopa"], en: ["sofa", "sofa"] },
  bin: { meaning: "rubbish bin", ja: ["ゴミ箱", "ごみばこ"], zh: ["垃圾桶", "lājītǒng"], ko: ["쓰레기통", "sseuregitong"], en: ["bin", "tong sampah"] },
  fridge: { meaning: "fridge", ja: ["冷蔵庫", "れいぞうこ"], zh: ["冰箱", "bīngxiāng"], ko: ["냉장고", "naengjanggo"], en: ["fridge", "peti sejuk"] },
  lamp: { meaning: "light", ja: ["電気", "でんき"], zh: ["灯", "dēng"], ko: ["전등", "jeondeung"], en: ["lamp", "lampu"] },
  water: { meaning: "water", ja: ["水", "みず"], zh: ["水", "shuǐ"], ko: ["물", "mul"], en: ["water", "air"] },
  spoon: { meaning: "spoon", ja: ["スプーン", "スプーン"], zh: ["勺子", "sháozi"], ko: ["숟가락", "sutgarak"], en: ["spoon", "sudu"] },
  plate: { meaning: "plate", ja: ["お皿", "おさら"], zh: ["盘子", "pánzi"], ko: ["접시", "jeopsi"], en: ["plate", "pinggan"] },
  sugar: { meaning: "sugar", ja: ["砂糖", "さとう"], zh: ["糖", "táng"], ko: ["설탕", "seoltang"], en: ["sugar", "gula"] },
  milk: { meaning: "milk", ja: ["牛乳", "ぎゅうにゅう"], zh: ["牛奶", "niúnǎi"], ko: ["우유", "uyu"], en: ["milk", "susu"] },
  bread: { meaning: "bread", ja: ["パン", "パン"], zh: ["面包", "miànbāo"], ko: ["빵", "ppang"], en: ["bread", "roti"] },
  flower: { meaning: "flower", ja: ["花", "はな"], zh: ["花", "huā"], ko: ["꽃", "kkot"], en: ["flower", "bunga"] },
  picture: { meaning: "picture", ja: ["絵", "え"], zh: ["画", "huà"], ko: ["그림", "geurim"], en: ["picture", "gambar"] },
  laptop: { meaning: "laptop", ja: ["パソコン", "パソコン"], zh: ["电脑", "diànnǎo"], ko: ["노트북", "noteubuk"], en: ["laptop", "komputer riba"] },
  money: { meaning: "money", ja: ["お金", "おかね"], zh: ["钱", "qián"], ko: ["돈", "don"], en: ["money", "wang"] },
  register: { meaning: "till (checkout)", ja: ["レジ", "レジ"], zh: ["收银台", "shōuyíntái"], ko: ["계산대", "gyesandae"], en: ["till", "kaunter bayaran"] },
  fan: { meaning: "ceiling fan", ja: ["シーリングファン", "シーリングファン"], zh: ["吊扇", "diàoshàn"], ko: ["천장 선풍기", "cheonjang seonpunggi"], en: ["ceiling fan", "kipas siling"] },
  pillow: { meaning: "cushion", ja: ["クッション", "クッション"], zh: ["靠垫", "kàodiàn"], ko: ["쿠션", "kusyeon"], en: ["cushion", "kusyen"] },
  microwave: { meaning: "microwave", ja: ["電子レンジ", "でんしレンジ"], zh: ["微波炉", "wēibōlú"], ko: ["전자레인지", "jeonjareinji"], en: ["microwave", "ketuhar gelombang mikro"] },
  cat: { meaning: "cat", ja: ["猫", "ねこ"], zh: ["猫", "māo"], ko: ["고양이", "goyangi"], en: ["cat", "kucing"] },
};

export type CafeLanguage = "ja" | "zh" | "ko" | "en";

/** The scenario's language, from the slug prefix (the Japanese café has no prefix). */
export function cafeLanguage(slug: string | null | undefined): CafeLanguage {
  const prefix = slug?.split("-")[0] ?? "";
  return prefix === "zh" || prefix === "ko" || prefix === "en" ? prefix : "ja";
}

/** The tappable objects' words, in the scenario's language. */
export function cafeWords(slug: string | null | undefined): CafeWords {
  const lang = cafeLanguage(slug);
  const out = {} as CafeWords;
  for (const [id, row] of Object.entries(ROWS) as [CafeWordKey, Row][]) {
    const [expression, second] = row[lang];
    out[id] =
      lang === "en"
        ? { id, expression, reading: "", meaning: second }
        : { id, expression, reading: second, meaning: row.meaning };
  }
  return out;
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
