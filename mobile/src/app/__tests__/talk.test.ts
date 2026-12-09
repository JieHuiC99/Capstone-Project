import { initialMode } from "@/lib/talk-mode";

describe("Talk with Lotl: one feature for chat and speaking (9 Dec)", () => {
  test("test_FR_VOICE_07_the_link_chooses_the_mode_then_the_last_choice", () => {
    expect(initialMode("voice", "type")).toBe("voice"); // /practice redirects with mode=voice
    expect(initialMode(undefined, "voice")).toBe("voice");
    expect(initialMode(undefined, null)).toBe("type");
    expect(initialMode("nonsense", "type")).toBe("type");
  });
});
