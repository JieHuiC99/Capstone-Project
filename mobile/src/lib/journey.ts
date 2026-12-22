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

/**
 * The course onboarding starts with. Someone adding a course has just picked it in the language
 * menu, so it is not asked again; a new learner chooses for themselves (undefined).
 */
export function onboardingLanguage(
  profile: Pick<Profile, "target_language" | "studied_languages"> | null,
): Profile["target_language"] | undefined {
  return profile && profile.studied_languages.length > 1 ? profile.target_language : undefined;
}

/** Screens of the first-run journey and sign-in: never a place to come back to. */
const JOURNEY_PATHS = new Set([
  "/",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/verify-code",
  "/loading",
  "/consent",
  "/onboarding",
  "/intro",
]);

/**
 * The address a web visit opened with, to reopen once the learner reaches the app (12 Dec: a typed
 * or QR link such as /live?code=AB12 landed on Home, because the screen did not exist while the
 * profile was loading). Null when there is nothing to come back to.
 */
export function resumeHref(pathname: string, search = ""): string | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  return JOURNEY_PATHS.has(path) ? null : path + search;
}
