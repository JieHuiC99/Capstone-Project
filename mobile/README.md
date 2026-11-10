# Mobile app (Expo, TypeScript)

React Native client for the language-learning prototype, built with Expo SDK 58 (ADR-007)
and Expo Router. Screens live in `src/app/` (one file per route); other code
(components, hooks, API client) lives elsewhere under `src/`.

## Run on an Android phone (Expo Go)

```powershell
npm install
Copy-Item .env.example .env   # fill in the Supabase URL, publishable key and API base URL
npx expo start
```

Scan the QR code with Expo Go. The phone and laptop must be on the same
network, and `EXPO_PUBLIC_API_BASE_URL` must use the laptop's LAN IP.

## Checks

```powershell
npx tsc --noEmit     # type-check
npx expo-doctor      # dependency and config health
```

Add native packages with `npx expo install <package>` (not `npm install`) so
versions stay compatible with the Expo SDK.

## Environment

Only values prefixed `EXPO_PUBLIC_` are bundled into the app, so **only public
values** belong here: the Supabase URL, the publishable (anon) key and the API
base URL. Secrets and the Supabase service-role key never go in the client.
