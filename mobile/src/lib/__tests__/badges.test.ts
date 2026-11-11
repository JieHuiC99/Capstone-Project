import { newlyEarned, type Badge } from "../badges";

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(() => Promise.resolve()),
}));

const b = (id: string, earned: boolean): Badge => ({
  id,
  title: id,
  description: "",
  icon: "star-outline",
  progress: earned ? 1 : 0,
  target: 1,
  earned,
});

describe("FR-UI-05 badges", () => {
  test("test_FR_UI_05_only_badges_earned_since_last_visit_are_new", () => {
    const now = [b("first-steps", true), b("on-a-roll", true), b("one-week", false)];
    expect(newlyEarned(now, ["first-steps"]).map((x) => x.id)).toEqual(["on-a-roll"]);
    expect(newlyEarned(now, ["first-steps", "on-a-roll"])).toEqual([]);
  });

  test("test_FR_UI_05_unearned_badges_are_never_celebrated", () => {
    expect(newlyEarned([b("one-week", false)], [])).toEqual([]);
  });
});
