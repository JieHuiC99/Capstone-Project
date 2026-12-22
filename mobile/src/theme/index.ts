/**
 * Design tokens. The Lotl palette (ADR-012, docs/brand/README.md) replaces ADR-009's first palette; the
 * motion kit and type scale are unchanged. Pink, coral and teal are surfaces and decoration only:
 * text uses ink, muted, rose or roseDeep, so every text pair stays at WCAG AA (4.5:1). The pairs
 * are checked by src/theme/__tests__/contrast.test.ts.
 */
import { Platform, type TextStyle, type ViewStyle } from "react-native";

export const palette = {
  // Lotl brand colours
  lotlPink: "#F7B6C8", // surfaces and decoration only (1.7:1 on white)
  lotlCream: "#FFE9EF",
  lotlCoral: "#FF8FA3", // decoration only (2.2:1 on white)
  lotlTeal: "#2EC4B6", // the speech-bubble badge and the listening state; ink text on it 7.9:1
  lotlOutline: "#8C4A5A", // 6.5:1 on white, 5.6:1 on cream

  ink: "#2A1520", // text: 17.1:1 on white
  inkSoft: "#4A2F3B",
  muted: "#6B4F5C", // secondary text: 7.3:1 on white, 6.3:1 on cream
  line: "#F2DCE3",
  paper: "#FFFFFF",
  wash: "#FFF7F9",
  rose: "#B83A62", // primary: white text 5.5:1; as text on the wash 5.2:1
  roseDeep: "#9E2F55", // text on roseSoft: 6.1:1
  roseSoft: "#FFE9EF",
  blush: "#F7B6C8",
  turquoise: "#2EC4B6",
  turquoiseDeep: "#0E7C72", // teal for text/icons: 5.1:1 on white, 4.5:1 on turquoiseSoft
  turquoiseSoft: "#DDF7F4",
  turquoiseLight: "#7FE3DC",
  sun: "#FFC857", // streak flame
  sunSoft: "#FFF3D6",
  amber: "#F2A93B",
  danger: "#B42318", // a true red, so errors never look like the brand pink: white text 6.6:1
  dangerSoft: "#FEF0EE",
  dangerLine: "#F4C7C0",
  success: "#127A5A",
  successSoft: "#E3F6EE",
  warn: "#A85C08",
  warnSoft: "#FFF4E6",
  warnLine: "#F3D7AE",
  // The tab bar (ADR-028): a deep rose gradient; inactive labels in barInk (>= 4.57:1 across it).
  barStart: "#A8325A",
  barEnd: "#B83A62",
  barInk: "#FFE3EC",
  // The laptop page canvas under the top bar (ADR-028): a neutral, faintly warm grey.
  canvas: "#F6F4F7",
};

/** Backwards-compatible names used across the app (src/components/ui.tsx re-exports these). */
export const colors = {
  background: palette.wash,
  surface: palette.paper,
  text: palette.ink,
  muted: palette.muted,
  border: palette.line,
  primary: palette.rose,
  primaryText: "#FFFFFF",
  danger: palette.danger,
  selected: palette.roseSoft,
  accent: palette.turquoise,
  accentText: palette.turquoiseDeep,
  accentSoft: palette.turquoiseSoft,
  success: palette.success,
  successSoft: palette.successSoft,
  dangerSoft: palette.dangerSoft,
};

export const gradients = {
  wash: [palette.wash, "#FFF0F4", "#F0FAF8"] as const,
  primary: [palette.rose, "#C9466F"] as const, // white text >= 4.58:1 across the gradient
  hero: [palette.lotlCoral, palette.lotlPink, palette.lotlCream] as const,
  accent: [palette.turquoise, palette.turquoiseLight] as const,
  /** The pink glow at the top of phone screens (ADR-028); ink text stays >= 9:1 on it. */
  top: ["#F4A6BE", "#FAD0DD", "rgba(255,247,249,0)"] as const,
  /** The floating tab bar. */
  bar: [palette.barStart, palette.barEnd] as const,
  /** A soft pink fade behind the tab bar, so content glides under it. */
  bottom: ["rgba(255,247,249,0)", "rgba(250,208,221,0.85)"] as const,
};

export const radius = { card: 22, panel: 26, field: 14, chip: 12, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };

/**
 * Urbanist (Google Fonts, OFL; ADR-028): a geometric sans for a calm, modern dashboard look. Its
 * weights are separate font files: pick the family, not fontWeight (Android).
 */
export const fonts = {
  regular: "Urbanist_400Regular",
  medium: "Urbanist_500Medium",
  semibold: "Urbanist_600SemiBold",
  bold: "Urbanist_700Bold",
  black: "Urbanist_800ExtraBold",
  /** The Lotl wordmark only. Swap in the custom Lotl font here once it exists (load it in app/_layout). */
  brand: "Urbanist_800ExtraBold",
};

export const type = {
  // Urbanist runs a little small and light: sizes are one step up from the Figtree scale, and
  // large headings use bold with tight tracking, as in a modern dashboard.
  mega: { fontFamily: fonts.bold, fontSize: 38, lineHeight: 44, letterSpacing: -1.1, color: palette.ink },
  h1: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.7, color: palette.ink },
  h2: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.3, color: palette.ink },
  h3: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, letterSpacing: -0.1, color: palette.ink },
  body: { fontFamily: fonts.medium, fontSize: 15.5, lineHeight: 23, color: palette.muted },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 23, color: palette.ink },
  eyebrow: {
    fontFamily: fonts.black,
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: palette.rose,
  },
  micro: { fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: palette.muted },
  button: { fontFamily: fonts.bold, fontSize: 16, letterSpacing: 0.1 },
} satisfies Record<string, TextStyle>;

function shadow(y: number, blur: number, opacity: number, color = "#5A1F38"): ViewStyle {
  return Platform.select<ViewStyle>({
    web: { boxShadow: `0 ${y}px ${blur}px rgba(90,31,56,${opacity})` } as ViewStyle,
    default: {
      shadowColor: color,
      shadowOffset: { width: 0, height: y },
      shadowOpacity: opacity * 2,
      shadowRadius: blur / 2,
      elevation: Math.round(y / 2),
    },
  }) as ViewStyle;
}

export const shadows = {
  // Wide, faint shadows: cards float on the wash instead of sitting on it (ADR-028).
  card: shadow(10, 30, 0.06),
  lift: shadow(16, 40, 0.11),
  /** KenaScam's chunky offset block, for highlight cards. */
  stamp: Platform.select<ViewStyle>({
    web: { boxShadow: `4px 4px 0 0 ${palette.ink}` } as ViewStyle,
    default: {
      shadowColor: palette.ink,
      shadowOffset: { width: 4, height: 4 },
      shadowOpacity: 1,
      shadowRadius: 0,
      elevation: 5,
    },
  }) as ViewStyle,
};

/** Content never stretches wider than this on tablets and the web (Phase E). */
export const MAX_CONTENT_WIDTH = 680;
