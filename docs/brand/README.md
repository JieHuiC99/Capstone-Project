# Lotl brand guide

## Name and idea
**Lotl** (short for axolotl). Axolotls regrow lost limbs; Lotl brings words back just before you
forget them, because FSRS schedules each review at the point of forgetting. The mascot is a
pastel-pink baby axolotl, also called Lotl, wearing a teal speech-bubble badge for conversation.

**Tagline:** *Talk more. Forget less.* "Talk more" is the conversation and voice practice; "forget
less" is the spaced revision. (Changed 14 Dec 2026 from "Speak it. Keep it."; ADR-012 records the original.)

The app teaches several languages, so the brand stays language-neutral: no flags, scripts or
exam names in the logo, name or tagline.

## Palette
Tokens live in `mobile/src/theme/index.ts`. Components never hard-code hex values.

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `lotlPink` | `#F7B6C8` | Surfaces, blobs, decoration | 1.7:1 on white: **never text** |
| `lotlCream` | `#FFE9EF` | Soft backgrounds, selected chips, icon background | n/a (background) |
| `lotlCoral` | `#FF8FA3` | Gradients, decoration | 2.2:1: **never text** |
| `lotlTeal` | `#2EC4B6` | Accent: the speech-bubble badge, the listening state | 2.2:1: background only, with ink text on it |
| `lotlOutline` | `#8C4A5A` | Outlines, secondary headings | 6.5:1 on white, 5.6:1 on cream |
| `rose` (primary) | `#B83A62` | Buttons, links, active tab | white text on it 5.5:1 |
| `roseDeep` | `#9E2F55` | Text on cream or pink surfaces | 6.1:1 on cream |

Body text uses `ink` (dark plum) or `muted`. Every text pair is checked against WCAG 2.1 AA
(4.5:1) by `mobile/src/theme/__tests__/contrast.test.ts`, so a palette change that breaks
contrast fails the tests.

## Mascot
The poses are in `docs/brand/mascot/` as `lotl-<emotion>.png` (512 px, transparent); `lotl-base.png`
is the calm wave used for the app icon. `node scripts/lotl-assets.mjs` makes the app copies
(`mobile/assets/lotl/`, 320 px), and `node scripts/lotl-icons.mjs` makes the icon, splash and
favicon, plus the web-app icons in `mobile/public/` (with `manifest.webmanifest`; the page
title and theme colour are set in `mobile/src/app/+html.tsx`). The poses were generated with an image-generation tool from the developer's own
character brief, then cut out and named by script.

| Emotion | When it appears |
|---|---|
| `happy` | Welcome, sign-in, onboarding, Home greeting, Progress header |
| `excited` | Session complete, new badge, lesson done, mock test passed |
| `listening` | Recording your voice (teal pulse) |
| `thinking` | Waiting for the AI, speech recognition or a page to load |
| `proud` | A correct answer; a run of Good/Easy ratings |
| `encouraging` | Grammar feedback with corrections |
| `oops` | A wrong answer |
| `confused` | Speech not understood; page not found |
| `sleepy` | Nothing due for review |
| `sad`, then `happy` | Coming back after missed days: welcoming, never guilt-tripping |

**Not drawn yet:** *speaking* (while a reply is read aloud) and *studying* (review header). Those
states show no mascot. To add one, drop `lotl-speaking.png` or `lotl-studying.png` into
`docs/brand/mascot/` and add it to the emotion list in `mobile/src/components/lotl.tsx`.

**Rules:**
- **Where:** only in the states above. Never on every screen, and never over content, buttons or
  chat text.
- **Speech-bubble text:** 8 words or fewer, kept in `mobile/src/lib/lotl-lines.ts` so other
  interface languages can be added later.
- **Accessibility:** every image has a label ("Lotl the axolotl, listening"). Where the text next
  to it already says the same thing, it is marked decorative instead.
- **Motion:** a gentle bob, plus a pulse while listening. Both stop when the phone's
  reduce-motion setting is on.
