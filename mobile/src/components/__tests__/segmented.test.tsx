// NFR-USAB-01 phone layout: Progress shows one chunk at a time through a segmented control.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { Text } from "react-native";

import { Segmented } from "@/components/ui";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

function Demo() {
  const [value, setValue] = useState<"a" | "b">("a");
  return (
    <>
      <Segmented
        options={[
          { value: "a", label: "Overview" },
          { value: "b", label: "Memory" },
        ]}
        value={value}
        onChange={setValue}
      />
      <Text>{value === "a" ? "calendar" : "words at risk"}</Text>
    </>
  );
}

describe("NFR_USAB_01 segmented sections", () => {
  test("tabs report the selected one and switch the content", async () => {
    await render(<Demo />);
    expect(screen.getByRole("tab", { name: "Overview" }).props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByText("calendar")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Memory" }));
    expect(screen.getByText("words at risk")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Memory" }).props.accessibilityState).toEqual({ selected: true });
  });
});
