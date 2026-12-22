# ADR-028: A web-first product; the native Android build is descoped

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Developer; agreed with the supervisor (7 Dec 2026)
- **Related requirements:** NFR-COMPAT-01, NFR-ACCESS-01; ADR-007, ADR-022, ADR-024, ADR-027

## Context

Lotl is written once in Expo / React Native and built for two targets: an Android app (Expo Go or
an APK, ADR-024) and a web app (react-native-web, served by Render and Vercel). Keeping both means
two sets of device checks, an APK build per change, and native-only issues: microphone permissions,
notification icons (L-74) and the QR scanner config. The hosted web link already opens on a phone
browser with the phone layout (bottom tab bar, pink bars). The supervisor agreed that the project can
focus on the web app.

## Options considered

1. **Keep both targets.** Doubles the verification work in the last weeks.
2. **Web-first: ship and evaluate the web app only (chosen).**
3. **Rewrite the frontend in a web framework.** Not possible: the screens are React Native
   components, and react-native-web is what makes them a website.

## Decision

- The product is the web app. It is used on laptops (top bar) and in phone browsers (phone
  layout).
- The React Native code stays, because it **is** the web app's source (react-native-web). Native-only
  code paths (`.native` files, expo-audio recording on Android) are kept, but are no longer built,
  tested on devices or claimed.
- NFR-COMPAT-01 is reworded to modern browsers on a laptop and a phone.
- The APK build (ADR-024's APK part; its `eas.json` is removed), the Expo Go instructions and the phone APK
  checklist are historical; the device checklist is redone in a phone browser.
- Browser features replace native ones:
  - microphone: getUserMedia, which needs HTTPS (both hosts have it);
  - speech: the browser's speechSynthesis;
  - notifications: daily push reminders (FR-FSRS-04) are not available on the web.

## Consequences

- **Good:**
  - one build;
  - one link for examiners and UAT participants, with no install;
  - every change is live after a push (Vercel).
- **Bad:**
  - no push reminders;
  - a phone browser's microphone and voices vary by browser (Chrome recommended);
  - offline review (FR-FSRS-05) depends on the browser's storage and was tested on the phone app,
    not in a browser.
