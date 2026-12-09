/**
 * The pictures for Read & mine (Phase 6): one small original scene per story, drawn from simple
 * shapes in the app's own colours. This file is only data (no React, no imports) so it can be
 * tested, and previewed outside the app. `story-art.tsx` turns it into SVG.
 *
 * Colours are names, resolved from the theme palette when drawn. A motif is drawn in a 40 x 40
 * box; a scene (200 x 120) places motifs on a sky and a ground.
 */
export type Token =
  | "ink"
  | "inkSoft"
  | "outline"
  | "pink"
  | "cream"
  | "coral"
  | "rose"
  | "roseSoft"
  | "teal"
  | "tealSoft"
  | "tealLight"
  | "tealDeep"
  | "sun"
  | "sunSoft"
  | "amber"
  | "white"
  | "wash"
  | "item"
  | "none";

type Line = { s?: Token; sw?: number };
export type Shape =
  | ({ k: "c"; cx: number; cy: number; r: number; f: Token } & Line)
  | ({ k: "e"; cx: number; cy: number; rx: number; ry: number; f: Token } & Line)
  | ({ k: "r"; x: number; y: number; w: number; h: number; rx: number; f: Token } & Line)
  | ({ k: "p"; d: string; f: Token } & Line)
  | ({ k: "g"; pts: string; f: Token } & Line);

const c = (cx: number, cy: number, r: number, f: Token, s?: Token, sw = 1.4): Shape => ({ k: "c", cx, cy, r, f, s, sw });
const e = (cx: number, cy: number, rx: number, ry: number, f: Token, s?: Token, sw = 1.4): Shape => ({ k: "e", cx, cy, rx, ry, f, s, sw });
const r = (x: number, y: number, w: number, h: number, rx: number, f: Token, s?: Token, sw = 1.4): Shape => ({ k: "r", x, y, w, h, rx, f, s, sw });
const p = (d: string, f: Token, s?: Token, sw = 1.4): Shape => ({ k: "p", d, f, s, sw });
const g = (pts: string, f: Token, s?: Token, sw = 1.4): Shape => ({ k: "g", pts, f, s, sw });
/** A stroke-only path (a line, a curve). */
const ln = (d: string, s: Token, sw = 2): Shape => p(d, "none", s, sw);

const cloud = (dy = 0): Shape[] => [c(13, 24 + dy, 8, "white"), c(22, 19 + dy, 10, "white"), c(31, 24 + dy, 8, "white"), r(5, 24 + dy, 34, 8, 4, "white")];

export type Motif =
  | "sun" | "moon" | "cloud" | "rain" | "tree" | "house" | "person" | "cat" | "dog" | "cup" | "bread"
  | "bag" | "book" | "umbrella" | "train" | "apple" | "cake" | "gift" | "phone" | "laptop" | "bed"
  | "medic" | "box" | "flower" | "soup" | "table" | "dish" | "shop" | "bubble" | "plane" | "heart"
  | "screen" | "milk" | "eggs" | "balloon" | "hill";

