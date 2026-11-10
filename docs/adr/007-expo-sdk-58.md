# ADR-007: Upgrade the mobile app from Expo SDK 57 to SDK 58

- **Status:** Accepted by the developer on 2026-11-10.
- **Date:** 2026-11-10
- **Deciders:** Developer
- **Related requirements:** NFR-COMPAT-01, NFR-USAB-01 (UAT), NFR-MAINT-01

## Context

The stack fixed Expo SDK 57. When the developer scanned the project's QR code on 10 Nov, the
phone's Expo Go (installed from the Play Store) reported: *"Project is incompatible with this
version of Expo Go: installed version is for SDK 58, project uses SDK 57."*

- Expo Go from the store supports only the newest SDK. SDK 58 is the current stable release
  (`expo@58.0.23`).
- UAT participants will install Expo Go from the store too, so they would hit the same error.
- The only way to keep SDK 57 would be sideloading an old Expo Go APK. That needs "Install unknown
  apps" on every phone, which is a security setting the developer does not want to change.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| **A. Upgrade to SDK 58** | Works with the store Expo Go on any phone; supported for longer | Breaking changes to check (Expo Router internals, stricter React Native types) |
| B. Sideload Expo Go for SDK 57 | No code change | Changes a phone security setting on every device; not viable for UAT |
| C. Laptop browser only | No change | Not a real phone demo or evaluation |

## Decision

Adopt **Option A**: `expo@58.0.23`, React Native 0.88.1, Expo Router 58.0.30, Jest 30 / jest-expo 58.

- The upgrade followed Expo's command (`npx expo install expo@^58.0.0 --fix`).
- Because of transient network resets, `node_modules` and the lock file were regenerated.
- Five template packages the app never imports were removed, to save disk: `@expo/ui`,
  `expo-symbols`, `expo-glass-effect`, `expo-image`, `expo-device`.

Breaking changes reviewed (SDK 58 changelog):

| Change | Effect on this app |
|---|---|
| Expo Router navigation core reworked | Only standard APIs used (`Stack`, `Stack.Protected`, `expo-router/js-tabs`, `router`, `useLocalSearchParams`): no change needed |
| Default `web.output` becomes `server` | Unaffected: `app.json` sets `static` explicitly |
| Strict TypeScript API by default | Two type errors fixed (nullable tab-icon colour; `null` list footer) |
| Foreground notifications show by default | Unaffected: the app sets a handler |

## Consequences

- **Verification:** `tsc` clean, 36 jest tests pass, `expo-doctor` 20/20, Android bundle exports.
- **Disk:** `node_modules` is 643 MB (Jest 30 is larger; five unused packages removed).
- **Docs:** CLAUDE.md, the mobile README and the stack description now say SDK 58. Expo API
  documentation is read at `docs.expo.dev/versions/v58.0.0/`.
- No laptop or phone security setting changes.
