import { colors, gradients, palette } from "../index";

/** WCAG 2.1 relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const AA = 4.5;
const WHITE = "#FFFFFF";

// Every text colour on every background the app puts it on (ADR-012).
const TEXT_PAIRS: [string, string, string][] = [
  ["ink on paper", palette.ink, palette.paper],
  ["ink on wash", palette.ink, palette.wash],
  ["ink on cream", palette.ink, palette.lotlCream],
  ["ink on pink surface", palette.ink, palette.lotlPink],
  ["ink on teal", palette.ink, palette.lotlTeal],
  ["muted on paper", palette.muted, palette.paper],
  ["muted on wash", palette.muted, palette.wash],
  ["muted on cream", palette.muted, palette.lotlCream],
  ["rose (eyebrow, links) on wash", palette.rose, palette.wash],
  ["rose on cream", palette.rose, palette.lotlCream],
  ["roseDeep on roseSoft", palette.roseDeep, palette.roseSoft],
  ["outline on cream", palette.lotlOutline, palette.lotlCream],
  ["white on rose (primary button)", WHITE, palette.rose],
  ["active tab: roseDeep on its white pill", palette.roseDeep, palette.paper],
  ["inactive tab label on the bar start", palette.barInk, palette.barStart],
  ["inactive tab label on the bar end", palette.barInk, palette.barEnd],
  ["page title (ink) on the top glow", palette.ink, gradients.top[0]],
  ["muted on the laptop canvas", palette.muted, palette.canvas],
  ["rose on the laptop canvas", palette.rose, palette.canvas],
  ["white on the top bar start", WHITE, palette.barStart],
  ["white on the top bar end", WHITE, palette.barEnd],
  ["white on danger", WHITE, palette.danger],
  ["danger on dangerSoft", palette.danger, palette.dangerSoft],
  ["white on success", WHITE, palette.success],
  ["success on successSoft", palette.success, palette.successSoft],
  ["turquoiseDeep on paper", palette.turquoiseDeep, palette.paper],
  ["turquoiseDeep on turquoiseSoft", palette.turquoiseDeep, palette.turquoiseSoft],
  ["warn on warnSoft", palette.warn, palette.warnSoft],
  ["primary text on primary", colors.primaryText, colors.primary],
];

describe("ADR-012 Lotl palette contrast (WCAG 2.1 AA)", () => {
  test.each(TEXT_PAIRS)("test_FR_UI_03_%s is at least 4.5:1", (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(AA);
  });

  test("test_FR_UI_03_white_text_stays_readable_across_the_primary_gradient", () => {
    for (const stop of gradients.primary) expect(contrast(WHITE, stop)).toBeGreaterThanOrEqual(AA);
  });

  test("test_FR_UI_03_brand_pinks_fail_as_text_so_stay_decoration", () => {
    // Documented as decoration only: they would fail as text on white.
    expect(contrast(palette.lotlPink, WHITE)).toBeLessThan(AA);
    expect(contrast(palette.lotlCoral, WHITE)).toBeLessThan(AA);
  });

  test("test_FR_UI_03_known_ratio_sanity_check", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
  });
});
