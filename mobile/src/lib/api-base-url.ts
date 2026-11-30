/** The value that makes the web build call the API on the server that served the page. */
export const SAME_ORIGIN = "same-origin";

/**
 * The API base URL. With EXPO_PUBLIC_API_BASE_URL=same-origin, a web build uses the address it
 * was loaded from, so one export works on every tunnel link and on the LAN relay (ADR-022).
 * Native apps have no page origin and need a real URL.
 */
export function resolveApiBaseUrl(
  value: string,
  platform: string,
  origin: string | undefined,
): string {
  if (value === SAME_ORIGIN) {
    if (platform !== "web" || !origin) {
      throw new Error(
        "EXPO_PUBLIC_API_BASE_URL=same-origin works only in the web build; set a URL for the phone app.",
      );
    }
    return origin.replace(/\/+$/, "");
  }
  return value.replace(/\/+$/, "");
}
