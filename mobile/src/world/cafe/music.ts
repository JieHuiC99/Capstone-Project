import { useEffect, useState } from "react";
import { Platform } from "react-native";

/**
 * Soft café music (13 Dec), played by the browser itself: a slow electric-piano loop over four
 * jazz chords, made with the Web Audio API, so there is no music file to download or license.
 * It is quiet, gets quieter while anyone speaks, starts only after the learner's first tap or
 * key (browsers require that), and can be muted; the choice is remembered on the device.
 */

const BPM = 66;
const BEAT = 60 / BPM;
const VOLUME = 0.055;
const DUCKED = 0.018; // while Lotl or a customer is speaking

/** Four bars: Fmaj7, Em7, Dm7, Cmaj7 as MIDI notes (bass, then the chord). */
export const PROGRESSION: { bass: number; chord: number[] }[] = [
  { bass: 41, chord: [65, 69, 72, 76] },
  { bass: 40, chord: [64, 67, 71, 74] },
  { bass: 38, chord: [62, 65, 69, 72] },
  { bass: 36, chord: [60, 64, 67, 71] },
];

/** Pure helper (tested): the arpeggio of one bar, as [beat offset, note], eight soft notes. */
export function barNotes(bar: number): [number, number][] {
  const { chord } = PROGRESSION[bar % PROGRESSION.length];
  const up = [0, 1, 2, 3, 2, 1, 3, 2]; // up and back down, so it never sounds mechanical
  return up.map((i, n) => [n * 0.5, chord[(i + bar) % chord.length]]);
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

class CafeMusic {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBar = 0;
  private bar = 0;
  muted = false;

  private setup() {
    const AC = (globalThis as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!AC) return false;
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 2200;
    const echo = ctx.createDelay();
    echo.delayTime.value = BEAT * 0.75;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.25;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    tone.connect(master);
    tone.connect(echo);
    echo.connect(feedback);
    feedback.connect(echo);
    echo.connect(wet);
    wet.connect(master);
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    (this as unknown as { input: AudioNode }).input = tone;
    return true;
  }

  private note(midi: number, at: number, velocity: number, length: number) {
    const ctx = this.ctx!;
    const input = (this as unknown as { input: AudioNode }).input;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(velocity, at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    env.connect(input);
    for (const [ratio, level] of [[1, 1], [2, 0.18], [3, 0.05]] as const) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = hz(midi) * ratio;
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(g);
      g.connect(env);
      osc.start(at);
      osc.stop(at + length + 0.05);
    }
  }

  /** Schedules bars a little ahead of time, so the loop never stutters. */
  private tick = () => {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const speaking = typeof speechSynthesis !== "undefined" && speechSynthesis.speaking;
    const target = this.muted ? 0 : speaking ? DUCKED : VOLUME;
    this.master.gain.setTargetAtTime(target, ctx.currentTime, 0.4);
    while (this.nextBar < ctx.currentTime + 1.5) {
      const start = Math.max(this.nextBar, ctx.currentTime + 0.05);
      const { bass, chord } = PROGRESSION[this.bar % PROGRESSION.length];
      this.note(bass, start, 0.5, BEAT * 3.5);
      this.note(chord[0], start, 0.16, BEAT * 3);
      this.note(chord[2], start, 0.14, BEAT * 3);
      for (const [offset, midi] of barNotes(this.bar)) this.note(midi, start + offset * BEAT, 0.22, BEAT * 1.6);
      this.nextBar = start + BEAT * 4;
      this.bar += 1;
    }
  };

  start() {
    if (!this.ctx && !this.setup()) return;
    void this.ctx!.resume();
    if (this.timer) return;
    this.nextBar = this.ctx!.currentTime + 0.1;
    this.timer = setInterval(this.tick, 250);
    this.tick();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }
}

const KEY = "lotl.cafe.music";

/** The browser's storage for the mute choice (the music only plays on the web). */
const store = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/** Plays the café music while the café is open (web only); returns the mute switch. */
export function useCafeMusic() {
  const [muted, setMuted] = useState(false);
  const [music] = useState(() => (Platform.OS === "web" ? new CafeMusic() : null));

  useEffect(() => {
    if (store()?.getItem(KEY) === "off") setMuted(true);
  }, []);

  useEffect(() => {
    if (!music || typeof window === "undefined") return;
    const begin = () => music.start();
    window.addEventListener("pointerdown", begin, { once: true });
    window.addEventListener("keydown", begin, { once: true });
    return () => {
      window.removeEventListener("pointerdown", begin);
      window.removeEventListener("keydown", begin);
      music.stop();
    };
  }, [music]);

  useEffect(() => {
    if (music) music.muted = muted;
  }, [music, muted]);

  return {
    available: music !== null,
    muted,
    toggle: () => {
      const next = !muted;
      setMuted(next);
      store()?.setItem(KEY, next ? "off" : "on");
      if (!next) music?.start();
    },
  };
}
