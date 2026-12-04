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

## Phone layout (second pass, 4 Dec 2026)

After the laptop layout, the phone view was brought into the same visual language with patterns
suited to a small touch screen.

| Heuristic / pattern | Before (phone) | After (phone) |
|---|---|---|
| H8; screen space | A navigation bar saying "Lotl" or the tab name on every tab | A slim in-page header (Lotl logo, page title, streak chip) under the status bar, matching the sidebar's brand row |
| Fitts's law; one dominant action | "Start review" was the 5th card down | A gradient hero card with the greeting, Lotl and a large "Review N cards" button (or "Start a conversation" when nothing is due) |
| H8; chunking | Goal ring and three figure tiles stacked (about 350 px) | One compact row: goal ring plus Goal, This week, Recall, Ready |
| Affordance (peek) | Explore tiles as a 2-column grid of tall cards | A swipeable carousel: the next tile peeks in, page dots show position |
| H6 Recognition rather than recall; H7 efficiency | Learn: one card per row with a description each | 2-column compact tiles (icon, title, time); jump chips (Speak, Read & listen, Explore, Exam) scroll to each group; the full description stays in the screen-reader label |
| Progressive disclosure | Progress: about 13 cards in one scroll | Key figures on top, then Overview, Memory, and Exam & voice segments; the choice is kept while the app is open |
| H1 Visibility of system status (feedback) | No touch feedback | Light haptics on tab change, segment change, tile press and card rating (`expo-haptics`; nothing on the web) |
| Gestalt similarity | Tab bar active pill in flat pink | A soft rose gradient pill, matching the hero card and tiles |

- Touch targets are at least 48 dp (segments 40 dp high inside a 48 dp control; hero button 54 dp).
- Segments use `accessibilityRole="tab"` with the selected state; the carousel keeps one label per tile.

## Sign-in and start screens (4 Dec 2026)

| Heuristic / pattern | Before | After |
|---|---|---|
| First impression; H8 | A small centred column with a 48 px logo on every width | Laptop: a split screen, the brand story (wordmark, Lotl, three promises) on a gradient panel, the form on the right. Phone: a gradient hero with the wordmark and Lotl, the form card rising over it |
| H4 Consistency | Sign-up, reset and code screens were plain forms under a navigation bar | All four auth screens share one layout (`AuthLayout`) with a Back link |
| Fitts's law; H7 | Google below the password button | "Continue with Google" first (one tap), then "or with email"; Enter in the password field signs in |
| Brand recognition | "Lotl" typed in the body font in several places | One `Wordmark` component (sign-in, sidebar, phone header, walkthrough) reading `fonts.brand`, ready for a custom Lotl font |
| Walkthrough | Lotl on a plain wash | Each card puts Lotl on its own coloured stage, with the wordmark at the top |

## Conversation feedback (5 Dec 2026)

From the completion audit (`docs/audit-2026-12.md`): the conversation screen is where learners
should understand their mistakes and know what to do next.

| Heuristic / pattern | Before | After |
|---|---|---|
| H1 Visibility of system status | "No grammar issues found" also when the AI check had failed; cards made from mistakes, simplified replies and out-of-level words were invisible | Rules-only status said plainly; "1 card added"; a "Simplified for N5" tag on replies; out-of-level words marked |
| H9 Recognise, diagnose, recover | A fix and an explanation only | Also a more natural wording, "Say it again" with a score, and a next step in the summary |
| Progressive disclosure; cognitive load | Every finding expanded under every message | One summary line per message ("1 grammar fix · 1 card added"); the newest opens, older ones stay collapsed |
| H6 Recognition rather than recall | Corrections scrolled away | Conversation summary lists fixes, wordings and words met |
| H5 Error prevention | A timed-out send could be sent twice | Each send has an id; a retry returns the saved turn |
| H4 Consistency (web) | `Alert` dialogs did nothing in a browser | One sheet for adding words, reporting and explanations on phone and web |

## Not changed, and why

- **Colours, fonts, the Lotl mascot:** the feedback liked them; contrast had already been checked
  for NFR-ACCESS-01.
- **Phone layout (first pass):** kept unchanged while the laptop layout was built; changed in the
  second pass above, before UAT, so UAT and SUS evaluate the new phone layout.
- **Other screens** (chat, roleplay, cert, settings) keep one centred column on the laptop: they
  are reading or conversation screens where a narrow line length is easier to read.
- **No dark mode, no customisable dashboard:** out of scope for the time left; recorded as
  possible future work.

## How it is checked

- App tests: layout breakpoints (`layoutFor`), sidebar versus bottom bar, Learn groups filtered by
  the server's features, the review shortcuts (TC-UI-06 in `test-cases.md`).
- Browser screenshots at 1440x900 and 375x812 (sprint note, week 10).
- Evaluation: SUS and the UAT tasks (NFR-USAB-01) with 10–15 participants; laptop web use is
  outside the UAT protocol, so the laptop changes are supported by the heuristic review only (L-69); the phone changes are part of what UAT evaluates (TC-UI-07).
