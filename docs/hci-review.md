# HCI review of the web and laptop layout (4 Dec 2026)

- **Why:** feedback on the hosted demo said the web version looked like a phone app stretched onto
  a laptop: one 680 px column, a floating bottom tab bar, Learn as a 12-row list and Progress as 13
  stacked cards. The camera in AR was squeezed above a solid panel.
- **Method:** a heuristic walkthrough of Home, Learn, Progress, Review and AR at 1440x900 and
  375x812 against Nielsen's 10 usability heuristics and the WCAG 2.2 checks below. This is an
  expert review, not user evidence; the SUS questionnaire and UAT tasks (NFR-USAB-01) are what
  evaluate it.
- **Rule kept:** the phone layout is unchanged. Every change below applies only when the window is
  at least 1024 px wide (`useLayout()` in `mobile/src/hooks/use-layout.ts`), except where stated.

## Changes, by heuristic

| Heuristic / guideline | Before | After |
|---|---|---|
| H4 Consistency and standards (platform conventions) | Phone bottom tab bar on a laptop | Left sidebar with logo, the 5 sections, the current level: the convention for desktop web apps |
| H6 Recognition rather than recall | Features such as Camera AR, the 3D café and Live rooms were reached through Learn rows or small chips | Home has an "Explore Lotl" tile grid: each feature has an icon, a one-line promise and a badge (New, AI, 3D, Live). The sidebar rotates a "Try something new" card |
| H8 Aesthetic and minimalist design; Gestalt proximity | Learn: 12 rows in one list | Learn: 4 headed groups (Speak, Read & listen, Explore, Exam) laid out as a grid, each card with an estimated time ("~5 min") |
| H8; progressive disclosure | Progress: 13 cards in one column, explanations always open | Progress: a 2-column dashboard (readiness next to the key figures, charts side by side); badges and "How readiness is calculated" collapse (`accessibilityState.expanded`) |
| Fitts's law | Primary action (cards due) in a narrow column | Due cards and the kana card sit first in a wide "Today" column; tiles are large targets |
| H7 Flexibility and efficiency of use | Review needed mouse clicks for every card | Web shortcuts: Space or Enter shows the answer, 1–4 rate it, "?" lists the keys (listener only while the Review tab is focused; ignored inside text fields) |
| H1 Visibility of system status | Spinner on Progress; AR scans had no feedback but the button text | Progress shows a shimmer skeleton of its layout; AR shows a sweep animation over the camera while a scan or "What's this?" runs |
| Affordance (Norman) | Cards looked the same with or without the pointer on them | Pressable cards, tiles and buttons lift with a stronger shadow and a pointer cursor on hover (web) |
| WCAG 2.4.7 Focus visible | No visible keyboard focus on custom pressables | A 3 px turquoise focus ring on every `PressableScale` (web) |
| WCAG 2.3.3 / reduced motion | Animations already respected the system setting | Unchanged: the new hover lift, sweep and tile animations also respect reduced motion |
| Immersion (all widths) | AR camera above a solid panel; header pushed it down | Camera fills the screen; mode chips float at the top, controls sit in a frosted bottom sheet within thumb reach; the header is transparent |

## Not changed, and why

- **Colours, fonts, the Lotl mascot:** the feedback liked them; contrast had already been checked
  for NFR-ACCESS-01.
- **Phone layout:** UAT participants use the APK on Android phones, so the evaluated layout stays
  as it was tested.
- **Other screens** (chat, roleplay, cert, settings) keep one centred column on the laptop: they
  are reading or conversation screens where a narrow line length is easier to read.
- **No dark mode, no customisable dashboard:** out of scope for the time left; recorded as
  possible future work.

## How it is checked

- App tests: layout breakpoints (`layoutFor`), sidebar versus bottom bar, Learn groups filtered by
  the server's features, the review shortcuts (TC-UI-06 in `test-cases.md`).
- Browser screenshots at 1440x900 and 375x812 (sprint note, week 10).
- Evaluation: SUS and the UAT tasks (NFR-USAB-01) with 10–15 participants; laptop web use is
  outside the UAT protocol, so these changes are supported by the heuristic review only (L-69).
