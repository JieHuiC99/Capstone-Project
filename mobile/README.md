# Web app (Expo, TypeScript)

The Lotl web app, built with Expo SDK 58, Expo Router and React Native Web. See the
[main README](../README.md) for the full setup.

| Folder | Content |
|---|---|
| `src/app` | Screens, one file per route |
| `src/components` | Shared interface components |
| `src/hooks`, `src/lib` | Data loading, audio, API client and other logic |
| `src/world` | The 3D street and café |
| `src/theme` | Colours, type and spacing |
| `public` | On-device detection model and other static files |

## Run

```powershell
npm install
Copy-Item .env.example .env   # Supabase URL, publishable key and API address
npx expo start --web
```

Values that start with `EXPO_PUBLIC_` are bundled into the app and visible to users, so only public
values belong in `.env`.

## Check and build

```powershell
npx tsc --noEmit
npm test
npx expo export --platform web
```

Add native packages with `npx expo install <package>` so that their versions match the Expo SDK.
