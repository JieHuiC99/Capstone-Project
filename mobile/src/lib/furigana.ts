/** Readings to show above kanji (FR-UI-01); pure functions, no React. */

export type ReadingToken = {
  surface: string;
  base: string;
  reading: string;
  surface_reading?: string;
};

export const hasKanji = (text: string) => /[一-鿿]/.test(text);

export const toHiragana = (text: string) =>
  text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** The reading to show over a token, or null when it has no kanji or can't be matched. */
export function readingFor(token: ReadingToken): string | null {
  if (!hasKanji(token.surface)) return null;
  // The server now sends the reading of the word as written (ADR-006); use it directly.
  if (token.surface_reading) return toHiragana(token.surface_reading);
  if (!token.reading) return null;
  const reading = toHiragana(token.reading);
  if (token.surface === token.base) return reading;
  // Conjugated: strip the shared kana ending (e.g. 飲み/飲む, reading のむ -> の + み).
  let i = token.base.length;
  let r = reading.length;
  while (i > 0 && r > 0 && !hasKanji(token.base[i - 1]) && token.base[i - 1] === reading[r - 1]) {
    i -= 1;
    r -= 1;
  }
  const stemReading = reading.slice(0, r);
  const kanjiStem = token.base.slice(0, i);
  if (!token.surface.startsWith(kanjiStem) || !stemReading) return null;
  return stemReading + toHiragana(token.surface.slice(kanjiStem.length));
}

