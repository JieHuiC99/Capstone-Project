import { Platform } from "react-native";

import type { Features } from "./features";

/**
 * Whether a feature can be offered here. Camera AR also works in a browser without the server
 * detector, because the browser labels objects itself (ADR-030).
 */
export function offers(features: Features, feature: "ar" | "live_rooms"): boolean {
  if (feature === "ar") return features.ar || (Platform.OS === "web" && features.ar_on_device !== false);
  return features[feature];
}
