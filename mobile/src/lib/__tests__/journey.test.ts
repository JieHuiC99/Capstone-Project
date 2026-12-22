import { journeyStage, onboardingLanguage, resumeHref } from "../journey";
import type { Profile } from "../profile";

const base: Profile = {
  user_id: "u1",
  email: null,
  display_name: "",
  target_cert: "JLPT",
  target_language: "ja",
  studied_languages: ["ja"],
  role: "learner",
  level: "N5",
  desired_retention: 0.9,
  show_furigana: true,
  reminder_enabled: false,
  reminder_time: null,
  study_kana: false,
  mistakes_to_reviews: true,
  consent_version: 1,
  consented_at: "2026-11-10T15:00:00Z",
  retention_study: false,
  consent_required: false,
  created_at: "2026-11-10T15:00:00Z",
  updated_at: "2026-11-10T15:00:00Z",
};

describe("journeyStage (NFR-PRIV-01, FR-AUTH-03, FR-UI-04)", () => {
  it("is signed-out without a session", () => {
    expect(journeyStage(false, null)).toBe("signed-out");
  });

  it("waits for the profile after sign-in", () => {
    expect(journeyStage(true, null)).toBe("loading");
  });

  it("asks for consent before anything else, even before the level", () => {
    expect(journeyStage(true, { ...base, consent_required: true, level: "" })).toBe("consent");
  });

  it("asks for the level once consent is given", () => {
    expect(journeyStage(true, { ...base, level: "" })).toBe("onboarding");
  });

  it("opens the app when consent and level are set", () => {
    expect(journeyStage(true, base)).toBe("ready");
  });

  it("shows the walkthrough once, after the level (FR-UI-04)", () => {
    expect(journeyStage(true, base, false)).toBe("intro");
    expect(journeyStage(true, base, true)).toBe("ready");
  });

  it("waits while the device reads whether the walkthrough was seen", () => {
    expect(journeyStage(true, base, null)).toBe("loading");
  });

  it("never shows the walkthrough before consent or the level", () => {
    expect(journeyStage(true, { ...base, consent_required: true }, false)).toBe("consent");
    expect(journeyStage(true, { ...base, level: "" }, false)).toBe("onboarding");
  });
});

describe("opening a link reopens it after sign-in", () => {
  test("a feature link and a live-room QR link are kept", () => {
    expect(resumeHref("/chat")).toBe("/chat");
    expect(resumeHref("/live", "?code=AB12")).toBe("/live?code=AB12");
    expect(resumeHref("/chat/")).toBe("/chat");
  });

  test("Home and the sign-in and first-run screens are not", () => {
    for (const path of ["/", "", "/sign-in", "/consent", "/onboarding", "/intro"]) {
      expect(resumeHref(path)).toBeNull();
    }
  });
});

describe("FR-LANG-05 the course onboarding starts with", () => {
  test("a new learner chooses the language", () => {
    expect(onboardingLanguage(base)).toBeUndefined();
    expect(onboardingLanguage(null)).toBeUndefined();
  });

  test("a learner adding a course is not asked for it again", () => {
    const adding: Profile = { ...base, target_language: "ko", studied_languages: ["ja", "ko"], level: "" };
    expect(onboardingLanguage(adding)).toBe("ko");
  });
});
