import type { Profile } from "./profile";

/** Where a learner is in the first-run journey; decides which screens exist (root layout). */
export type JourneyStage = "signed-out" | "loading" | "consent" | "onboarding" | "intro" | "ready";

/**
 * Sign-in → (profile loads) → study consent (NFR-PRIV-01) → level (FR-AUTH-03) →
 * walkthrough (FR-UI-04, once per device) → the app.
 * Consent comes first so nothing is practised, and no data is collected, before it is given.
 * `introSeen` is null while it is being read from the device.
 */
export function journeyStage(
  signedIn: boolean,
  profile: Profile | null,
  introSeen: boolean | null = true,
): JourneyStage {
  if (!signedIn) return "signed-out";
  if (profile === null) return "loading";
  if (profile.consent_required) return "consent";
  if (profile.level === "") return "onboarding";
  if (introSeen === null) return "loading";
  if (!introSeen) return "intro";
  return "ready";
}
