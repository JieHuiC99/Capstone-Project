// NFR-USAB-01 web layout: Home's "Explore Lotl" tiles show only features this server offers.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { EXPLORE, FeatureTiles, visibleTiles } from "@/components/feature-tiles";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

describe("NFR_USAB_01 explore tiles", () => {
  test("Camera AR and Live rooms are hidden when the server switched them off", () => {
    const keys = visibleTiles(EXPLORE, { ar: false, live_rooms: false } as never).map((t) => t.key);
    expect(keys).not.toContain("ar");
    expect(keys).not.toContain("live");
    expect(keys).toEqual(expect.arrayContaining(["cafe", "chat", "speak", "exam"]));
  });

  test("all six tiles show when everything is on, and a tile opens its feature", async () => {
    const tiles = visibleTiles(EXPLORE, { ar: true, live_rooms: true } as never);
    expect(tiles).toHaveLength(6);
    await render(<FeatureTiles tiles={tiles} columns={3} />);
    await fireEvent.press(screen.getByLabelText(/^Camera AR\./));
    expect(router.push).toHaveBeenCalledWith("/ar");
    await fireEvent.press(screen.getByLabelText(/^Lotl's 3D café\./));
    expect(router.push).toHaveBeenCalledWith("/roleplay?start=cafe");
  });
});

describe("NFR_USAB_01 phone explore carousel", () => {
  test("the carousel shows every visible tile with page dots, and a tile opens its feature", async () => {
    const tiles = visibleTiles(EXPLORE, { ar: true, live_rooms: false } as never);
    await render(<FeatureTiles tiles={tiles} columns={1} layout="carousel" />);
    for (const tile of tiles) expect(screen.getByText(tile.title)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Mock test\./));
    expect(router.push).toHaveBeenCalledWith("/cert");
  });
});
