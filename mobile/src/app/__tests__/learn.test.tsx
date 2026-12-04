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
    for (const label of ["Speak", "Read & listen", "Exam"]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: "Explore" })).toBeTruthy(); // Tutors is in Explore
  });

  test("shows the four skill groups with time estimates; AR and Live rooms off are hidden", async () => {
    await render(<LearnScreen />);
    for (const line of [/^Talk, roleplay/, /^Alphabets, reading/, /^Plan for the certification/])
      expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByText("Look & label")).toBeNull(); // camera AR
    expect(screen.queryByText("Talk live")).toBeNull(); // live rooms
    expect(screen.getAllByLabelText(/, about \d+ minutes\./).length).toBeGreaterThan(5);
  });

  test("Camera AR appears under Explore when the server offers it, also in the wide grid", async () => {
    mockFeatures.ar = true;
    mockWide = true;
    await render(<LearnScreen />);
    expect(screen.getByText(/^Learn from the world/)).toBeTruthy();
    expect(screen.getByLabelText(/^Look & label, about \d+ minutes/)).toBeTruthy();
  });
});
