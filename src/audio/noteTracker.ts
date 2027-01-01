import { detectPitch, freqToMidi, rms } from './pitch';
import { magnitudes, newPeaks, type Peak } from './spectrum';

/** Samples in each frame the tracker is given. */
export const FRAME_SIZE = 8192;
/** Samples at the end of each frame used for single-pitch detection. */
const PITCH_SIZE = 4096;
/** Samples at the end of each frame used to spot the attack of a pluck. */
const ATTACK_SIZE = 1024;
const HISTORY_MS = 120;
const REFRACTORY_MS = 120;
/** Wait after a pluck so the pitch window holds mostly the new note. */
const SETTLE_MS = 90;
/** Wait until the whole frame is after the pluck (8192 samples is 186 ms at 44.1 kHz). */
const REPORT_MS = 200;

/** What one pluck added to the sound. */
export interface Pluck {
  /** Fractional MIDI pitch, or null when there is no single clear one (chords). */
  pitch: number | null;
  peaks: Peak[];
  /** Everything sounding after the pluck, including notes that were already ringing. */
  all: Peak[];
}

/**
 * Turns a stream of overlapping audio frames into one report per pluck.
 * Notes that are only ringing on produce nothing.
 */
export class NoteTracker {
  /** Quietest level treated as a pluck. */
  threshold = 0.01;
  private history: { time: number; level: number; edge: number }[] = [];
  private onsetAt: number | null = null;
  private lastOnset = -Infinity;
  private pitches: number[] = [];
  private previous = new Float32Array(FRAME_SIZE);
  private before = new Float32Array(FRAME_SIZE);

  constructor(private sampleRate: number) {}

  process(frame: Float32Array, timeMs: number): Pluck | null {
    const pluck = this.step(frame, timeMs);
    this.previous.set(frame);
    return pluck;
  }

  private step(frame: Float32Array, timeMs: number): Pluck | null {
    const tail = frame.subarray(frame.length - ATTACK_SIZE);
    const level = rms(tail);
    const edge = edgeLevel(tail);
    this.history = this.history.filter((h) => timeMs - h.time <= HISTORY_MS);

    // A pluck is a sudden rise, either in loudness or in high-frequency "click".
    if (
      this.history.length > 0 &&
      level >= this.threshold &&
      timeMs - this.lastOnset >= REFRACTORY_MS
    ) {
      const quietest = Math.min(...this.history.map((h) => h.level));
      const dullest = Math.min(...this.history.map((h) => h.edge));
      if (level > quietest * 1.8 || (edge > dullest * 2.5 && level > quietest * 1.15)) {
        // Strings plucked slightly apart still count as one, measured from before the first.
        if (this.onsetAt === null) this.before.set(this.previous);
        this.onsetAt = timeMs;
        this.lastOnset = timeMs;
        this.pitches = [];
      }
    }
    this.history.push({ time: timeMs, level, edge });

    if (this.onsetAt === null) return null;
    const age = timeMs - this.onsetAt;
    if (age < SETTLE_MS) return null;

    const freq = detectPitch(frame.subarray(frame.length - PITCH_SIZE), this.sampleRate);
    if (freq !== null) this.pitches.push(freqToMidi(freq));
    if (age < REPORT_MS) return null;

    this.onsetAt = null;
    const after = magnitudes(frame);
    const peaks = newPeaks(after, magnitudes(this.before), this.sampleRate);
    if (!peaks.length) return null;
    const all = newPeaks(after, new Float32Array(after.length), this.sampleRate);
    return { pitch: steadyPitch(this.pitches), peaks, all };
  }
}

/** The median pitch, if most readings agree with it. */
function steadyPitch(pitches: number[]): number | null {
  if (pitches.length < 3) return null;
  const median = [...pitches].sort((a, b) => a - b)[pitches.length >> 1];
  const agreeing = pitches.filter((p) => Math.abs(p - median) <= 0.35).length;
  return agreeing >= pitches.length * 0.7 ? median : null;
}

function edgeLevel(samples: Float32Array): number {
  let sum = 0;
  for (let i = 1; i < samples.length; i++) {
    const d = samples[i] - samples[i - 1];
    sum += d * d;
  }
  return Math.sqrt(sum / (samples.length - 1));
}
