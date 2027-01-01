import { freqToMidi, midiToFreq } from './pitch';
import type { Peak } from './spectrum';
import type { Pluck } from './noteTracker';

const TOLERANCE_CENTS = 40;
const LOWEST_MIDI = 40;

const findPeak = (peaks: Peak[], freq: number) =>
  peaks
    .filter((p) => Math.abs(1200 * Math.log2(p.freq / freq)) <= TOLERANCE_CENTS)
    .sort((a, b) => b.amp - a.amp)[0];

/** Is this expected note part of what was just plucked? */
export function notePresent(peaks: Peak[], midi: number, expected: number[]): boolean {
  const freq = midiToFreq(midi);
  const loudest = Math.max(0, ...peaks.map((p) => p.amp));
  const [h1, h2, h3] = [1, 2, 3].map((h) => findPeak(peaks, freq * h));

  // Small microphones barely pick up the fundamental of the bass strings.
  if (!h1) return midi < 52 && !!h2 && !!h3;
  if (!h2 && !h3 && h1.amp < loudest * 0.25) return false;

  // A lower note that was not asked for also produces this frequency as an overtone.
  for (const divisor of [2, 3]) {
    const lower = midi - 12 * Math.log2(divisor);
    if (lower < LOWEST_MIDI - 0.5) continue;
    // Fine if that lower frequency is itself part of a note that was asked for.
    const explained = expected.some((e) => {
      const ratio = freq / divisor / midiToFreq(e);
      return Math.round(ratio) >= 1 && Math.abs(1200 * Math.log2(ratio / Math.round(ratio))) < 50;
    });
    if (explained) continue;
    const sub = findPeak(peaks, freq / divisor);
    if (sub && sub.amp > h1.amp * 0.35) return false;
  }
  return true;
}

export interface Verdict {
  result: 'correct' | 'wrong' | 'unclear';
  /** Expected notes that were not heard. */
  missing: number[];
  /** The single pitch heard, when there was a clear one. */
  heard: number | null;
}

/** The lowest strong new partial that has an overtone, for when the mix has no single pitch. */
function pitchFromPeaks(peaks: Peak[]): number | null {
  const loudest = Math.max(0, ...peaks.map((p) => p.amp));
  const lowest = peaks
    .filter((p) => p.amp >= loudest * 0.4 && findPeak(peaks, p.freq * 2))
    .sort((a, b) => a.freq - b.freq)[0];
  return lowest ? freqToMidi(lowest.freq) : null;
}

/** Share of what the pluck added that belongs to the expected notes. */
function explainedShare(peaks: Peak[], expected: number[]): number {
  let total = 0;
  let explained = 0;
  for (const peak of peaks) {
    total += peak.amp;
    const fits = expected.some((midi) => {
      const ratio = peak.freq / midiToFreq(midi);
      const harmonic = Math.round(ratio);
      return harmonic >= 1 && Math.abs(1200 * Math.log2(ratio / harmonic)) <= TOLERANCE_CENTS;
    });
    if (fits) explained += peak.amp;
  }
  return total ? explained / total : 0;
}

/**
 * Compares one pluck with the note or notes the song expects.
 * `ringing` lists notes heard on the previous pluck: plucking one again adds little new sound.
 */
export function judge(pluck: Pluck, expected: number[], ringing: number[] = []): Verdict {
  const { pitch, peaks } = pluck;
  const missing = expected.filter(
    (midi) =>
      !notePresent(peaks, midi, expected) &&
      !(
        ringing.includes(midi) &&
        explainedShare(peaks, expected) >= 0.7 &&
        notePresent(pluck.all, midi, expected)
      ) &&
      !(expected.length === 1 && pitch !== null && Math.abs(pitch - midi) <= 0.5),
  );
  if (missing.length === 0) return { result: 'correct', missing, heard: pitch };
  const heard = pitch ?? (expected.length === 1 ? pitchFromPeaks(peaks) : null);
  // Without a clear pitch or any expected note, it was probably a knock or a muffled string.
  const unclear = heard === null && missing.length === expected.length;
  return { result: unclear ? 'unclear' : 'wrong', missing, heard };
}

/** Nearest note to a peak, for tests and debugging. */
export const peakMidi = (p: Peak) => Math.round(freqToMidi(p.freq));
