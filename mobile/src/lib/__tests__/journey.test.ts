import { journeyStage } from "../journey";
import type { Profile } from "../profile";

const base: Profile = {
  user_id: "u1",
  email: null,
  display_name: "",
  target_cert: "JLPT",
  level: "N5",
  desired_retention: 0.9,
  show_furigana: true,
  reminder_enabled: false,
  reminder_time: null,
  consent_version: 1,
  consented_at: "2026-11-10T15:00:00Z",
  retention_study: false,
  consent_required: false,
  created_at: "2026-11-10T15:00:00Z",
  updated_at: "2026-11-10T15:00:00Z",
};

describe("journeyStage (NFR-PRIV-01, FR-AUTH-03)", () => {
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
});
