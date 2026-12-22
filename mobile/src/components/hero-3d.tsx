import type { ReactNode } from "react";

/**
 * The 3D hero (ADR-028) exists only in the web build (`hero-3d.web.tsx`). On phones it renders
 * nothing and the screen keeps its image mascot: a WebGL scene on every visit would cost battery
 * and RAM (NFR-RES-01).
 */
export type Hero3DProps = { height?: number; children?: ReactNode };

export function Hero3D(_props: Hero3DProps) {
  return null;
}

export const HAS_HERO_3D = false;
