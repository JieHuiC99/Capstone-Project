import { act, renderHook } from "@testing-library/react-native";

import { useArLoop } from "../use-ar-loop";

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

test("FR-AR-01 tap-to-scan sends no frame until Scan, then exactly one per tap", async () => {
  const onResult = jest.fn();
  const hook = await renderHook(() => useArLoop(camera, true, onResult, false));
  await flush();
  expect(takePictureAsync).not.toHaveBeenCalled();

  await act(async () => hook.result.current.scan());
  await flush();
  expect(takePictureAsync).toHaveBeenCalledTimes(1);
  expect(onResult).toHaveBeenCalledWith(RESULT);
  expect(hook.result.current.scanning).toBe(false);

  await flush();
  expect(takePictureAsync).toHaveBeenCalledTimes(1); // no repeat without another tap

  await act(async () => hook.result.current.scan());
  await flush();
  expect(takePictureAsync).toHaveBeenCalledTimes(2);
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
