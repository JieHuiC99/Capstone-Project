import { boxToView, coverTransform, pickPictureSize, tagPosition } from "../ar-geometry";

describe("FR-AR-01 tag placement on the camera preview", () => {
  // A 4:3 snapshot (640x480, landscape sensor already rotated upright -> 480x640 portrait).
  const image = { width: 480, height: 640 };

  test("test_FR_AR_01_cover_scale_fills_a_tall_phone_and_crops_the_sides", () => {
    const view = { width: 390, height: 845 }; // about 9:19.5
    const t = coverTransform(image, view);
    expect(t.scale).toBeCloseTo(845 / 640);
    expect(t.offsetY).toBeCloseTo(0);
    expect(t.offsetX).toBeCloseTo((390 - 480 * (845 / 640)) / 2); // negative: cropped
  });

  test("test_FR_AR_01_centre_box_maps_to_the_centre_of_the_preview", () => {
    const view = { width: 390, height: 845 };
    const rect = boxToView([190, 270, 100, 100], image, view)!;
    expect(rect.left + rect.width / 2).toBeCloseTo(195, 0);
    expect(rect.top + rect.height / 2).toBeCloseTo(422.5, 0);
    expect(rect.width).toBeCloseTo(100 * (845 / 640));
  });

  test("test_FR_AR_01_exact_aspect_ratio_has_no_crop", () => {
    const rect = boxToView([0, 0, 480, 640], image, { width: 300, height: 400 })!;
    expect(rect).toEqual({ left: 0, top: 0, width: 300, height: 400 });
  });

  test("test_FR_AR_01_wider_preview_crops_top_and_bottom", () => {
    const view = { width: 600, height: 600 }; // 1:1 view of a 3:4 image
    const t = coverTransform(image, view);
    expect(t.scale).toBeCloseTo(1.25);
    expect(t.offsetX).toBeCloseTo(0);
    expect(t.offsetY).toBeCloseTo(-100);
    const rect = boxToView([0, 0, 480, 40], image, view); // entirely in the cropped top band
    expect(rect).toBeNull();
  });

  test("test_FR_AR_01_box_partly_off_screen_is_clipped", () => {
    const view = { width: 390, height: 845 };
    // 845/640 scale crops about 122 px off each side; this box straddles the left edge.
    const rect = boxToView([60, 300, 120, 60], image, view)!;
    expect(rect.left).toBe(0);
    expect(rect.width).toBeCloseTo(180 * (845 / 640) - 121.875, 1);
    expect(boxToView([0, 300, 60, 60], image, view)).toBeNull(); // wholly in the cropped band
  });

  test("test_FR_AR_01_tag_stays_inside_its_box_and_the_view", () => {
    const view = { width: 390, height: 845 };
    const tag = { width: 150, height: 54 };
    const big = { left: 50, top: 100, width: 300, height: 200 };
    const pos = tagPosition(big, tag, view);
    expect(pos.left).toBeGreaterThanOrEqual(big.left);
    expect(pos.left + tag.width).toBeLessThanOrEqual(big.left + big.width);
    expect(pos.top + tag.height).toBeLessThanOrEqual(big.top + big.height);

    const corner = { left: 370, top: 830, width: 20, height: 15 }; // tiny box at the edge
    const edge = tagPosition(corner, tag, view);
    expect(edge.left + tag.width).toBeLessThanOrEqual(view.width);
    expect(edge.top + tag.height).toBeLessThanOrEqual(view.height);
    expect(edge.left).toBeGreaterThanOrEqual(0);
  });
});

describe("FR-AR-01 snapshot size", () => {
  test("test_FR_AR_01_smallest_size_with_a_long_side_of_640", () => {
    expect(pickPictureSize(["4032x3024", "640x480", "320x240", "1280x720", "junk"])).toBe("640x480");
  });

  test("test_FR_AR_01_falls_back_to_the_largest_when_all_are_small", () => {
    expect(pickPictureSize(["320x240", "176x144"])).toBe("320x240");
    expect(pickPictureSize([])).toBeUndefined();
  });
});
