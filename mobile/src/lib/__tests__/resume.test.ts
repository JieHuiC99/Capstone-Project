jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

import { restore } from "@/lib/resume";

describe("Shadowing and Listening pick up where you left off (13 Dec)", () => {
  test("a saved place is restored inside the list; anything broken starts at the top", () => {
    expect(restore(JSON.stringify({ index: 4, done: [1, 2] }), 10)).toEqual({ index: 4, done: [1, 2] });
    expect(restore(JSON.stringify({ index: 12, done: [] }), 10).index).toBe(2); // the list got shorter
    expect(restore("not json", 10)).toEqual({ index: 0, done: [] });
    expect(restore(null, 10)).toEqual({ index: 0, done: [] });
  });
});
