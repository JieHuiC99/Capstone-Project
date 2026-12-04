// FR-CHAT-02/07/09, FR-FSRS-06: what the app says about each conversation turn.
import type { LearnerMessage, PartnerMessage } from "@/lib/chat";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));

import { hasTurn, newTurnId } from "@/lib/chat";
import {
  addWordPrompt,
  correctedText,
  hasDetails,
  levelTag,
  repeatTarget,
  rulesOnly,
  turnSummary,
} from "@/lib/turn-feedback";

const learner = (over: Partial<LearnerMessage> = {}): LearnerMessage => ({
  role: "user",
  text: "日本語は難しいでした。",
  feedback: [],
  created_at: "2026-12-04T00:00:00Z",
  ...over,
});

const finding = (severity: "error" | "hint") => ({
  rule: "IADJ_PAST",
  category: "adjective",
  severity,
  span: "難しいでした",
  fix: "難しかったです",
  explain: "Past of an i-adjective.",
  source: "rule" as const,
  start: 4,
  end: 10,
});

const partner = (over: Partial<PartnerMessage> = {}): PartnerMessage => ({
  role: "assistant",
  text: "そうですか。",
  model: "fake",
  latency_ms: 1,
  filter: "ok",
  created_at: "2026-12-04T00:00:00Z",
  level: "N5",
  ...over,
});

describe("FR_CHAT_02 grammar status", () => {
  test("no issues, checked by rules and AI", () => {
    expect(turnSummary(learner({ checked_by: "rules+ai" }))).toBe("No grammar issues");
  });
  test("rules only never claims there are no issues at all", () => {
    const m = learner({ checked_by: "rules" });
    expect(turnSummary(m)).toBe("No rule-based issues");
    expect(rulesOnly(m)).toBe(true);
    expect(hasDetails(m)).toBe(true); // the card explains that the AI check was busy
  });
  test("older messages without checked_by read as before", () => {
    expect(turnSummary(learner())).toBe("No grammar issues");
    expect(hasDetails(learner())).toBe(false);
  });
});

describe("FR_CHAT_09 turn summary", () => {
  test("counts fixes, tips, the natural wording, cards and stretch words", () => {
    const m = learner({
      feedback: [finding("error"), finding("hint")],
      natural: "日本語は難しかったです。",
      mistake_cards: 1,
      words: [
        { surface: "説明", level: "N3", label: "N3", stretch: true },
        { surface: "日本語", level: "N5", label: "N5" },
      ],
    });
    expect(turnSummary(m)).toBe("1 grammar fix · 1 style tip · a more natural way · 1 card added · 1 stretch word");
  });
  test("plurals", () => {
    expect(turnSummary(learner({ feedback: [finding("error"), finding("error")], mistake_cards: 2 }))).toBe(
      "2 grammar fixes · 2 cards added",
    );
  });
});

describe("FR_CHAT_07 level tag", () => {
  const words = [{ surface: "説明", kind: "word" as const, level: "N3", gloss: "explanation" }];
  test("nothing for an in-level first reply", () => {
    expect(levelTag(partner({ level_check: "ok" }))).toBeNull();
    expect(levelTag(partner({ level_check: "off" }))).toBeNull();
    expect(levelTag(partner())).toBeNull();
  });
  test("a fallback says the reply was simplified, and why, naming the words", () => {
    const tag = levelTag(partner({ level_check: "fallback", out_of_level: words }));
    expect(tag?.label).toBe("Simplified for N5");
    expect(tag?.explain).toContain("説明 (N3)");
  });
  test("a word on no level list is named without a level", () => {
    const unlisted = [{ surface: "そうですね", kind: "word" as const, level: null }];
    const tag = levelTag(partner({ level_check: "fallback", out_of_level: unlisted as never }));
    expect(tag?.explain).toContain("(そうですね)");
    expect(tag?.explain).not.toContain("null");
  });
  test("a retried reply says it was adjusted", () => {
    expect(levelTag(partner({ level_check: "retried", out_of_level: words }))?.label).toBe("Adjusted to N5");
  });
  test("report-only replies count the words left in the text", () => {
    expect(levelTag(partner({ level_check: "reported", out_of_level: words }))?.label).toBe("1 word above N5");
    expect(levelTag(partner({ level_check: "reported", out_of_level: [] }))).toBeNull();
  });
});

describe("FR_CHAT_07 add-word prompt", () => {
  test("shows the level and meaning of an out-of-level word", () => {
    expect(addWordPrompt({ base: "説明", reading: "せつめい", level: "N3", gloss: "explanation" })).toBe(
      '説明 (せつめい)\nN3 word · means "explanation"',
    );
  });
  test("a plain word is just the word", () => {
    expect(addWordPrompt({ base: "映画", reading: "映画" })).toBe("映画");
  });
});

describe("FR_CHAT_01 turn ids", () => {
  test("each send gets a different id", () => {
    expect(newTurnId()).not.toBe(newTurnId());
  });
  test("a saved turn is found by its id", () => {
    const conversation = {
      id: 1,
      mode: "chat" as const,
      scenario: null,
      state: "",
      completed_at: null,
      transcript: [learner({ turn_id: "abc" }), partner()],
      created_at: "",
      updated_at: "",
    };
    expect(hasTurn(conversation, "abc")).toBe(true);
    expect(hasTurn(conversation, "xyz")).toBe(false);
  });
});

describe("FR_VOICE_08 say it again target", () => {
  test("prefers the natural wording", () => {
    expect(repeatTarget(learner({ natural: "日本語は難しかったです。" })).text).toBe("日本語は難しかったです。");
  });
  test("else the corrected sentence", () => {
    const m = learner({ feedback: [finding("error")] });
    expect(correctedText(m)).toBe("日本語は難しかったです。");
    expect(repeatTarget(m)).toEqual({ text: "日本語は難しかったです。", why: "the corrected sentence" });
  });
  test("else the learner's own sentence; hints never change it", () => {
    expect(repeatTarget(learner({ feedback: [finding("hint")] })).text).toBe("日本語は難しいでした。");
  });
});
