jest.mock("../config", () => ({
  config: { apiBaseUrl: "http://api.test", supabaseUrl: "x", supabasePublishableKey: "x" },
}));
const mockSignOut = jest.fn(async () => ({ error: null }));
jest.mock("../supabase", () => ({
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({ data: { session: { access_token: "tok" } } })),
      signOut: (...args: unknown[]) => mockSignOut(...(args as [])),
    },
  },
}));

import { apiFetch, ApiError, errorMessage } from "../api";
import { describeNextDue } from "../reviews";

const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

function respond(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });
}

beforeEach(() => {
  fetchMock.mockReset();
  mockSignOut.mockClear();
});

describe("API client (NFR-SEC-01, error handling)", () => {
  test("test_NFR_SEC_01_every_request_carries_the_access_token", async () => {
    respond(200, { ok: true });
    await apiFetch("/api/me/");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/me/");
    expect(init.headers.Authorization).toBe("Bearer tok");
  });

  test("test_FR_VOICE_01_multipart_upload_is_not_labelled_json", async () => {
    respond(201, {});
    const form = new FormData();
    form.append("sentence_id", "1");
    await apiFetch("/api/voice/practice/", { method: "POST", body: form });
    expect(fetchMock.mock.calls[0][1].headers["Content-Type"]).toBeUndefined();
  });

  test("test_FR_CHAT_01_json_body_is_labelled_json", async () => {
    respond(201, {});
    await apiFetch("/api/conversations/", { method: "POST", body: JSON.stringify({}) });
    expect(fetchMock.mock.calls[0][1].headers["Content-Type"]).toBe("application/json");
  });

  test("test_NFR_SEC_01_rejected_token_signs_the_app_out", async () => {
    respond(401, { detail: "Invalid or expired token." });
    await expect(apiFetch("/api/me/")).rejects.toMatchObject({ status: 401 });
    expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
  });

  test("test_FR_FSRS_05_unreachable_server_is_status_0", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed"));
    const error = await apiFetch<unknown>("/api/me/").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
  });

  test("test_FR_AUTH_02_field_errors_are_reported_readably", async () => {
    respond(400, { desired_retention: ["Ensure this value is less than or equal to 0.97."] });
    const error = await apiFetch("/api/me/", { method: "PATCH", body: "{}" }).catch((e) => e);
    expect(errorMessage(error)).toBe(
      "desired retention: Ensure this value is less than or equal to 0.97.",
    );
  });

  test("test_FR_CHAT_01_service_detail_message_is_shown", async () => {
    respond(503, { detail: "The conversation partner is not available right now." });
    const error = await apiFetch("/api/x/").catch((e) => e);
    expect(errorMessage(error)).toBe("The conversation partner is not available right now.");
  });
});

describe("FR-FSRS-02 next-due wording", () => {
  const now = Date.UTC(2026, 10, 20, 9, 0);
  test.each([
    [5, "in 5 min"],
    [90, "in 2 h"],
    [60 * 24 * 3, "in 3 days"],
    [60 * 24, "in 1 day"],
  ])("test_FR_FSRS_02_due_in_%s_minutes_reads_%s", (minutes, text) => {
    expect(describeNextDue(new Date(now + minutes * 60_000).toISOString(), now)).toBe(text);
  });
});