export const MOTIFS: Record<Motif, Shape[]> = {
  sun: [ln("M20 3 v5 M20 32 v5 M3 20 h5 M32 20 h5 M8 8 l3.5 3.5 M28.5 28.5 l3.5 3.5 M32 8 l-3.5 3.5 M11.5 28.5 l-3.5 3.5", "sun", 3), c(20, 20, 9.5, "sun")],
  moon: [p("M24 5 A15 15 0 1 0 35 27 A12 12 0 1 1 24 5 Z", "sunSoft", "amber", 1)],
  cloud: cloud(),
  rain: [...cloud(-8), ln("M12 29 l-2.5 6 M21 29 l-2.5 6 M30 29 l-2.5 6 M16.5 35 l-2.5 5 M26 35 l-2.5 5", "teal", 2)],
  tree: [r(18, 22, 5, 16, 1, "amber"), c(20, 15, 12, "tealLight"), c(12, 21, 8, "tealLight"), c(28, 21, 8, "tealLight"), c(16, 11, 3, "teal"), c(26, 17, 3, "teal")],
  house: [
    r(5, 17, 30, 21, 2, "white", "outline"),
    g("2,18 20,3 38,18", "coral", "outline"),
    r(17, 26, 7, 12, 1, "rose"),
    r(8, 22, 6, 6, 1, "tealSoft", "outline"),
    r(27, 22, 6, 6, 1, "tealSoft", "outline"),
  ],
  person: [c(20, 9, 6, "cream", "outline"), r(12, 16, 16, 22, 8, "item", "outline"), c(18, 9, 0.9, "ink"), c(22, 9, 0.9, "ink")],
  cat: [
    ln("M29 35 q9 -1 6 -13", "amber", 3),
    e(19, 30, 11, 8, "amber"),
    c(19, 17, 8, "amber"),
    g("11.5,13 13,3.5 19.5,10", "amber"),
    g("26.5,13 25,3.5 18.5,10", "amber"),
    c(16, 17, 1.1, "ink"),
    c(22, 17, 1.1, "ink"),
    ln("M18 21 l1 1.4 l1 -1.4", "ink", 1),
  ],
  dog: [
    ln("M7 26 q-5 -3 -3 -10", "amber", 3),
    e(18, 29, 12, 7, "amber"),
    r(9, 32, 3.5, 7, 1, "amber"),
    r(23, 32, 3.5, 7, 1, "amber"),
    c(30, 19, 7.5, "amber"),
    e(35, 19, 3, 6.5, "rose"),
    c(31, 18, 1.1, "ink"),
    c(36.5, 21, 1.6, "ink"),
  ],
  cup: [
    ln("M14 11 q-3 -4 0 -8 M21 11 q-3 -4 0 -8", "coral", 1.6),
    r(8, 14, 20, 20, 3, "white", "outline"),
    r(9.2, 15.2, 17.6, 6, 2, "item"),
    ln("M28 19 h3 a4.5 4.5 0 0 1 0 9 h-3", "outline", 2),
  ],
  bread: [e(20, 25, 17, 10, "amber", "outline"), ln("M11 21 l4 -4.5 M19 19.5 l4 -4.5 M27 21 l4 -4.5", "sunSoft", 2.4)],
  bag: [r(7, 14, 26, 22, 4, "item", "outline"), ln("M14 14 v-3 a6 6 0 0 1 12 0 v3", "ink", 2), c(20, 25, 2.6, "sun")],
  book: [r(4, 9, 32, 26, 2, "rose"), r(7, 12, 26, 20, 1, "white"), ln("M20 12 v20", "outline", 1), ln("M10 18 h7 M10 23 h7 M23 18 h7 M23 23 h7", "coral", 1.4)],
  umbrella: [p("M3 22 A17 17 0 0 1 37 22 Z", "item", "outline", 1.2), ln("M20 22 v11 a3 3 0 0 1 -6 0", "ink", 2)],
  train: [
    r(2, 7, 36, 24, 6, "white", "outline"),
    r(5, 11, 8, 8, 1, "tealSoft"),
    r(16, 11, 8, 8, 1, "tealSoft"),
    r(27, 11, 8, 8, 1, "tealSoft"),
    r(2.7, 22, 34.6, 4, 0, "rose"),
    c(11, 33, 3.4, "ink"),
    c(29, 33, 3.4, "ink"),
  ],
  apple: [c(20, 25, 11.5, "item", "outline"), ln("M20 14 q1 -6 5 -8", "amber", 2), p("M21 12 q5 -7 11 -3 q-5 7 -11 3 Z", "teal")],
  cake: [
    r(5, 22, 30, 14, 2, "cream", "outline"),
    r(8, 14, 24, 8, 2, "pink", "outline"),
    ln("M6 28 q3 3.5 6 0 t6 0 t6 0 t6 0 t6 0", "coral", 1.6),
    r(18.5, 7, 3.4, 7, 1, "sun"),
    e(20.2, 4.6, 2, 3, "amber"),
  ],
  gift: [r(6, 15, 28, 21, 2, "teal", "outline"), r(18, 15, 4, 21, 0, "sun"), r(6, 23, 28, 4, 0, "sun"), e(14.5, 12, 5.5, 3.6, "sun", "outline"), e(25.5, 12, 5.5, 3.6, "sun", "outline")],
  phone: [r(12, 3, 16, 34, 3, "ink"), r(14, 7, 12, 24, 1, "tealSoft"), c(20, 34.3, 1.3, "wash")],
  laptop: [r(6, 8, 28, 20, 2, "ink"), r(8, 10, 24, 16, 1, "tealSoft"), r(2, 28, 36, 4, 2, "inkSoft"), ln("M12 21 l3.5 -4 l3.5 3 l5 -6", "rose", 1.6)],
  bed: [r(2, 23, 36, 8, 2, "rose", "outline"), r(4, 31, 3.4, 7, 1, "amber"), r(33, 31, 3.4, 7, 1, "amber"), e(9.5, 20, 6.5, 4.2, "white", "outline"), r(13, 18, 25, 9.5, 4.5, "pink", "outline")],
  medic: [c(20, 20, 17.5, "rose"), r(17, 9.5, 6, 21, 1.5, "white"), r(9.5, 17, 21, 6, 1.5, "white")],
  box: [r(5, 14, 30, 23, 1, "amber", "outline"), g("5,14 10,8 30,8 35,14", "sunSoft", "outline"), r(16, 14, 8, 23, 0, "sunSoft")],
  flower: [ln("M20 39 v-15", "tealDeep", 2.4), c(20, 8, 5.4, "item"), c(27, 15, 5.4, "item"), c(20, 22, 5.4, "item"), c(13, 15, 5.4, "item"), c(20, 15, 4, "sun")],
  soup: [
    ln("M13 13 q-3 -4 0 -9 M21 13 q-3 -4 0 -9 M29 13 q-3 -4 0 -9", "coral", 1.6),
    p("M3 18 h34 a17 15 0 0 1 -34 0 Z", "rose", "outline", 1.2),
    e(20, 18.4, 16, 2.6, "sun"),
  ],
  table: [r(1, 18, 38, 5, 2, "amber", "outline"), r(5, 23, 4, 15, 1, "amber"), r(31, 23, 4, 15, 1, "amber")],
  dish: [e(20, 27, 17, 6.5, "white", "outline"), e(20, 25.6, 10, 3.8, "item"), c(17, 24, 2.4, "sun"), c(23, 24.4, 2, "teal")],
  shop: [
    r(3, 14, 34, 24, 0, "white", "outline"),
    r(3, 5, 7, 9, 0, "item"),
    r(10, 5, 7, 9, 0, "white"),
    r(17, 5, 7, 9, 0, "item"),
    r(24, 5, 7, 9, 0, "white"),
    r(31, 5, 6, 9, 0, "item"),
    r(3, 5, 34, 9, 0, "none", "outline"),
    r(15, 21, 10, 17, 1, "tealSoft", "outline"),
    r(5.5, 18, 7, 8, 1, "tealSoft"),
    r(27.5, 18, 7, 8, 1, "tealSoft"),
  ],
  bubble: [
    g("11,22 8.5,34 22,23", "white", "outline"),
    r(3, 4, 34, 20, 9, "white", "outline"),
    c(13, 14, 2.2, "coral"),
    c(20, 14, 2.2, "coral"),
    c(27, 14, 2.2, "coral"),
  ],
  plane: [p("M3 21 L37 6 L29 34 L21 25 L15 31 L15 23 Z", "white", "outline", 1.2), ln("M15 23 L37 6", "outline", 1)],
  heart: [p("M20 35 C3 22 6 6 20 14 C34 6 37 22 20 35 Z", "item")],
  screen: [r(2, 6, 36, 25, 3, "ink"), r(5, 9, 30, 19, 1, "tealSoft"), g("17,13 17,24 27,18.5", "rose"), r(13, 31, 14, 3, 1.5, "inkSoft")],
  milk: [r(11, 12, 18, 25, 1, "white", "outline"), g("11,12 20,4 29,12", "tealSoft", "outline"), c(20, 26, 5.5, "teal")],
  eggs: [r(2, 30, 36, 7, 2.5, "amber"), e(9.5, 26, 5.4, 7, "cream", "outline"), e(20, 26, 5.4, 7, "cream", "outline"), e(30.5, 26, 5.4, 7, "cream", "outline")],
  balloon: [ln("M20 27 q-3 5 1 8 q3 3 -1 5", "outline", 1), g("17.5,28 22.5,28 20,25.5", "item"), e(20, 15, 9.5, 12.5, "item", "outline")],
  hill: [p("M0 40 Q20 4 40 40 Z", "tealLight"), p("M26 40 Q34 18 40 40 Z", "teal")],
};

