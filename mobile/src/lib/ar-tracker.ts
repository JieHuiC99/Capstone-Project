/**
 * Live camera AR on the device (FR-AR-01, ADR-030): turns each frame's raw detections into steady
 * labels.
 *
 * A detector run on every frame jitters: boxes shake by a few pixels, a cup is missed for one
 * frame, a far-off object flickers in and out. The tracker matches each detection to the box it
 * continues (same object type, overlapping most), smooths the box, shows a track only after it
 * has been seen on a few frames in a row, and keeps it for a few frames after it is lost.
 *
 * Two thresholds (hysteresis): EfficientDet-Lite2 gives low but usually right scores (10-photo
 * check, 10 Dec: right object at >= 0.3 in 4 of 7 photos, at >= 0.5 in 1 of 7), so a new label
 * needs 0.35 on 3 frames in a row, and a shown label stays while its object scores >= 0.25. People are never
 * labelled (busy demo hall, privacy) and only the clearest few objects are shown at once.
 */
import type { Box } from "./ar-geometry";

/** One raw detection from the on-device model, in video pixels. */
export type Detection = { label: string; score: number; box: Box };

export type Track = {
  id: number;
  label: string;
  box: Box; // smoothed, video pixels
  score: number; // smoothed confidence
  hits: number; // frames this object was seen on
  misses: number; // frames in a row it was not seen
};

export type TrackerState = { tracks: Track[]; nextId: number };

export const TRACKER = {
  keepScore: 0.25, // a shown label keeps following its object down to this
  startScore: 0.5, // a new label needs at least this (fewer wrong guesses; Scan finds the rest)
  matchIou: 0.3, // a detection continues a track when they overlap at least this much
  smoothing: 0.45, // weight of the new box (lower = steadier, slower)
  minHits: 3, // frames in a row before a label appears (filters one-off ghosts)
  maxMisses: 8, // frames a label stays after the object is lost (~0.5 s at 15 fps)
  maxShown: 8, // the clearest few labels only, so a crowded view stays readable
  pendingMisses: 1, // a label not yet shown may miss one frame (the zoom pass alternates)
  zoom: 0.6, // every other frame looks at the middle 60 % of the view, enlarged
} as const;

const NEVER_LABELLED = new Set(["person"]);

export const emptyTracker = (): TrackerState => ({ tracks: [], nextId: 1 });

export function normaliseLabel(name: string): string {
  return name.toLowerCase().replace(/_/g, " ").split(/\s+/).filter(Boolean).join(" ");
}

export function iou(a: Box, b: Box): number {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]);
  const y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a[2] * a[3] + b[2] * b[3] - inter;
  return union > 0 ? inter / union : 0;
}

/** Keeps detections worth labelling: confident, not people, and known to the learner's course. */
export function keepDetections(
  detections: Detection[],
  known: (label: string) => boolean,
  minScore: number = TRACKER.keepScore,
): Detection[] {
  return detections
    .map((d) => ({ ...d, label: normaliseLabel(d.label) }))
    .filter((d) => d.score >= minScore && !NEVER_LABELLED.has(d.label) && known(d.label));
}

const blend = (old: number, now: number, w: number) => old + (now - old) * w;

/** One frame: match detections to tracks (greedy, best overlap first), smooth, age, prune. */
export function updateTracks(state: TrackerState, detections: Detection[]): TrackerState {
  const pairs: { t: number; d: number; overlap: number }[] = [];
  state.tracks.forEach((track, t) =>
    detections.forEach((det, d) => {
      if (det.label !== track.label) return;
      const overlap = iou(track.box, det.box);
      if (overlap >= TRACKER.matchIou) pairs.push({ t, d, overlap });
    }),
  );
  pairs.sort((a, b) => b.overlap - a.overlap);
  const trackTaken = new Set<number>();
  const detTaken = new Set<number>();
  const next: Track[] = [];
  for (const { t, d } of pairs) {
    if (trackTaken.has(t) || detTaken.has(d)) continue;
    trackTaken.add(t);
    detTaken.add(d);
    const track = state.tracks[t];
    const det = detections[d];
    const w = TRACKER.smoothing;
    next.push({
      ...track,
      box: [0, 1, 2, 3].map((k) => blend(track.box[k], det.box[k], w)) as Box,
      score: blend(track.score, det.score, w),
      hits: track.hits + 1,
      misses: 0,
    });
  }
  state.tracks.forEach((track, t) => {
    if (trackTaken.has(t)) return;
    // A label not yet shown may miss one frame; a shown one lingers a little longer.
    const allowed = track.hits >= TRACKER.minHits ? TRACKER.maxMisses : TRACKER.pendingMisses;
    if (track.misses + 1 <= allowed) {
      next.push({ ...track, misses: track.misses + 1 });
    }
  });
  let nextId = state.nextId;
  detections.forEach((det, d) => {
    if (detTaken.has(d) || det.score < TRACKER.startScore) return;
    next.push({ id: nextId++, label: det.label, box: det.box, score: det.score, hits: 1, misses: 0 });
  });
  return { tracks: next, nextId };
}

/** Labels to draw now: confirmed tracks, clearest first, at most `maxShown`. */
export function shownTracks(state: TrackerState): Track[] {
  return state.tracks
    .filter((t) => t.hits >= TRACKER.minHits)
    .sort((a, b) => b.score - a.score)
    .slice(0, TRACKER.maxShown);
}

/** Rolling frames-per-second from detection timestamps (ms). */
export function fps(times: number[]): number {
  if (times.length < 2) return 0;
  const span = times[times.length - 1] - times[0];
  return span > 0 ? Math.round(((times.length - 1) * 1000) / span) : 0;
}

/** MediaPipe's detection shape (only the fields used), so this file needs no MediaPipe import. */
export type MediaPipeDetection = {
  categories: { categoryName: string; score: number }[];
  boundingBox?: { originX: number; originY: number; width: number; height: number };
};

/** MediaPipe results → plain detections (best category of each box). */
export function fromMediaPipe(detections: MediaPipeDetection[]): Detection[] {
  const out: Detection[] = [];
  for (const d of detections) {
    const best = d.categories[0];
    const b = d.boundingBox;
    if (!best || !b || best.categoryName === "???") continue;
    out.push({ label: best.categoryName, score: best.score, box: [b.originX, b.originY, b.width, b.height] });
  }
  return out;
}

/**
 * The middle of the view that the zoom pass looks at (video pixels). EfficientDet sees a 448 px
 * picture, so a far cup in a 1280 px frame is tiny; enlarging the middle, where the learner points,
 * raised the right object's score in the 10-photo check (bottle 0.18 -> 0.63, vase 0.39 -> 0.50).
 */
export function zoomRegion(video: { width: number; height: number }, fraction: number = TRACKER.zoom) {
  const width = Math.round(video.width * fraction);
  const height = Math.round(video.height * fraction);
  return { x: Math.round((video.width - width) / 2), y: Math.round((video.height - height) / 2), width, height };
}

/** Zoom-pass detections back in full-view pixels. */
export function fromZoom(detections: Detection[], region: { x: number; y: number }): Detection[] {
  return detections.map((d) => ({ ...d, box: [d.box[0] + region.x, d.box[1] + region.y, d.box[2], d.box[3]] }));
}
