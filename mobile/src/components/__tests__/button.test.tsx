import Ionicons from "@expo/vector-icons/Ionicons";
import { render, screen } from "@testing-library/react-native";

import { Button } from "../ui";

describe("Button icons", () => {
  // Regression (13 Nov): icon names passed as strings were rendered as bare text in a View,
  // which React Native rejects ("Text strings must be rendered within a <Text> component").
  test("an icon name renders as an icon, not as text", async () => {
    await render(<Button title="Start round 1" icon="play" onPress={() => undefined} />);
    expect(screen.getByText("Start round 1")).toBeTruthy();
    expect(screen.queryByText("play")).toBeNull();
  });

  test("an icon element is still accepted", async () => {
    await render(<Button title="Import" icon={<Ionicons name="add" size={18} />} onPress={() => undefined} />);
    expect(screen.getByText("Import")).toBeTruthy();
  });
});
