// NFR-USAB-01 web layout (4 Dec feedback): phones keep one column; laptops get a sidebar and grids.
import { layoutFor, WIDE_MIN } from "@/hooks/use-layout";

describe("NFR_USAB_01 responsive layout breakpoints", () => {
  test("phones and narrow windows stay single-column with the bottom tab bar", () => {
    expect(layoutFor(375)).toEqual({ wide: false, columns: 1, width: 375 });
    expect(layoutFor(WIDE_MIN - 1).wide).toBe(false);
  });

  test("a tablet-width window gets two columns but no sidebar", () => {
    expect(layoutFor(800)).toMatchObject({ wide: false, columns: 2 });
  });

  test("a laptop window gets the sidebar; columns use the width left after it", () => {
    expect(layoutFor(WIDE_MIN)).toMatchObject({ wide: true, columns: 2 });
    expect(layoutFor(1280)).toMatchObject({ wide: true, columns: 2 }); // 1032 px of content
    expect(layoutFor(1440)).toMatchObject({ wide: true, columns: 3 }); // 1192 px of content
  });
});
