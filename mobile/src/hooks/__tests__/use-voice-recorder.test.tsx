import { act, renderHook } from "@testing-library/react-native";

import { MAX_SECONDS, STOP_TIMEOUT_MS, useVoiceRecorder } from "../use-voice-recorder";

const mockRecorder = {
  uri: null as string | null,
  prepareToRecordAsync: jest.fn(),
  record: jest.fn(),
  stop: jest.fn(),
  getStatus: jest.fn(() => ({ url: null as string | null })),
};

jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  requestRecordingPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  useAudioRecorder: () => mockRecorder,
}));

const { requestRecordingPermissionsAsync } = jest.requireMock("expo-audio");

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  mockRecorder.uri = null;
  mockRecorder.prepareToRecordAsync.mockResolvedValue(undefined);
  mockRecorder.stop.mockImplementation(async () => {
    mockRecorder.uri = "file:///take.m4a";
  });
  mockRecorder.getStatus.mockReturnValue({ url: null });
});

afterEach(() => jest.useRealTimers());

async function setup() {
  const onTake = jest.fn(() => Promise.resolve());
  const hook = await renderHook(() => useVoiceRecorder(onTake));
  return { onTake, hook };
}

describe("FR-VOICE-01 mockRecorder hook", () => {
  test("test_FR_VOICE_01_tap_to_start_and_stop_hands_over_the_file", async () => {
    const { onTake, hook } = await setup();

    await act(() => hook.result.current.toggle());
    expect(hook.result.current.isRecording).toBe(true);
    expect(mockRecorder.record).toHaveBeenCalledWith(); // no forDuration: the hook stops itself

    await act(() => hook.result.current.toggle());
    expect(onTake).toHaveBeenCalledWith(expect.objectContaining({ uri: "file:///take.m4a" }));
    expect(hook.result.current.phase).toBe("idle");
    expect(hook.result.current.error).toBeNull();
  });

  test("test_FR_VOICE_01_stop_that_throws_still_uses_the_file_or_says_so", async () => {
    mockRecorder.stop.mockRejectedValue(new Error("not recording"));
    const { onTake, hook } = await setup();

    await act(() => hook.result.current.toggle());
    await act(() => hook.result.current.toggle());

    expect(onTake).not.toHaveBeenCalled();
    expect(hook.result.current.error).toBe("Nothing was recorded. Please try again.");
    expect(hook.result.current.phase).toBe("idle");
  });

  test("test_FR_VOICE_01_stop_that_never_returns_times_out", async () => {
    jest.useFakeTimers();
    mockRecorder.stop.mockReturnValue(new Promise(() => undefined)); // hangs forever
    const { onTake, hook } = await setup();

    await act(() => hook.result.current.toggle());
    let stopping: Promise<void> | undefined;
    await act(async () => {
      stopping = hook.result.current.toggle();
    });
    expect(hook.result.current.phase).toBe("stopping");
    await act(async () => {
      jest.advanceTimersByTime(STOP_TIMEOUT_MS + 10);
      await stopping;
    });

    expect(onTake).not.toHaveBeenCalled();
    expect(hook.result.current.error).toBe("The recording couldn't be stopped. Please try again.");
    expect(hook.result.current.phase).toBe("idle");
  });

  test("test_FR_VOICE_01_empty_uri_falls_back_to_the_status_url", async () => {
    mockRecorder.stop.mockResolvedValue(undefined);
    mockRecorder.getStatus.mockReturnValue({ url: "file:///status.m4a" });
    const { onTake, hook } = await setup();

    await act(() => hook.result.current.toggle());
    await act(() => hook.result.current.toggle());

    expect(onTake).toHaveBeenCalledWith(expect.objectContaining({ uri: "file:///status.m4a" }));
  });

  test("test_FR_VOICE_01_stops_itself_at_the_time_limit", async () => {
    jest.useFakeTimers();
    const { onTake, hook } = await setup();

    await act(() => hook.result.current.toggle());
    await act(async () => {
      jest.advanceTimersByTime(MAX_SECONDS * 1000 + 300);
    });
    await act(async () => undefined); // let the stop and hand-over settle

    expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
    expect(onTake).toHaveBeenCalledTimes(1);
    expect(hook.result.current.phase).toBe("idle");
  });

  test("test_FR_VOICE_01_taps_while_stopping_are_ignored", async () => {
    let release: () => void = () => undefined;
    mockRecorder.stop.mockReturnValue(
      new Promise<void>((resolve) => {
        release = () => {
          mockRecorder.uri = "file:///take.m4a";
          resolve();
        };
      }),
    );
    const { onTake, hook } = await setup();

    await act(() => hook.result.current.toggle());
    let first: Promise<void> | undefined;
    await act(async () => {
      first = hook.result.current.toggle();
    });
    await act(() => hook.result.current.toggle()); // extra tap while stopping
    await act(async () => {
      release();
      await first;
    });

    expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
    expect(mockRecorder.prepareToRecordAsync).toHaveBeenCalledTimes(1);
    expect(onTake).toHaveBeenCalledTimes(1);
  });

  test("test_FR_VOICE_01_no_microphone_permission_is_explained", async () => {
    requestRecordingPermissionsAsync.mockResolvedValueOnce({ granted: false });
    const { hook } = await setup();

    await act(() => hook.result.current.toggle());

    expect(hook.result.current.error).toMatch(/Microphone permission/);
    expect(hook.result.current.phase).toBe("idle");
    expect(mockRecorder.record).not.toHaveBeenCalled();
  });

  test("test_FR_VOICE_01_microphone_failing_to_start_is_shown", async () => {
    mockRecorder.prepareToRecordAsync.mockRejectedValue(new Error("busy"));
    const { hook } = await setup();

    await act(() => hook.result.current.toggle());

    expect(hook.result.current.error).toBe("The microphone could not be started. Please try again.");
    expect(hook.result.current.phase).toBe("idle");
  });
});

describe("FR-VOICE-01 upload URI", () => {
  test("test_FR_VOICE_01_bare_android_path_gets_a_file_scheme", () => {
    const { fileUri } = jest.requireActual("../use-voice-recorder");
    expect(fileUri("/data/user/0/host.exp.exponent/cache/rec.m4a")).toBe(
      "file:///data/user/0/host.exp.exponent/cache/rec.m4a",
    );
    expect(fileUri("file:///x.m4a")).toBe("file:///x.m4a");
  });
});
