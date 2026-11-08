import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { supabase } from "./supabase";

/**
 * Sign in with Google through Supabase Auth (FR-AUTH-04), using the PKCE flow.
 *
 * 1. Supabase returns Google's consent URL; it is opened in an in-app browser.
 * 2. Google -> Supabase -> redirects back to the app (`auth-callback`) with a
 *    one-time `code`.
 * 3. The app exchanges the code for a session. The Django API then treats it
 *    exactly like an email sign-in: the same Supabase user id (sub) and JWT.
 *
 * Needs the Google provider enabled in Supabase and the redirect URL allowed
 * (see README, "Google sign-in").
 */
export async function signInWithGoogle(): Promise<boolean> {
  const redirectTo = Linking.createURL("auth-callback");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== "success") return false; // closed by the learner

  const { queryParams } = Linking.parse(result.url);
  const code = queryParams?.code;
  if (typeof code !== "string") {
    const reason = queryParams?.error_description ?? queryParams?.error;
    throw new Error(typeof reason === "string" ? reason : "Google sign-in did not complete.");
  }
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) throw exchangeError;
  return true;
}
