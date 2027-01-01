const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export const midiToFreq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export const freqToMidi = (freq: number) => 69 + 12 * Math.log2(freq / 440);
export const noteName = (midi: number) => NAMES[((Math.round(midi) % 12) + 12) % 12];
export const noteNameWithOctave = (midi: number) =>
  `${noteName(midi)}${Math.floor(Math.round(midi) / 12) - 1}`;

export function rms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

const MIN_FREQ = 70; // below low E (82 Hz), with room to tune up to it
const MAX_FREQ = 1400; // above the 20th fret of the high E string

/** Single-pitch detection using the YIN algorithm. Returns null when no clear pitch is present. */
export function detectPitch(
  samples: Float32Array,
  sampleRate: number,
  threshold = 0.15,
  ringingThreshold = 0.4,
): number | null {
  const maxLag = Math.min(Math.ceil(sampleRate / MIN_FREQ), samples.length >> 1);
  const minLag = Math.max(2, Math.floor(sampleRate / MAX_FREQ));
  const size = samples.length - maxLag;
  const cmnd = new Float32Array(maxLag);
  cmnd[0] = 1;
  let running = 0;
  for (let lag = 1; lag < maxLag; lag++) {
    let diff = 0;
    for (let i = 0; i < size; i++) {
      const d = samples[i] - samples[i + lag];
      diff += d * d;
    }
    running += diff;
    cmnd[lag] = running > 0 ? (diff * lag) / running : 1;
  }

  const firstBelow = (limit: number) => {
    let i = minLag;
    while (i < maxLag && cmnd[i] >= limit) i++;
    return i;
  };
  // Earlier notes still ringing make the signal less periodic, so try again more loosely.
  let lag = firstBelow(threshold);
  if (lag >= maxLag) lag = firstBelow(ringingThreshold);
  if (lag >= maxLag) return null;
  while (lag + 1 < maxLag && cmnd[lag + 1] < cmnd[lag]) lag++;

  // Parabolic interpolation for a period between samples.
  let period = lag;
  if (lag + 1 < maxLag) {
    const a = cmnd[lag - 1];
    const b = cmnd[lag];
    const c = cmnd[lag + 1];
    const denom = a - 2 * b + c;
    if (denom !== 0) period += (a - c) / (2 * denom);
  }
  return sampleRate / period;
}
