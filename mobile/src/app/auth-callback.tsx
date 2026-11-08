import { Redirect } from "expo-router";

/**
 * Landing route for the Google sign-in redirect (FR-AUTH-04). The in-app
 * browser hands the URL to signInWithGoogle(); if the app is also opened by the
 * link, this sends the learner to the start, where the navigator picks the
 * right screen for their session state.
 */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
