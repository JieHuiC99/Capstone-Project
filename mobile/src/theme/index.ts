/**
 * Design tokens (ADR-009). Purple + light turquoise on a soft paper wash, after the KenaScam
 * system (purple 600, cards, stamp shadows, eyebrow labels) and paygap.asia (Figtree, periwinkle
 * pills, drawn underline). Turquoise is a background behind ink, never small text on white, so
 * every text pair stays at WCAG AA.
 */
import { Platform, type TextStyle, type ViewStyle } from "react-native";

export const palette = {
  ink: "#141A3C", // text: 16.9:1 on white
  inkSoft: "#2A3157",
  muted: "#5A6178", // secondary text: 6.2:1 on white, 5.9:1 on the wash
  line: "#E6E4F2",
  paper: "#FFFFFF",
  wash: "#FBFAFF",
  purple: "#6D4AFF", // 5.2:1 with white text
  purpleDeep: "#5A38E0", // text on purpleSoft: 5.9:1 (purple itself is only 4.4:1 there)
  purpleSoft: "#EFEBFF",
  periwinkle: "#9B9DEA",
  turquoise: "#2EC4B6",
  turquoiseDeep: "#0E7C72", // turquoise for text/icons: 5.1:1 on white, 4.5:1 on turquoiseSoft
  turquoiseSoft: "#DDF7F4",
  turquoiseLight: "#7FE3DC",
  sun: "#FFC857", // streak flame
  danger: "#C2264B",
  dangerSoft: "#FDECF0",
  success: "#127A5A",
  successSoft: "#E3F6EE",
  warn: "#A85C08",
  warnSoft: "#FFF4E6",
};

/** Backwards-compatible names used across the app (src/components/ui.tsx re-exports these). */
export const colors = {
  background: palette.wash,
  surface: palette.paper,
  text: palette.ink,
  muted: palette.muted,
  border: palette.line,
  primary: palette.purple,
  primaryText: "#FFFFFF",
  danger: palette.danger,
  selected: palette.purpleSoft,
  accent: palette.turquoise,
  accentText: palette.turquoiseDeep,
  accentSoft: palette.turquoiseSoft,
  success: palette.success,
  successSoft: palette.successSoft,
  dangerSoft: palette.dangerSoft,
};

export const gradients = {
  wash: [palette.wash, "#F4F2FF", "#EEFAF8"] as const,
  primary: [palette.purple, "#7656FF"] as const, // white text >= 4.6:1 across the gradient
  hero: [palette.purple, palette.periwinkle, palette.turquoiseLight] as const,
  accent: [palette.turquoise, palette.turquoiseLight] as const,
};

export const radius = { card: 18, panel: 22, field: 12, chip: 10, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };

/** Figtree weights are separate font files: pick the family, not fontWeight (Android). */
export const fonts = {
  regular: "Figtree_400Regular",
  medium: "Figtree_500Medium",
  semibold: "Figtree_600SemiBold",
  bold: "Figtree_700Bold",
  black: "Figtree_800ExtraBold",
};

export const type = {
  mega: { fontFamily: fonts.black, fontSize: 34, lineHeight: 38, letterSpacing: -0.8, color: palette.ink },
  h1: { fontFamily: fonts.black, fontSize: 26, lineHeight: 31, letterSpacing: -0.5, color: palette.ink },
  h2: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 24, letterSpacing: -0.2, color: palette.ink },
  h3: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21, color: palette.ink },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: palette.muted },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22, color: palette.ink },
  eyebrow: {
    fontFamily: fonts.black,
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: palette.purple,
  },
  micro: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 17, color: palette.muted },
  button: { fontFamily: fonts.bold, fontSize: 16, letterSpacing: 0.1 },
} satisfies Record<string, TextStyle>;

function shadow(y: number, blur: number, opacity: number, color = "#2A1F6B"): ViewStyle {
  return Platform.select<ViewStyle>({
    web: { boxShadow: `0 ${y}px ${blur}px rgba(42,31,107,${opacity})` } as ViewStyle,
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
  card: shadow(8, 24, 0.07),
  lift: shadow(14, 34, 0.12),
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
