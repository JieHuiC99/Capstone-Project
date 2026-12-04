import { act, renderHook } from "@testing-library/react-native";

import { AUTO_SCAN_MS, MAX_FAILURES, useArLoop } from "../use-ar-loop";

const mockDetect = jest.fn();
jest.mock("@/lib/ar", () => ({
  detectFrame: (...args: unknown[]) => mockDetect(...args),
  discardSnapshot: jest.fn(),
  SNAPSHOT_OPTIONS: { quality: 0.5, shutterSound: false, imageType: "jpg" },
}));

const takePictureAsync = jest.fn(() => Promise.resolve({ uri: "file:///frame.jpg" }));
const camera = { current: { takePictureAsync } } as never;
const RESULT = { frame_id: 1, width: 640, height: 480, model: "m", tags: [], timings: {} };

beforeEach(() => {
  jest.clearAllMocks();
  mockDetect.mockResolvedValue(RESULT);
});

const flush = () => act(async () => {});

test("FR-AR-01 tap-to-scan scans once on arrival, then once per tap", async () => {
  const onResult = jest.fn();
  const hook = await renderHook(() => useArLoop(camera, true, onResult, false));
  await flush();
  expect(takePictureAsync).toHaveBeenCalledTimes(1); // auto-scan as soon as the camera is ready
  expect(onResult).toHaveBeenCalledWith(RESULT);
  expect(hook.result.current.scanning).toBe(false);

  await flush();
  expect(takePictureAsync).toHaveBeenCalledTimes(1); // no repeat before the idle interval

  await act(async () => hook.result.current.scan());
  await flush();
  expect(takePictureAsync).toHaveBeenCalledTimes(2);
  hook.unmount();
});

test("FR-AR-01 tap-to-scan sends nothing while the screen is busy", async () => {
  const hook = await renderHook(() => useArLoop(camera, false, jest.fn(), false));
  await flush();
  expect(takePictureAsync).not.toHaveBeenCalled();
  hook.unmount();
});

test("FR-AR-01 tap-to-scan re-scans on its own while idle", async () => {
  jest.useFakeTimers();
  try {
    const hook = await renderHook(() => useArLoop(camera, true, jest.fn(), false));
    await flush();
    expect(takePictureAsync).toHaveBeenCalledTimes(1);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(AUTO_SCAN_MS);
    });
    await flush();
    expect(takePictureAsync).toHaveBeenCalledTimes(2);
    hook.unmount();
  } finally {
    jest.useRealTimers();
  }
});

test("FR-AR-01 tap-to-scan errors stay visible and stop after repeated failures", async () => {
  mockDetect.mockRejectedValue(new Error("Too many scans right now."));
  const hook = await renderHook(() => useArLoop(camera, true, jest.fn(), false));
  await flush();
  expect(hook.result.current.error).toBe("Too many scans right now.");
  for (let i = 0; i < MAX_FAILURES - 1; i++) {
    await act(async () => hook.result.current.scan());
    await flush();
  }
  expect(hook.result.current.stalled).toBe(true);
  hook.unmount();
});

test("FR-AR-01 AR snapshots are JPEG (the web default would be PNG)", async () => {
  const hook = await renderHook(() => useArLoop(camera, true, jest.fn(), false));
  await act(async () => hook.result.current.scan());
  await flush();
  expect(takePictureAsync).toHaveBeenCalledWith(expect.objectContaining({ imageType: "jpg" }));
});

test("FR-AR-01 live mode starts sending frames on its own", async () => {
  jest.useFakeTimers();
  try {
    const hook = await renderHook(() => useArLoop(camera, true, jest.fn()));
    await flush();
    expect(takePictureAsync).toHaveBeenCalledTimes(1);
    hook.unmount();
  } finally {
    jest.useRealTimers();
  }
});
