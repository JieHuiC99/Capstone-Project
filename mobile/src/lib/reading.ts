import { apiFetch } from "./api";
import type { ReviewCard } from "./reviews";

/** FR-READ-01: a word in a text, from the language pack, plus whether the learner knows it. */
export type ReadToken = {
  surface: string;
  base: string;
  reading: string;
  addable: boolean;
  space: boolean;
  known: boolean;
};

export type SampleText = {
  id: string;
  level: string;
  title: string;
  text: string;
  /** One line about the story, shown on its library card. */
  summary?: string;
  /** The key of the story's picture (components/story-art.tsx). */
  art?: string;
};

export const getSampleTexts = () => apiFetch<{ texts: SampleText[] }>("/api/read/texts/").then((r) => r.texts);

export const readTokens = (text: string) =>
  apiFetch<{ language: string; lines: ReadToken[][]; unknown: number }>("/api/read/tokens/", {
    method: "POST",
    body: JSON.stringify({ text }),
  });

export const mineWord = (word: { expression: string; reading: string; meaning: string; sentence: string }) =>
  apiFetch<{ created: boolean; cards: ReviewCard[] }>("/api/cards/from-sentence/", {
    method: "POST",
    body: JSON.stringify(word),
  });

/** The plain text of one tokenised line (what the cloze card will show). */
export const lineText = (line: ReadToken[]) => line.map((t) => t.surface + (t.space ? " " : "")).join("").trim();
