import type { Profile } from "./profile";

/** Where a learner is in the first-run journey; decides which screens exist (root layout). */
export type JourneyStage = "signed-out" | "loading" | "consent" | "onboarding" | "ready";

/**
 * Sign-in → (profile loads) → study consent (NFR-PRIV-01) → level (FR-AUTH-03) → the app.
 * Consent comes first so nothing is practised, and no data is collected, before it is given.
 */
export function journeyStage(signedIn: boolean, profile: Profile | null): JourneyStage {
  if (!signedIn) return "signed-out";
  if (profile === null) return "loading";
  if (profile.consent_required) return "consent";
  if (profile.level === "") return "onboarding";
  return "ready";
}
