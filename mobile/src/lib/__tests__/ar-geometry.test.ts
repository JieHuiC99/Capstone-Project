import {
  boxToView,
  coverTransform,
  labelPosition,
  pickPictureSize,
  tagPosition,
  viewPointToImageCrop,
} from "../ar-geometry";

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

describe("FR-AR-01 labels on the box edge", () => {
  const view = { width: 390, height: 845 };
  const label = { width: 170, height: 50 };

  test("test_FR_AR_01_label_sits_just_above_the_box", () => {
    const pos = labelPosition({ left: 100, top: 300, width: 120, height: 80 }, label, view);
    expect(pos).toEqual({ left: 100, top: 300 - 50 - 4 });
  });

  test("test_FR_AR_01_label_moves_inside_when_the_box_touches_the_top", () => {
    expect(labelPosition({ left: 10, top: 20, width: 100, height: 100 }, label, view).top).toBe(24);
  });

  test("test_FR_AR_01_label_never_leaves_the_view", () => {
    const pos = labelPosition({ left: 350, top: 840, width: 30, height: 5 }, label, view);
    expect(pos.left + label.width).toBeLessThanOrEqual(view.width);
    expect(pos.top + label.height).toBeLessThanOrEqual(view.height);
  });
});

describe("FR-AR-04 What's this? crop", () => {
  const image = { width: 480, height: 640 };

  test("test_FR_AR_04_centre_of_the_view_is_the_centre_of_the_snapshot", () => {
    const crop = viewPointToImageCrop({ x: 195, y: 422.5 }, image, { width: 390, height: 845 }, 0.5);
    expect(crop.w).toBeCloseTo(0.5);
    expect(crop.h).toBeCloseTo(0.375); // square: half of the 480-px short side, over 640
    expect(crop.x + crop.w / 2).toBeCloseTo(0.5, 2);
    expect(crop.y + crop.h / 2).toBeCloseTo(0.5, 2);
  });

  test("test_FR_AR_04_tap_maps_through_the_cropped_sides", () => {
    // 845/640 scale crops ~122 px off each side, so view x=0 is snapshot x ~92.
    const crop = viewPointToImageCrop({ x: 0, y: 422.5 }, image, { width: 390, height: 845 }, 0.2);
    const centreX = (crop.x + crop.w / 2) * image.width;
    expect(centreX).toBeCloseTo(121.875 / (845 / 640), 0);
  });

  test("test_FR_AR_04_crop_stays_inside_the_picture_at_the_edges", () => {
    for (const point of [{ x: 0, y: 0 }, { x: 390, y: 845 }, { x: -50, y: 2000 }]) {
      const c = viewPointToImageCrop(point, image, { width: 390, height: 845 });
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w).toBeLessThanOrEqual(1 + 1e-9);
      expect(c.y + c.h).toBeLessThanOrEqual(1 + 1e-9);
    }
  });
});
