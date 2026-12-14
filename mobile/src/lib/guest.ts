import { supabase } from "./supabase";

/** FR-AUTH-05: what a guest sees when Supabase refuses the sign-in. */
export function guestErrorMessage(message: string): string {
  if (/anonymous/i.test(message) && /disabled|not enabled/i.test(message)) {
    return "Guest mode is not switched on yet. Please sign in with your email instead.";
  }
  if (/rate|too many|limit/i.test(message)) return "Too many guests started from this network. Try again in a few minutes.";
  return message;
}

/** Starts a private guest account: no email, no password; progress stays on this device. */
export async function continueAsGuest(): Promise<string | null> {
  const { error } = await supabase.auth.signInAnonymously();
  return error ? guestErrorMessage(error.message) : null;
}

/**
 * Attaches an email and password to the guest account, so nothing is lost and it works on other
 * devices. Supabase emails a link to confirm the address.
 */
export async function saveGuestProgress(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.updateUser({ email: email.trim(), password });
  return error ? error.message : null;
}