export type Scene = { sky: [Token, Token]; ground: Token; waves?: boolean; items: SceneItem[] };
export type SceneItem = { m: Motif; x: number; s: number; c?: Token; y?: number };

/** The ground line of every scene; motifs stand on it. */
export const HORIZON = 86;
export const SCENE_SIZE = { width: 200, height: 120 } as const;

const at = (m: Motif, x: number, s = 1, c?: Token, y?: number): SceneItem => ({ m, x, s, c, y: y ?? Math.round(HORIZON + 7 - 40 * s) });
/** Something in the sky, `y` from the top. */
const sky = (m: Motif, x: number, y: number, s = 1, c?: Token): SceneItem => ({ m, x, s, c, y });

const DAWN: [Token, Token] = ["cream", "pink"];
const DAY: [Token, Token] = ["tealSoft", "wash"];
const WARM: [Token, Token] = ["sunSoft", "pink"];
const DUSK: [Token, Token] = ["pink", "coral"];
const RAINY: [Token, Token] = ["tealSoft", "roseSoft"];
const INDOOR: [Token, Token] = ["wash", "cream"];

export const SCENES: Record<string, Scene> = {
  // Japanese
  "day-ja": { sky: DAWN, ground: "sunSoft", items: [sky("sun", 8, 8, 0.8), sky("moon", 156, 10, 0.7), at("house", 58, 1.5), at("cup", 128, 0.8, "rose"), at("book", 12, 0.9)] },
  "weekend-ja": { sky: DAY, ground: "tealLight", items: [sky("sun", 150, 6, 0.9), at("tree", 12, 1.3), at("person", 72, 1, "rose"), at("person", 94, 0.9, "teal"), at("train", 130, 0.85)] },
  "study-ja": { sky: WARM, ground: "cream", items: [at("book", 14, 1.5), sky("bubble", 84, 14, 1.25), sky("bubble", 134, 44, 0.8), sky("sun", 164, 6, 0.55)] },
  "family-ja": { sky: DAY, ground: "tealLight", items: [at("house", 8, 1.5), at("person", 80, 1, "teal"), at("person", 100, 1, "coral"), at("person", 122, 0.8, "rose"), at("cat", 150, 0.8)] },
  "bakery-ja": { sky: WARM, ground: "sunSoft", items: [at("shop", 8, 1.6, "rose"), at("bread", 84, 0.9), at("milk", 114, 0.9), at("person", 150, 1, "teal")] },
  "rain-ja": { sky: RAINY, ground: "roseSoft", items: [sky("rain", 8, 4, 1.1), sky("rain", 120, 8, 0.9), at("house", 58, 1.3), at("cup", 130, 0.8, "coral"), at("phone", 160, 0.7)] },
  "bag-ja": { sky: WARM, ground: "pink", items: [at("shop", 8, 1.5, "teal"), at("bag", 80, 1.1, "teal"), at("bag", 112, 0.8, "rose"), sky("heart", 152, 22, 0.7, "coral")] },
  "summer-ja": { sky: DAY, ground: "tealLight", waves: true, items: [sky("sun", 12, 6, 1), sky("cloud", 112, 8, 0.8), at("umbrella", 58, 1.2, "coral"), at("person", 112, 1, "rose"), at("person", 132, 0.8, "teal")] },
  "room-ja": { sky: INDOOR, ground: "pink", items: [at("bed", 10, 1.5), at("book", 86, 0.8), at("flower", 118, 0.9, "coral"), sky("sun", 150, 8, 0.7)] },
  "cold-ja": { sky: RAINY, ground: "roseSoft", items: [at("bed", 10, 1.5), at("medic", 80, 1), at("cup", 118, 0.8, "teal"), sky("cloud", 146, 8, 0.7)] },
  "parttime-ja": { sky: WARM, ground: "sunSoft", items: [at("shop", 8, 1.5, "rose"), at("cup", 80, 0.9, "rose"), at("person", 108, 1, "teal"), at("gift", 140, 0.9)] },
  "moving-ja": { sky: DAY, ground: "tealLight", items: [at("box", 10, 1.1), at("box", 48, 0.8), at("house", 84, 1.4), at("person", 148, 1, "rose"), sky("heart", 152, 14, 0.5, "coral")] },
  "umbrella-ja": { sky: RAINY, ground: "roseSoft", items: [at("train", 8, 1.2), at("umbrella", 80, 1, "coral"), at("person", 120, 1, "teal"), sky("rain", 146, 4, 0.8)] },
  // Korean
  "day-ko": { sky: DAWN, ground: "tealLight", items: [sky("sun", 150, 8, 0.8), sky("moon", 62, 8, 0.6), at("house", 20, 1.3), at("cup", 92, 0.8, "teal"), at("book", 114, 0.9)] },
  "weekend-ko": { sky: DAY, ground: "tealLight", items: [sky("sun", 10, 6, 0.9), at("tree", 40, 1.3), at("person", 96, 1, "coral"), at("person", 116, 0.9, "teal"), at("cup", 150, 0.9, "sun")] },
  "study-ko": { sky: DUSK, ground: "cream", items: [at("book", 16, 1.4), sky("bubble", 76, 12, 1.1), sky("plane", 132, 14, 1), sky("cloud", 150, 52, 0.6)] },
  "family-ko": { sky: WARM, ground: "tealLight", items: [sky("sun", 150, 6, 0.9), at("hill", 110, 1.7), at("tree", 4, 1.2), at("person", 52, 1, "rose"), at("person", 70, 1, "teal"), at("person", 90, 0.7, "coral"), at("person", 104, 0.7, "sun")] },
  "market-ko": { sky: DAY, ground: "sunSoft", items: [at("shop", 8, 1.7, "coral"), at("apple", 88, 1, "rose"), at("apple", 112, 0.8, "sun"), at("apple", 130, 1, "tealLight"), at("person", 156, 0.9, "rose")] },
  "birthday-ko": { sky: DUSK, ground: "cream", items: [at("cake", 18, 1.5), at("gift", 88, 1), sky("balloon", 130, 14, 0.9, "coral"), sky("balloon", 152, 26, 0.8, "teal")] },
  // Chinese
  "day-zh": { sky: DAWN, ground: "sunSoft", items: [sky("sun", 10, 8, 0.8), at("house", 50, 1.5), at("book", 122, 0.9), at("cup", 150, 0.7, "coral")] },
  "family-zh": { sky: WARM, ground: "tealLight", items: [at("house", 8, 1.4), at("person", 76, 1, "rose"), at("person", 94, 1, "teal"), at("person", 112, 0.8, "coral"), at("cat", 130, 0.8), at("cat", 158, 0.6)] },
  "study-zh": { sky: DAY, ground: "cream", items: [at("book", 12, 1.4), sky("bubble", 72, 12, 1.1), at("hill", 118, 1.4), at("hill", 150, 1.1)] },
  "restaurant-zh": { sky: WARM, ground: "pink", items: [at("table", 8, 1.8, undefined, 20), at("dish", 26, 0.8, "coral", 26), at("soup", 52, 0.7, undefined, 30), at("person", 100, 1.2, "rose"), at("person", 130, 1, "coral")] },
  "friend-zh": { sky: DAY, ground: "tealLight", items: [sky("sun", 100, 6, 0.7), at("person", 36, 1.3, "rose"), at("person", 72, 1.3, "teal"), at("book", 112, 0.9), at("tree", 148, 1)] },
  "rain-zh": { sky: RAINY, ground: "roseSoft", items: [sky("rain", 8, 4, 1.1), sky("rain", 86, 10, 0.9), at("laptop", 10, 0.9), at("house", 60, 1.3), at("person", 138, 1, "coral")] },
  // English
  "day-en": { sky: DAWN, ground: "sunSoft", items: [sky("sun", 10, 8, 0.8), at("house", 52, 1.4), at("cup", 120, 0.8, "rose"), at("book", 146, 0.7)] },
  "weekend-en": { sky: WARM, ground: "tealLight", items: [sky("sun", 140, 4, 1.1), sky("cloud", 58, 8, 0.8), at("tree", 10, 1.4), at("person", 66, 1, "rose"), at("person", 86, 0.9, "teal"), at("cup", 116, 0.9, "sun")] },
  "study-en": { sky: DAY, ground: "cream", items: [at("book", 14, 1.4), sky("bubble", 72, 10, 1.2), sky("plane", 130, 16, 1)] },
  "family-en": { sky: DAY, ground: "tealLight", items: [at("house", 8, 1.4), at("person", 74, 1, "rose"), at("person", 92, 1, "teal"), at("person", 112, 0.75, "coral"), at("person", 124, 0.75, "sun"), at("dog", 148, 0.8)] },
  "shop-en": { sky: WARM, ground: "sunSoft", items: [at("shop", 8, 1.6, "teal"), at("milk", 82, 0.9), at("eggs", 104, 1), at("apple", 136, 0.9, "rose"), at("apple", 156, 0.8, "tealLight")] },
  "rain-en": { sky: DUSK, ground: "roseSoft", items: [sky("rain", 8, 4, 1.1), sky("sun", 150, 8, 0.7), at("house", 56, 1.2), at("soup", 108, 0.9), at("screen", 140, 0.9, undefined, 52)] },
};

export const ART_KEYS = Object.keys(SCENES);
