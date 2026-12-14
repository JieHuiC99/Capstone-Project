// NFR-USAB-01 web layout: Learn groups activities by skill and hides features the server lacks.
import { render, screen } from "@testing-library/react-native";

import LearnScreen from "@/app/(tabs)/learn";

const mockFeatures: Record<string, boolean> = { ar: false, live_rooms: false };
let mockWide = false;

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/features", () => ({ useFeatures: () => mockFeatures }));
jest.mock("@/providers/profile-provider", () => ({
  useProfile: () => ({ profile: { target_language: "ja" } }),
}));
jest.mock("@/hooks/use-layout", () => ({
  ...jest.requireActual("@/hooks/use-layout"),
  useLayout: () => ({ wide: mockWide, columns: mockWide ? 3 : 1, width: mockWide ? 1440 : 375 }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe("NFR_USAB_01 Learn groups", () => {
  test("phones get jump chips for the groups present only", async () => {
    mockFeatures.ar = false;
    mockWide = false;
    await render(<LearnScreen />);
    for (const label of ["Practise", "Writing", "Exam & tutors"]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: "Explore" })).toBeNull(); // folded into Practise
  });

  test("test_FR_UI_08_shows the skill groups with the main features leading Practise with time estimates; AR and Live rooms off are hidden", async () => {
    await render(<LearnScreen />);
    for (const line of [/^Learn the alphabet and sounds/, /^Plan for the certification/])
      expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByText("Look & label")).toBeNull(); // camera AR
    expect(screen.queryByText("Talk live")).toBeNull(); // live rooms
    // 16 Dec: the two main features lead Practise; no separate "Main features" block.
    expect(screen.queryByText("Main features")).toBeNull();
    for (const title of ["Talk with Lotl", "3D roleplay"])
      expect(screen.getAllByLabelText(new RegExp(`^${title}, about`)).length).toBe(1);
    for (const gone of ["Shadowing", "Listening", "Read & mine"]) expect(screen.queryByText(gone)).toBeNull();
    expect(screen.getAllByLabelText(/, about \d+ minutes\./).length).toBeGreaterThan(3);
  });

  test("Camera AR appears under Explore when the server offers it, also in the wide grid", async () => {
    mockFeatures.ar = true;
    mockWide = true;
    await render(<LearnScreen />);
    expect(screen.getByText(/learn from the world around you/)).toBeTruthy();
    expect(screen.getByLabelText(/^Look & label, about \d+ minutes/)).toBeTruthy();
  });
});
