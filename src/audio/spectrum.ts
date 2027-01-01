/** One partial that the latest pluck added to the sound. */
export interface Peak {
  freq: number;
  amp: number;
}

const FFT_SIZE = 16384;
/** Partials weaker than this, relative to the strongest new one, are treated as noise. */
const FLOOR = 0.03;

/** Hann-windowed magnitude spectrum, zero-padded for finer peak positions. */
export function magnitudes(samples: Float32Array): Float32Array {
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const n = Math.min(samples.length, FFT_SIZE);
  for (let i = 0; i < n; i++) re[i] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  const out = new Float32Array(FFT_SIZE / 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(re[i], im[i]);
  return out;
}

/** Peaks that are louder after the pluck than before it. */
export function newPeaks(after: Float32Array, before: Float32Array, sampleRate: number): Peak[] {
  const width = sampleRate / FFT_SIZE;
  const first = Math.ceil(70 / width);
  const last = Math.min(Math.floor(5000 / width), after.length - 3);
  const found: Peak[] = [];
  for (let i = first; i <= last; i++) {
    const a = after[i - 1];
    const b = after[i];
    const c = after[i + 1];
    if (b <= a || b < c) continue;
    const old = Math.max(before[i - 2], before[i - 1], before[i], before[i + 1], before[i + 2]);
    const amp = b - old;
    if (amp <= 0) continue;
    const denom = a - 2 * b + c;
    const offset = denom === 0 ? 0 : (a - c) / (2 * denom);
    found.push({ freq: (i + offset) * width, amp });
  }
  const loudest = Math.max(0, ...found.map((p) => p.amp));
  return found.filter((p) => p.amp >= loudest * FLOOR);
}

/** In-place radix-2 FFT. */
function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const step = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const wr = Math.cos(step * k);
      const wi = Math.sin(step * k);
      for (let i = k; i < n; i += len) {
        const j = i + len / 2;
        const tr = re[j] * wr - im[j] * wi;
        const ti = re[j] * wi + im[j] * wr;
        re[j] = re[i] - tr;
        im[j] = im[i] - ti;
        re[i] += tr;
        im[i] += ti;
      }
    }
  }
}
