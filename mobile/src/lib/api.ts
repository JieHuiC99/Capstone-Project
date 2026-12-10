import { config } from "./config";
import { createWaker } from "./server-wake";
import { supabase } from "./supabase";

/** Waits for a sleeping hosted server before API calls (ADR-023); a no-op on the laptop. */
export const serverWaker = createWaker({ baseUrl: config.apiBaseUrl });

export type FieldErrors = Record<string, string[]>;

/** An error from the Django API, with any per-field validation messages. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fieldErrors: FieldErrors = {},
    /** The API's machine-readable reason, e.g. "room_ended", when it gave one. */
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiRequestInit = Omit<RequestInit, "headers" | "signal"> & {
  headers?: Record<string, string>;
  /** Override the default timeout, e.g. for calls that wait on the dialogue model. */
  timeoutMs?: number;
};

// A serverless function that has to start first (ADR-031) can take several seconds.
const TIMEOUT_MS = 25_000;
const TIMEOUT_MESSAGE = "The server took too long to answer. Please try again.";

/** Whether a call gave up waiting; the server may still have finished the request. */
export function isTimeout(error: unknown): boolean {
  return error instanceof ApiError && error.status === 0 && error.message === TIMEOUT_MESSAGE;
}

/**
 * Call the Django API with the signed-in user's Supabase access token.
 * Django verifies the token on every request (NFR-SEC-01).
 */
export async function apiFetch<T>(path: string, options: ApiRequestInit = {}): Promise<T> {
  const { timeoutMs = TIMEOUT_MS, ...init } = options;
  await serverWaker.ensureAwake();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${config.apiBaseUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        // JSON bodies are strings; FormData (file uploads) sets its own multipart boundary.
        ...(typeof init.body === "string" ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch (e) {
    // Visible in the Expo terminal; never includes the token.
    console.warn(`[api] ${init.method ?? "GET"} ${path} failed:`, e instanceof Error ? e.message : e);
    if (controller.signal.aborted) {
      throw new ApiError(0, TIMEOUT_MESSAGE);
    }
    // The hosted site (https) needs only an internet connection; the laptop setup needs the LAN.
    const hint = config.apiBaseUrl.startsWith("https")
      ? "Check your internet connection and try again."
      : "Check that the backend is running and the phone is on the same network.";
    throw new ApiError(0, `Cannot reach the server at ${config.apiBaseUrl}. ${hint}`);
  } finally {
    clearTimeout(timer);
  }

  if (response.status < 502 || response.status > 504) serverWaker.markAwake(); // Django answered
  const body: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (response.ok) return body as T;

  if (response.status === 401) {
    // The API rejected the token: clear the local session and return to sign-in.
    await supabase.auth.signOut({ scope: "local" });
  }
  throw toApiError(response.status, body);
}

/** The current access token, for requests made outside apiFetch (e.g. audio playback). */
export async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** A short, human-readable message for any error thrown by the API or auth calls. */
export function errorMessage(error: unknown, fallback = "Something went wrong. Please try again.") {
  if (error instanceof ApiError) {
    const [field, messages] = Object.entries(error.fieldErrors)[0] ?? [];
    return field && messages?.length ? `${field.replace(/_/g, " ")}: ${messages[0]}` : error.message;
  }
  return error instanceof Error ? error.message : fallback;
}

function toApiError(status: number, body: unknown): ApiError {
  if (body && typeof body === "object") {
    if ("detail" in body && typeof body.detail === "string") {
      const code = "code" in body && typeof body.code === "string" ? body.code : undefined;
      return new ApiError(status, body.detail, {}, code);
    }
    // DRF validation errors: { field: ["message", ...] }
    return new ApiError(status, "Please correct the highlighted fields.", body as FieldErrors);
  }
  return new ApiError(status, `Request failed (HTTP ${status}).`);
}
