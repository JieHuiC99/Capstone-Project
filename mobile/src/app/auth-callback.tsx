import { Redirect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { CenteredLoading } from "@/components/ui";
import { supabase } from "@/lib/supabase";

// Web: Google sign-in runs in a popup that lands here. This hands the redirect URL (with the
// one-time code) back to the page that opened it, which finishes signInWithGoogle(), and closes
// the popup. On Android it does nothing: the in-app browser returns the URL itself.
const handedBack = WebBrowser.maybeCompleteAuthSession();

/**
 * Landing route for the Google sign-in redirect (FR-AUTH-04). If the app is opened by the link
 * itself (Android, or a browser that opened the sign-in in the same tab instead of a popup),
 * the code is exchanged here; then the learner goes to the start, where the navigator picks the
 * right screen for their session state.
 */
export default function AuthCallback() {
  const [done, setDone] = useState(Platform.OS !== "web" || handedBack.type === "success");

  useEffect(() => {
    if (done) return;
    const code = new URLSearchParams(window.location.search).get("code");
    if (!code) {
      setDone(true);
      return;
    }
    supabase.auth
      .exchangeCodeForSession(code)
      .catch(() => undefined) // the sign-in screen shows the error on the next attempt
      .finally(() => setDone(true));
  }, [done]);

  return done ? <Redirect href="/" /> : <CenteredLoading label="Signing you in…" />;
}
