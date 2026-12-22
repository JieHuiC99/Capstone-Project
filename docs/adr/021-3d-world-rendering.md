# ADR-021: 3D world rendering (Lotl's World)

- **Status:** Proposed (Phase 1 spike; on-phone measurements pending)
- **Update 5 Dec 2026:** the Phase 1 spike (station plaza, `/world-spike`, frame and device
  helpers) was removed to keep the app focused; only the 3D café used by roleplay remains. The
  spike code stays in git history (up to bca914b).
- **Update 10 Dec 2026:** the world comes back as Lotl Street (Phase 4, FR-WORLD-01..05): a
  first-person shopping street built from primitives in the same React Three Fiber stack, with the
  café entered through its door. Signs follow the learner's course (ja, zh, ko, en). The heaviest
  café props (blender, toaster, radio, speaker, box) were removed to keep memory similar. The 2D
  asking-for-directions roleplay is hidden (`Scenario.published`, migration `dialogue/0003`).
- **Date:** 2026-11-27
- **Deciders:** Developer (no separate supervisor sign-off, requirements v0.18)
- **Related requirements:** FR-WORLD-01..07, FR-WORLD-08 (Could), NFR-PERF-06 (drafts, requested
  by the supervisor); NFR-RES-01, NFR-COST-01; ADR-006, ADR-007, ADR-011, ADR-012, ADR-018

## Context

The supervisor asked for "Lotl's World": a low-poly 3D roleplay world explored as Lotl, with a
Japanese town (JLPT N5–N4, evaluated) and a Chinese town (HSK 1–2, demonstrated). It reuses the
existing speech recognition, dialogue model, phone voice, grammar feedback, roleplay FSMs and FSRS.

Constraints:
- **Expo Go, SDK 58 (ADR-007):** no custom native modules, so the renderer must be included in
  Expo Go. Hermes has no WebAssembly, so no WASM physics engine.
- **RAM (ADR-018):** the 3D scene renders on the phone, but the laptop's Metro bundler serves
  the app. The world may add at most 300 MB at rest on the laptop.
- **Cost:** free and open-source code and assets only (CC0 art).
- **Web build:** the static web export is used on the laptop (ADR-020), so the route must at
  least bundle for web.

Evidence (27 Nov, Phase 1 spike):
- Expo SDK 58 GLView docs: `expo-gl ~58.0.4` is included in Expo Go on Android, iOS and web.
  The context resembles WebGL2. There are no compressed textures (`compressedTexImage2D` is not
  implemented) and no remote JS debugging, and `gl.getError` logging is slow.
- npm: `@react-three/fiber@9.8.2` peers are react `>=19 <19.4` (app: 19.3.0), react-native
  `>=0.78` (0.88.1), expo-gl, expo-asset and expo-file-system. Its `react-native` entry wraps
  `GLView` and polyfills asset loading through expo-asset. The "v10 `@react-three/native`"
  package named in some search results does not exist on npm.
- The spike (`mobile/src/app/world-spike.tsx`, `mobile/src/world/`) is the station plaza (駅前):
  - built from primitives and flat colours, with no textures or asset files;
  - instanced trees, flower beds and lamps;
  - a primitive placeholder Lotl in brand colours;
  - 8 tappable word objects.
- It type-checks, the app tests pass (192), and it bundles for Android (Hermes) and for web.
- On web (laptop browser) it renders in **37 draw calls and 3.3k triangles**, and a tap on the
  ticket machine shows 切符 / きっぷ / ticket.
- Bundle: three and R3F are about 2.5 M of 10.7 M source characters (about 23 %) in the
  Android export. The Hermes bundle is 5.9 MB, and the dev bundle grows from 11.4 to 15.2 MB.
- Laptop RAM, A/B with Metro only, the same Android dev bundle request, Ollama idle, no phone
  (`eval/results/ram_profile.csv`, scenarios `world_metro_no3d` / `world_metro_3d`):

  | | Without the 3D route | With it | Difference |
  |---|---|---|---|
  | Metro + Node private memory | 2,868 MB | 3,136 MB | **+268 MB** |
  | OS free memory | 1,576 MB | 1,344 MB | −232 MB |

  This is one run each, so treat it as indicative. It is inside the 300 MB budget, with little
  room to spare.

## Options considered

