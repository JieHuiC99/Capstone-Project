// Jest setup: Reanimated 4 test mode (animations jump to their end state).
require("react-native-reanimated").setUpTests();

// AsyncStorage has no native module under Jest; suites that need to inspect it still mock it
// themselves, the rest just get this in-memory one.
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
