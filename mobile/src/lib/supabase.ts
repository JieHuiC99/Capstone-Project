import "react-native-url-polyfill/auto";

import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

import { config } from "./config";
import { EncryptedSessionStorage } from "./secure-storage";

/**
 * Supabase client, used ONLY for authentication (docs/adr/001).
 * All application data goes through the Django API (see api.ts).
 */
export const supabase = createClient(config.supabaseUrl, config.supabasePublishableKey, {
  auth: {
    // SecureStore is unavailable on web; native builds keep the session encrypted.
    storage: Platform.OS === "web" ? undefined : new EncryptedSessionStorage(),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // PKCE: OAuth redirects carry a one-time code, not tokens (FR-AUTH-04).
    flowType: "pkce",
  },
});

// Refresh tokens only while the app is in the foreground, as Supabase
// recommends for React Native; refreshing in the background wastes requests.
AppState.addEventListener("change", (state) => {
  if (state === "active") {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});