| Option | Advantages | Disadvantages |
|---|---|---|
| A. expo-gl + three + @react-three/fiber | In Expo Go; declarative React scenes; instancing and raycast picking built in; MIT; the same code renders on web | +~270 MB in Metro; adds ~23 % of the bundled source; R3F on native has fewer community helpers (no drei) |
| B. expo-gl + three, imperative (expo-three style) | Slightly smaller (no R3F); full control of the render loop | Scene, picking and React-state wiring written by hand; expo-three is lightly maintained |
| C. A WebView with three.js | Desktop-browser WebGL; easy web reuse | Extra memory on the phone; the bridge adds latency to tap, voice and quests; harder to keep accessibility and reduce motion consistent |
| D. A 2.5D map (SVG or Skia, no WebGL) | Smallest and simplest; certain 60 fps | Not the requested 3D world; Skia is not in the app today |
| E. Unity/Godot export | A full game engine | Not possible in Expo Go; large native build; outside the fixed stack |

## Decision (proposed)

Adopt **option A**, with these rules:

1. **Packages:** `expo-gl ~58.0.4` (via `npx expo install`), `three@0.187.0`,
   `@react-three/fiber@9.8.2` and `@types/three@0.187.0`, all pinned exactly. No drei and no
   physics engine.
2. **Movement and collision** are pure TypeScript (a walk grid with A* and AABBs), unit-tested
   like `ar-geometry.ts`.
3. **Assets:**
   - CC0 only (Kenney, Quaternius), with licences recorded in `mobile/assets/world/cafe/CREDITS.md`;
   - one GLB per district ≤ 1.5 MB, joined offline, with PNG atlases (no compressed textures);
   - ≤ 8 MB of world assets in total;
   - instanced repeated props;
   - no realtime shadows.
4. **Budgets per district:**
   - ≤ 60 draw calls and ≤ 50k visible triangles;
   - a **Low detail** setting with fewer props, no antialiasing and no fog;
   - **reduce motion** uses a fixed overview camera and stops Lotl's hop.
5. **Web:** the same route bundles and renders on web. If a later feature breaks the web build,
   a `world.web.tsx` 2D fallback is allowed.
6. **Laptop RAM:** if a later phase pushes Metro over the 300 MB budget, the demo serves a
   production `expo export` bundle instead of a dev Metro session (ADR-018 fallback order
   applies first).

## Consequences

- **Performance:**
  - The phone renders the scene. The laptop's cost is the bigger bundle in Metro (+~270 MB) and
    a slower first bundle (94 → 119 s cold, dev mode).
  - NFR-PERF-06 (≥ 30 fps p50; district load ≤ 5 s) still has to be measured on the named
    Android phone, with the overlay in the spike screen.
  - expo-gl renders at the device's native pixel ratio, so the pixel-ratio cap planned in
    Phase 0 is not available. Low detail compensates.
- **Security:** no new network surface. The world uses the existing user-scoped Django API
  through the relay.
- **Ethics and privacy:** no camera, location or new personal data. Quests write FSRS ratings
  tagged `source="world"`.
- **Usability:** reduce motion is respected. Every 3D interaction (tap a word, talk to an NPC)
  opens ordinary React Native panels, so text, contrast and screen-reader labels follow the
  existing components.
- **Cost and maintainability:** MIT/CC0, zero cost. Three more pinned dependencies to keep in
  step with Expo SDK upgrades.

## Verification

- `npx tsc --noEmit`, `npx jest` (frame statistics: `src/world/__tests__/frame-stats.test.ts`).
- `npx expo export --platform android` and `--platform web` both succeed.
- On the named Android phone in Expo Go, `/world-spike`: time to first frame, fps p50 / slow-10 %
  over a 60 s walk, in full and low detail, plus laptop RAM under `demo.ps1 -Profile world` with
  `scripts/ram-report.ps1`. Pending: needs the phone.
- Accept the ADR when those meet NFR-PERF-06 and the RAM budget. Otherwise revisit options B or D.

## References

- Expo SDK 58 GLView: https://docs.expo.dev/versions/v58.0.0/sdk/gl-view/
- React Three Fiber installation: https://r3f.docs.pmnd.rs/getting-started/installation
- React Three Fiber v9 migration guide: https://r3f.docs.pmnd.rs/tutorials/v9-migration-guide
- ADR-018 (RAM budget), ADR-012 (brand), ADR-006 (Smart App Control)
