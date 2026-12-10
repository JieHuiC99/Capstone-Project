import type { CafeLanguage } from "../cafe-state";
import type { Drill } from "../cafe/drills";
import type { StreetNpcId } from "./layout";

/**
 * The street's people run short speaking drills, like the café's customers (FR-WORLD-04).
 * Asking the way now happens here, with a passer-by, instead of in the old 2D "asking for
 * directions" roleplay. Every target is one of the language's seeded practice sentences, so a
 * recording can be scored by the server (FR-VOICE-03); the drill tests check this.
 */

export const STREET_NAMES: Record<StreetNpcId, string> = {
  passerby: "a passer-by",
  shopkeeper: "the shopkeeper",
  hana: "Hana",
  lotl: "Lotl",
};

export const STREET_DRILLS: Record<CafeLanguage, Record<StreetNpcId, Drill>> = {
  ja: {
    passerby: {
      line: "こんにちは。どうしましたか？",
      lineMeaning: "Hello. Can I help you?",
      target: "駅はどこですか。",
      meaning: "Where is the station?",
    },
    shopkeeper: {
      line: "いらっしゃい！このりんご、おいしいですよ。",
      lineMeaning: "Welcome! These apples are delicious.",
      target: "このりんごはいくらですか。",
      meaning: "How much is this apple?",
    },
    hana: {
      line: "バスを待っています。あなたは？",
      lineMeaning: "I'm waiting for the bus. And you?",
      target: "バスで会社に行きます。",
      meaning: "I go to work by bus.",
    },
    lotl: {
      line: "そろそろコーヒーの時間かな？",
      lineMeaning: "Is it nearly coffee time?",
      target: "今、何時ですか。",
      meaning: "What time is it now?",
    },
  },
  zh: {
    passerby: {
      line: "你好！你去哪儿？",
      lineMeaning: "Hi! Where are you going?",
      target: "我去学校。",
      meaning: "I am going to school.",
    },
    shopkeeper: {
      line: "欢迎！苹果很新鲜。",
      lineMeaning: "Welcome! The apples are fresh.",
      target: "这个苹果多少钱？",
      meaning: "How much is this apple?",
    },
    hana: {
      line: "公交车还没来……",
      lineMeaning: "The bus still hasn't come…",
      target: "我们坐出租车去吧。",
      meaning: "Let's take a taxi.",
    },
    lotl: {
      line: "今天的太阳真舒服！",
      lineMeaning: "The sun feels lovely today!",
      target: "今天天气很好。",
      meaning: "The weather is very good today.",
    },
  },
  ko: {
    passerby: {
      line: "안녕하세요! 뭘 찾으세요?",
      lineMeaning: "Hello! What are you looking for?",
      target: "화장실이 어디예요?",
      meaning: "Where is the toilet?",
    },
    shopkeeper: {
      line: "어서 오세요! 사과가 맛있어요.",
      lineMeaning: "Welcome! The apples are tasty.",
      target: "이거 얼마예요?",
      meaning: "How much is this?",
    },
    hana: {
      line: "버스가 안 와요. 어떻게 가요?",
      lineMeaning: "The bus isn't coming. How are you getting there?",
      target: "지하철을 타요.",
      meaning: "I take the subway.",
    },
    lotl: {
      line: "햇빛이 정말 따뜻해요!",
      lineMeaning: "The sunshine is so warm!",
      target: "오늘 날씨가 좋아요.",
      meaning: "The weather is nice today.",
    },
  },
  en: {
    passerby: {
      line: "Hello! I'm new in this town. Where do you live?",
      lineMeaning: "Hai! Saya baru di bandar ini. Awak tinggal di mana?",
      target: "I live in Kuala Lumpur.",
      meaning: "Saya tinggal di Kuala Lumpur.",
    },
    shopkeeper: {
      line: "Welcome! Fruit, and bags too, all on sale today!",
      lineMeaning: "Selamat datang! Buah, dan beg juga, semua murah hari ini!",
      target: "How much is this bag?",
      meaning: "Berapa harga beg ini?",
    },
    hana: {
      line: "Hi! How do you get to school?",
      lineMeaning: "Hai! Awak pergi ke sekolah dengan apa?",
      target: "I go to school by bus.",
      meaning: "Saya pergi ke sekolah dengan bas.",
    },
    lotl: {
      line: "Phew, the sun is strong! Don't you think?",
      lineMeaning: "Fuh, mataharinya terik! Betul tak?",
      target: "The weather is very hot today.",
      meaning: "Cuaca sangat panas hari ini.",
    },
  },
};
