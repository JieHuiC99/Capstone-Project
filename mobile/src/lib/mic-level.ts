/**
 * Microphone loudness for the record button (5 Dec feedback: the mic should show that the
 * device hears the voice). Pure functions, so they are unit-tested.
 */

/** Below this the room is treated as silent; at LOUD_DB a normal speaking voice fills the meter. */
export const QUIET_DB = -55;
export const LOUD_DB = -15;
/** A level under this counts as "nothing heard" for the can't-hear-you hint. */
export const HEARD_LEVEL = 0.12;

/** dBFS (0 = full scale, negative below) to 0..1. Missing values read as silence. */
export function levelFromDb(db: number | undefined | null): number {
  if (db === undefined || db === null || Number.isNaN(db)) return 0;
  return Math.min(1, Math.max(0, (db - QUIET_DB) / (LOUD_DB - QUIET_DB)));
}

/** Root-mean-square of a block of samples (-1..1) as dBFS. */
export function rmsDb(samples: ArrayLike<number>): number {
  if (!samples.length) return -Infinity;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return 10 * Math.log10(sum / samples.length);
}

export const levelFromSamples = (samples: ArrayLike<number>) => levelFromDb(rmsDb(samples));

/** Rises at once with the voice and falls back gently, so the meter does not flicker. */
export function smoothLevel(previous: number, next: number): number {
  return next >= previous ? next : previous * 0.6 + next * 0.4;
}
