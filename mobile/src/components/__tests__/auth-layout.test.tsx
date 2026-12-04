// FR-AUTH-01 screens, NFR-USAB-01: the sign-in layout tells the story on laptops, stays compact on phones.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { AuthLayout } from "@/components/auth-layout";

let mockWide = false;
jest.mock("@/hooks/use-layout", () => ({
  ...jest.requireActual("@/hooks/use-layout"),
  useLayout: () => ({ wide: mockWide, columns: mockWide ? 3 : 1, width: mockWide ? 1440 : 375 }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe("NFR_USAB_01 auth layout", () => {
  test("laptop: the brand panel lists what Lotl offers next to the form", async () => {
    mockWide = true;
    await render(
      <AuthLayout title="Welcome back">
        <Text>form</Text>
      </AuthLayout>,
    );
    expect(screen.getByText("Talk with Lotl")).toBeTruthy();
    expect(screen.getByText("Walk into the 3D café")).toBeTruthy();
    expect(screen.getByText("form")).toBeTruthy();
    expect(screen.getByLabelText("Lotl")).toBeTruthy(); // the wordmark
  });

  test("phone: a compact hero and the form, with a working back link", async () => {
    mockWide = false;
    const onBack = jest.fn();
    await render(
      <AuthLayout title="Reset your password" onBack={onBack}>
        <Text>form</Text>
      </AuthLayout>,
    );
    expect(screen.queryByText("Talk with Lotl")).toBeNull();
    expect(screen.getByText("Reset your password")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
