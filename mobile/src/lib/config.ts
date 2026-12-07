import { Platform } from "react-native";

import { resolveApiBaseUrl } from "./api-base-url";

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
  // "same-origin" in the web export: the API is wherever the page came from (ADR-022).
  apiBaseUrl: resolveApiBaseUrl(
    required("EXPO_PUBLIC_API_BASE_URL", process.env.EXPO_PUBLIC_API_BASE_URL),
    Platform.OS,
    typeof window !== "undefined" ? window.location?.origin : undefined,
  ),
  /**
   * Optional: where live rooms connect when the web app is served by a host that cannot forward
   * WebSockets (the Vercel front end, ADR-027), e.g. "wss://lotl-demo.onrender.com". Unset: the
   * same host as the API.
   */
  liveSocketBase: process.env.EXPO_PUBLIC_LIVE_WS_URL ?? "",
};
