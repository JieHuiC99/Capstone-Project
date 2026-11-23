/**
 * Camera AR geometry (FR-AR-01, ADR-016): where a detection box from the snapshot lands on the
 * live preview, and where its tag goes.
 *
 * CameraView fills its view (Android FILL / iOS aspect-fill), like CSS `object-fit: cover`: the
 * camera image is scaled by max(viewW / imageW, viewH / imageH) and the overflow is cropped
 * equally on both sides. The snapshot is upright (no skipProcessing), so the same transform
 * applies to the boxes the server returns in snapshot pixels. The app is portrait-locked.
 */

export type Size = { width: number; height: number };
export type Rect = { left: number; top: number; width: number; height: number };
/** Server box in snapshot pixels: [x, y, width, height]. */
export type Box = [number, number, number, number];

export function coverTransform(image: Size, view: Size) {
  const scale = Math.max(view.width / image.width, view.height / image.height);
  return {
    scale,
    offsetX: (view.width - image.width * scale) / 2,
    offsetY: (view.height - image.height * scale) / 2,
  };
}

/** The box on the preview, clipped to the visible view (null if it is entirely cropped off). */
export function boxToView(box: Box, image: Size, view: Size): Rect | null {
  const { scale, offsetX, offsetY } = coverTransform(image, view);
  const x1 = Math.max(0, box[0] * scale + offsetX);
  const y1 = Math.max(0, box[1] * scale + offsetY);
  const x2 = Math.min(view.width, (box[0] + box[2]) * scale + offsetX);
  const y2 = Math.min(view.height, (box[1] + box[3]) * scale + offsetY);
  if (x2 <= x1 || y2 <= y1) return null;
  return { left: x1, top: y1, width: x2 - x1, height: y2 - y1 };
}

/**
 * Top-left corner for a tag of `tag` size: centred in the box, then kept inside the box where it
 * fits and always inside the view (so a tag is never drawn off screen).
 */
export function tagPosition(rect: Rect, tag: Size, view: Size): { left: number; top: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  let left = rect.left + (rect.width - tag.width) / 2;
  let top = rect.top + (rect.height - tag.height) / 2;
  left = clamp(left, rect.left, rect.left + rect.width - tag.width);
  top = clamp(top, rect.top, rect.top + rect.height - tag.height);
  return {
    left: clamp(left, 0, view.width - tag.width),
    top: clamp(top, 0, view.height - tag.height),
  };
}

/**
 * The smallest picture size whose long side is at least `minLongSide` (about 640 px is enough for
 * a 416-pixel detector and keeps a quality-0.5 JPEG well under the 500 KB limit). Sizes look like
 * "1920x1080"; unparseable ones are ignored. Falls back to the largest size.
 */
export function pickPictureSize(sizes: string[], minLongSide = 640): string | undefined {
  const parsed = sizes
    .map((s) => {
      const m = /^(\d+)x(\d+)$/.exec(s.trim());
      return m ? { s, long: Math.max(+m[1], +m[2]), area: +m[1] * +m[2] } : null;
    })
    .filter((x): x is { s: string; long: number; area: number } => x !== null)
    .sort((a, b) => a.area - b.area);
  return (parsed.find((p) => p.long >= minLongSide) ?? parsed.at(-1))?.s;
}
