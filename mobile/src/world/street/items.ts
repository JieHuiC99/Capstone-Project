import type { CafeLanguage, WorldObject } from "../cafe-state";

/**
 * The street hotbar (13 Dec): six everyday things the learner can hold, each a word that can be
 * saved as a card. Japanese words are N5 level; the English column's meaning is Malay, as on the
 * street's signs.
 */
export type ItemKey = "wallet" | "phone" | "umbrella" | "key" | "ticket" | "bag";

type Row = { meaning: string; icon: string; ja: [string, string]; zh: [string, string]; ko: [string, string]; en: [string, string] };

export const ITEM_ROWS: Record<ItemKey, Row> = {
  wallet: { meaning: "wallet", icon: "wallet-outline", ja: ["財布", "さいふ"], zh: ["钱包", "qiánbāo"], ko: ["지갑", "jigap"], en: ["wallet", "dompet"] },
  phone: { meaning: "smartphone", icon: "phone-portrait-outline", ja: ["スマホ", "スマホ"], zh: ["手机", "shǒujī"], ko: ["휴대폰", "hyudaepon"], en: ["phone", "telefon"] },
  umbrella: { meaning: "umbrella", icon: "umbrella-outline", ja: ["傘", "かさ"], zh: ["雨伞", "yǔsǎn"], ko: ["우산", "usan"], en: ["umbrella", "payung"] },
  key: { meaning: "key", icon: "key-outline", ja: ["鍵", "かぎ"], zh: ["钥匙", "yàoshi"], ko: ["열쇠", "yeolsoe"], en: ["key", "kunci"] },
  ticket: { meaning: "ticket", icon: "ticket-outline", ja: ["切符", "きっぷ"], zh: ["车票", "chēpiào"], ko: ["표", "pyo"], en: ["ticket", "tiket"] },
  bag: { meaning: "bag", icon: "bag-handle-outline", ja: ["かばん", "かばん"], zh: ["包", "bāo"], ko: ["가방", "gabang"], en: ["bag", "beg"] },
};

export const HOTBAR: ItemKey[] = ["wallet", "phone", "umbrella", "key", "ticket", "bag"];

/** The hotbar's words in the learner's language. */
export function itemWords(language: CafeLanguage): Record<ItemKey, WorldObject> {
  const out = {} as Record<ItemKey, WorldObject>;
  for (const key of HOTBAR) {
    const [expression, second] = ITEM_ROWS[key][language];
    out[key] =
      language === "en"
        ? { id: key, expression, reading: "", meaning: second }
        : { id: key, expression, reading: second, meaning: ITEM_ROWS[key].meaning };
  }
  return out;
}

/** Pure helper (tested): the slot after a wheel step, wrapping round; nothing held starts at the ends. */
export function stepSlot(current: number | null, step: number): number {
  const n = HOTBAR.length;
  if (current === null) return step > 0 ? 0 : n - 1;
  return (((current + step) % n) + n) % n;
}

/** Pure helper (tested): the slot for a key press ("Digit1".."Digit6"), else null. */
export function slotForKey(code: string): number | null {
  const m = /^(?:Digit|Numpad)([1-6])$/.exec(code);
  return m ? Number(m[1]) - 1 : null;
}
