# ADR-009: An animated purple–turquoise design system

- **Status:** Accepted by the developer on 2026-11-11 (plan approved). Supervisor review pending.
  **Palette and mascot superseded by ADR-012 (Lotl, 12 Nov);** the motion kit still applies.
- **Date:** 2026-11-11
- **Deciders:** Developer
- **Related requirements:** NFR-USAB-01 (SUS), FR-UI-01..04, FR-CONT-02, NFR-COMPAT-01; NFR-COST-01

## Context

The first prototype used a plain blue/grey style with no motion. The developer asked for:
- a more engaging, animated interface in purple and light turquoise;
- inspiration from two references:
  - **paygap.asia**: Figtree type, soft periwinkle pill buttons, emoji chips, a hand-drawn underline,
    drifting decorative shapes, shimmer loading;
  - the developer's own **KenaScam** UI: paper background with a soft gradient, purple 600 `#6D4AFF`,
    rounded cards, an offset "stamp" shadow on highlights, uppercase eyebrow labels, mascots, and
    fade-up / pop / float / pulse animations that respect reduced motion.

Constraints:
- **Expo Go:** no custom native code.
- **Smart App Control:** nothing new may run natively on the laptop.
- **Accessibility:** text at WCAG AA contrast; motion must stop when the phone's "remove animations"
  setting is on.
- **Web:** mobile-first, with web supported from the same code.

## Decision

1. **Tokens** (`mobile/src/theme/index.ts`):
   - **Colours:**

     | Token | Value | Contrast |
     |---|---|---|
     | ink | `#141A3C` | 16.9:1 on white |
     | muted | `#5A6178` | 6.2:1 |
     | purple | `#6D4AFF` | 5.2:1 with white text |
     | purpleDeep | `#5A38E0` | For text on soft purple, 5.9:1 |
     | turquoise | `#2EC4B6` | Backgrounds behind ink only, 7.8:1 |
     | turquoiseDeep | `#0E7C72` | Turquoise text, 5.1:1 |
     | periwinkle, sun | — | Secondary accents |

     The primary gradient ends at `#7656FF`, so white text stays ≥ 4.6:1. Every pair was checked with the
     WCAG formula on 11 Nov.
   - **Shape:** radii 18 (card), 12 (field) and pill; card, lift and stamp shadows; a max content width of
     680 px.
   - **Type:** Figtree 400–800 (SIL OFL). Japanese text keeps the phone's CJK font.
2. **Motion kit** (`mobile/src/components/motion.tsx`), Reanimated 4, so animations run on the UI thread:

   | Category | Primitives |
   |---|---|
   | Entrances and feedback | `FadeUp` (staggered entrances), `PressableScale` (squish), `CountUp`, `usePop`, `useShake` |
   | Progress | `ProgressRing`, `AnimatedBar`, `GrowIn` (charts) |
   | Decoration and state | `FloatingBlob`, `Shimmer`, `Underline` (drawn stroke), `PulseRing` + `WaveBars` (recording), `TypingDots`, `Confetti` |

   Every primitive reads `useReducedMotion()` and renders its final state immediately when motion is
   reduced; confetti is skipped.
3. **Mascot "Musubi"** (`components/mascot.tsx`, FR-UI-03):
   - an original onigiri drawn in SVG, so no assets and no licence;
   - four moods (wave, think, cheer, sleepy), each with a screen-reader label.
4. **Screens:**
   - UI kit restyled behind the same component names, plus `Card`, `PressCard`, `Chip`, `Eyebrow`,
     `StatTile` and `EmptyState`;
   - custom floating tab bar with a sliding pill;
   - Home goal ring and streak (FR-UI-02);
   - Review card flip, colour-coded ratings and confetti;
   - chat bubbles slide in with typing dots;
   - pulsing record button; score rings; count-up dashboard; kana chart and quiz (FR-CONT-02);
   - first-run walkthrough (FR-UI-04).
5. **New dependencies**, all MIT or OFL, free, and JavaScript or included in Expo Go: `expo-linear-gradient`,
   `@expo-google-fonts/figtree`. Reanimated and react-native-svg were already installed.
6. **Web:** the same screens. Content is centred at ≤ 680 px; the tab bar floats. Checked with the static
   web export.

## Consequences

- **Look and feel:** more engaging; SUS and UAT comments will show whether it helps. Motion is subtle by
  default, and off with reduced motion.
- **Tests:**
  - Jest uses Reanimated's test resolver and `setUpTests()`;
  - new tests cover the reduced-motion behaviour, mascot labels, walkthrough, journey stages and the kana
    quiz builder;
  - existing tests still pass.
- **Performance:** animations run on the UI thread. Lists animate only on entry (`FadeUp`); confetti is 24
  views for 1.5 s once. To be watched on low-end phones during UAT.
- **No change** to the backend stack, the laptop runtime or any security setting.

## Verification

- `tsc` clean; jest 70 passed; backend 319 passed.
- Static web export rendered in the browser pane at 390 px and 800 px (sign-in checked visually, 11 Nov).
  Inner screens are to be checked on the phone with the developer's account.
