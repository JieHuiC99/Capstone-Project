// CLIP's byte-level BPE tokenizer in plain JavaScript (ADR-017), so no native tokenizer library is
// needed. Port of OpenAI's simple_tokenizer.py (MIT): lowercase, split with CLIP's pattern, map
// UTF-8 bytes to printable characters, then apply the merges in rank order. Text is used only to
// build the concept embeddings once; nothing a learner types passes through here.
import fs from "node:fs";

export const START = 49406; // <|startoftext|>
export const END = 49407; // <|endoftext|>

const PATTERN =
  /<\|startoftext\|>|<\|endoftext\|>|'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+/giu;

/** GPT-2/CLIP byte -> printable unicode character table. */
export function bytesToUnicode() {
  const bs = [];
  for (let b = 33; b <= 126; b++) bs.push(b);
  for (let b = 161; b <= 172; b++) bs.push(b);
  for (let b = 174; b <= 255; b++) bs.push(b);
  const cs = [...bs];
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n);
      n += 1;
    }
  }
  return new Map(bs.map((b, i) => [b, String.fromCodePoint(cs[i])]));
}

/** Build an encoder from CLIP's vocab.json and merges.txt contents. */
export function createTokenizer(vocabJson, mergesText) {
  const vocab = typeof vocabJson === "string" ? JSON.parse(vocabJson) : vocabJson;
  const lines = mergesText.split("\n").filter((l) => l && !l.startsWith("#version"));
  const ranks = new Map(lines.map((line, i) => [line.trim(), i]));
  const byteMap = bytesToUnicode();
  const cache = new Map();

  function bpe(token) {
    if (cache.has(token)) return cache.get(token);
    let word = [...token.slice(0, -1), `${token.slice(-1)}</w>`];
    if (word.length === 1) return word;
    for (;;) {
      let best = null;
      let bestRank = Infinity;
      for (let i = 0; i < word.length - 1; i++) {
        const rank = ranks.get(`${word[i]} ${word[i + 1]}`);
        if (rank !== undefined && rank < bestRank) [best, bestRank] = [i, rank];
      }
      if (best === null) break;
      const [a, b] = [word[best], word[best + 1]];
      const merged = [];
      for (let i = 0; i < word.length; ) {
        if (i < word.length - 1 && word[i] === a && word[i + 1] === b) {
          merged.push(a + b);
          i += 2;
        } else {
          merged.push(word[i]);
          i += 1;
        }
      }
      word = merged;
      if (word.length === 1) break;
    }
    cache.set(token, word);
    return word;
  }

  /** Token ids with the start and end markers, e.g. "a photo of a cat" -> [49406, 320, ...]. */
  return function encode(text) {
    const clean = text.replace(/\s+/g, " ").trim().toLowerCase();
    const ids = [START];
    for (const match of clean.matchAll(PATTERN)) {
      const mapped = [...new TextEncoder().encode(match[0])].map((b) => byteMap.get(b)).join("");
      for (const piece of bpe(mapped)) {
        const id = vocab[piece];
        if (id !== undefined) ids.push(id);
      }
    }
    ids.push(END);
    return ids.slice(0, 77);
  };
}

export function loadTokenizer(vocabPath, mergesPath) {
  return createTokenizer(fs.readFileSync(vocabPath, "utf8"), fs.readFileSync(mergesPath, "utf8"));
}
