import { useWindowDimensions } from "react-native";

/** Width at which the app switches to the laptop layout (left sidebar, grids). */
export const WIDE_MIN = 1024;
/** Sidebar width in the wide layout. */
export const SIDEBAR_WIDTH = 248;
/** Content width limit in the wide layout (the phone column stays at MAX_CONTENT_WIDTH). */
export const WIDE_CONTENT_WIDTH = 1180;

export type Layout = { wide: boolean; columns: 1 | 2 | 3; width: number };

/** Pure helper (tested): the layout for a window width. */
export function layoutFor(width: number): Layout {
  const wide = width >= WIDE_MIN;
  const content = wide ? width - SIDEBAR_WIDTH : width;
  const columns = content >= 1100 ? 3 : content >= 700 ? 2 : 1;
  return { wide, columns, width };
}

/**
 * Responsive layout (4 Dec web feedback): phones and narrow windows keep the single column and
 * bottom tab bar; laptop browsers get a sidebar and multi-column grids.
 */
export function useLayout(): Layout {
  return layoutFor(useWindowDimensions().width);
}
