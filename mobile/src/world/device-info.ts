import { Platform } from "react-native";

/**
 * The device a world measurement was taken on (NFR-PERF-06). Fps depends mostly on the GPU,
 * so every fps or load-time result carries the phone's brand, model, OS version and the GL
 * renderer, read from the device itself rather than typed in. Model names are not personal
 * data and nothing here identifies a person.
 */
export type DeviceInfo = { label: string; os: string; renderer: string };

type AndroidConstants = { Brand?: string; Manufacturer?: string; Model?: string; Release?: string };

export function describeDevice(
  os: string,
  constants: AndroidConstants | undefined,
  osVersion: string | number,
): Omit<DeviceInfo, "renderer"> {
  if (os === "android" && constants) {
    const brand = constants.Brand || constants.Manufacturer || "Android";
    const model = constants.Model || "unknown model";
    const label = model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand} ${model}`;
    return { label, os: `Android ${constants.Release ?? osVersion}` };
  }
  if (os === "web") return { label: "Web browser", os: "Web" };
  return { label: os, os: `${os} ${osVersion}` };
}

export function currentDevice(): Omit<DeviceInfo, "renderer"> {
  const constants =
    Platform.OS === "android" ? (Platform.constants as unknown as AndroidConstants) : undefined;
  return describeDevice(Platform.OS, constants, Platform.Version);
}

/** The GL renderer string (the GPU name on most Android phones); "unknown" if unavailable. */
export function glRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const value = gl.getParameter(gl.RENDERER);
    return typeof value === "string" && value ? value : "unknown";
  } catch {
    return "unknown";
  }
}
