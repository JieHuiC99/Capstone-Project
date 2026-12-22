import { useWindowDimensions } from "react-native";

/** Width at which the app switches to the laptop layout (top navigation bar, grids; ADR-028). */
export const WIDE_MIN = 1024;
/** Height of the laptop layout's top navigation bar. */
export const TOP_NAV_HEIGHT = 64;
/** Content width limit in the wide layout (the phone column stays at MAX_CONTENT_WIDTH). */
export const WIDE_CONTENT_WIDTH = 1180;

export type Layout = { wide: boolean; columns: 1 | 2 | 3; width: number };

/** Pure helper (tested): the layout for a window width. */
export function layoutFor(width: number): Layout {
  const wide = width >= WIDE_MIN;
  // The page content is centred and capped; 48 px of margin at the sides.
  const content = wide ? Math.min(width - 48, WIDE_CONTENT_WIDTH) : width;
  const columns = content >= 1100 ? 3 : content >= 700 ? 2 : 1;
  return { wide, columns, width };
}

/**
 * Responsive layout (4 Dec web feedback): phones and narrow windows keep the single column and
 * bottom tab bar; laptop browsers get a top navigation bar and multi-column grids.
 */
export function useLayout(): Layout {
  return layoutFor(useWindowDimensions().width);
}
