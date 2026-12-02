// NFR-ACCESS-01 (ADR-023): the banner appears only while a sleeping hosted server wakes.
import { act, render, screen } from "@testing-library/react-native";

import { createWaker } from "@/lib/server-wake";

const mockWaker = createWaker({
  baseUrl: "https://lotl.test",
  fetchImpl: () => new Promise(() => undefined), // never answers: stays waking
  sleep: () => new Promise(() => undefined),
});
// A getter: the factory runs before this file's variables are set (imports are hoisted).
jest.mock("@/lib/api", () => ({
  get serverWaker() {
    return mockWaker;
  },
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { ServerWakeBanner } from "../server-wake-banner";

describe("NFR_ACCESS_01 server wake banner", () => {
  test("hidden while the server is awake, shown while it wakes, hidden again after", async () => {
    await render(<ServerWakeBanner />);
    expect(screen.queryByText(/Waking the server/)).toBeNull();

    jest.useFakeTimers();
    void mockWaker.ensureAwake(); // the health check hangs, as on a sleeping server
    await act(async () => {
      jest.advanceTimersByTime(5_000); // past SLOW_MS
    });
    expect(screen.getByText(/Waking the server/)).toBeTruthy();

    await act(async () => mockWaker.markAwake());
    expect(screen.queryByText(/Waking the server/)).toBeNull();
    jest.useRealTimers();
  });
});
