import type { Box } from "../ar-geometry";
import {
  emptyTracker,
  fps,
  fromMediaPipe,
  fromZoom,
  iou,
  keepDetections,
  shownTracks,
  TRACKER,
  updateTracks,
  zoomRegion,
  type Detection,
  type TrackerState,
} from "../ar-tracker";

const cup = (box: Box, score = 0.8): Detection => ({ label: "cup", score, box });
const run = (frames: Detection[][], start: TrackerState = emptyTracker()) =>
  frames.reduce(updateTracks, start);

describe("FR_AR_01 on-device live labels (ADR-030)", () => {
  test("people, unsure guesses and objects with no course word are never labelled", () => {
    const known = (l: string) => ["cup", "cell phone", "person"].includes(l);
    const kept = keepDetections(
      [
        { label: "person", score: 0.99, box: [0, 0, 50, 100] },
        { label: "cup", score: 0.2, box: [0, 0, 10, 10] },
        { label: "Cell_Phone", score: 0.7, box: [0, 0, 10, 10] },
        { label: "giraffe", score: 0.9, box: [0, 0, 10, 10] },
      ],
      known,
    );
    expect(kept.map((d) => d.label)).toEqual(["cell phone"]);
  });

  test("a label appears only after three frames in a row, so one-off ghosts never show", () => {
    const two = run([[cup([10, 10, 100, 100])], [cup([10, 10, 100, 100])]]);
    expect(shownTracks(two)).toEqual([]);
    expect(shownTracks(run([[cup([10, 10, 100, 100])]], two))).toHaveLength(1);
    // One missed frame (the other pass) is allowed; a longer gap starts it over.
    const c = cup([10, 10, 100, 100]);
    expect(shownTracks(run([[c], [], [c], [], [c]]))).toHaveLength(1);
    expect(shownTracks(run([[c], [c], [], [], [c]]))).toEqual([]);
  });

  test("a new label needs a clear score; a shown one follows its object through weaker frames", () => {
    const weak = cup([0, 0, 100, 100], 0.3);
    expect(shownTracks(run([[weak], [weak], [weak], [weak]]))).toEqual([]);
    const strong = cup([0, 0, 100, 100], 0.6);
    const shown = run([[strong], [strong], [strong], [weak], [weak]]);
    expect(shownTracks(shown)).toHaveLength(1);
  });

  test("a moving object keeps its label and the box is smoothed, not jumping", () => {
    const state = run([[cup([0, 0, 100, 100])], [cup([0, 0, 100, 100])], [cup([0, 0, 100, 100])], [cup([20, 0, 100, 100])]]);
    const [track] = shownTracks(state);
    expect(state.tracks).toHaveLength(1);
    expect(track.id).toBe(1);
    expect(track.box[0]).toBeGreaterThan(0);
    expect(track.box[0]).toBeLessThan(20); // part of the way: steady, not jittery
  });

  test("a label survives a few missed frames, then goes", () => {
    let state = run([[cup([0, 0, 100, 100])], [cup([0, 0, 100, 100])], [cup([0, 0, 100, 100])]]);
    for (let i = 0; i < TRACKER.maxMisses; i++) state = updateTracks(state, []);
    expect(shownTracks(state)).toHaveLength(1);
    state = updateTracks(state, []);
    expect(shownTracks(state)).toEqual([]);
  });

  test("two cups side by side are two labels; a cup never continues a bottle", () => {
    const frame = [cup([0, 0, 50, 50]), cup([200, 0, 50, 50]), { label: "bottle", score: 0.9, box: [0, 0, 50, 50] as Box }];
    const state = run([frame, frame, frame]);
    expect(shownTracks(state).map((t) => t.label).sort()).toEqual(["bottle", "cup", "cup"]);
  });

  test("a crowded view shows only the clearest few", () => {
    const many = Array.from({ length: 12 }, (_, i) => cup([i * 120, 0, 100, 100], 0.5 + i / 40));
    const shown = shownTracks(run([many, many, many]));
    expect(shown).toHaveLength(TRACKER.maxShown);
    expect(shown[0].score).toBeGreaterThanOrEqual(shown[shown.length - 1].score);
  });

  test("helpers: overlap and frames per second", () => {
    expect(iou([0, 0, 10, 10], [0, 0, 10, 10])).toBe(1);
    expect(iou([0, 0, 10, 10], [20, 20, 10, 10])).toBe(0);
    expect(iou([0, 0, 10, 10], [5, 0, 10, 10])).toBeCloseTo(1 / 3);
    expect(fps([0, 100, 200, 300])).toBe(10);
    expect(fps([5])).toBe(0);
  });

  test("MediaPipe results become plain detections; unlabeled boxes are skipped", () => {
    expect(
      fromMediaPipe([
        { categories: [{ categoryName: "cup", score: 0.9 }], boundingBox: { originX: 1, originY: 2, width: 3, height: 4 } },
        { categories: [{ categoryName: "???", score: 0.9 }], boundingBox: { originX: 0, originY: 0, width: 1, height: 1 } },
        { categories: [], boundingBox: { originX: 0, originY: 0, width: 1, height: 1 } },
        { categories: [{ categoryName: "book", score: 0.9 }] },
      ]),
    ).toEqual([{ label: "cup", score: 0.9, box: [1, 2, 3, 4] }]);
  });

  test("the zoom pass looks at the middle and its boxes map back to the full view", () => {
    const region = zoomRegion({ width: 1280, height: 720 });
    expect(region).toEqual({ x: 256, y: 144, width: 768, height: 432 });
    expect(fromZoom([cup([10, 20, 30, 40])], region)[0].box).toEqual([266, 164, 30, 40]);
  });
});
