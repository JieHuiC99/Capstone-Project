/**
 * Public runtime configuration. Only variables prefixed EXPO_PUBLIC_ are
 * bundled into the app, so nothing secret may ever be read here.
 * Values must be read with static `process.env.EXPO_PUBLIC_*` access so that
 * Expo can inline them at build time.
 */
function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `${name} is not set. Copy mobile/.env.example to mobile/.env, fill it in, and restart Expo.`,
    );
  }
  return value;
}

export const config = {
  supabaseUrl: required("EXPO_PUBLIC_SUPABASE_URL", process.env.EXPO_PUBLIC_SUPABASE_URL),
  supabasePublishableKey: required(
    "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  ),
  apiBaseUrl: required(
    "EXPO_PUBLIC_API_BASE_URL",
    process.env.EXPO_PUBLIC_API_BASE_URL,
  ).replace(/\/+$/, ""),
};
