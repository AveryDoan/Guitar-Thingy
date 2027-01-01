/** Karplus-Strong plucked string: a rough stand-in for a real guitar. */
export function pluck(freq: number, seconds: number, sampleRate: number, amp = 0.5, seed = 1) {
  const period = sampleRate / freq - 0.5; // the two-point average adds half a sample
  const out = new Float32Array(Math.floor(seconds * sampleRate));
  let state = seed;
  const noise = () => {
    state = (state * 16807) % 2147483647;
    return (state / 2147483647) * 2 - 1;
  };
  const len = Math.ceil(period) + 2;
  let prev = 0;
  for (let i = 0; i < len && i < out.length; i++) {
    const n = noise();
    out[i] = amp * 0.5 * (n + prev);
    prev = n;
  }
  const whole = Math.floor(period);
  const frac = period - whole;
  const read = (i: number) => (i < 0 ? 0 : out[i]);
  const delayed = (i: number) => read(i - whole) * (1 - frac) + read(i - whole - 1) * frac;
  for (let i = len; i < out.length; i++) out[i] = 0.498 * (delayed(i) + delayed(i - 1));
  return out;
}

/**
 * Mixes plucks at the given start times into one signal with a little room noise.
 * Plucking a `string` again stops what it was playing, as on a real guitar.
 */
export function mix(
  events: { at: number; freq: number; amp?: number; string?: number }[],
  seconds: number,
  sampleRate: number,
) {
  const out = new Float32Array(Math.floor(seconds * sampleRate));
  let state = 7;
  for (let i = 0; i < out.length; i++) {
    state = (state * 16807) % 2147483647;
    out[i] = ((state / 2147483647) * 2 - 1) * 0.0005;
  }
  events.forEach((e, n) => {
    const start = Math.floor(e.at * sampleRate);
    const tone = pluck(e.freq, Math.min(2, seconds - e.at), sampleRate, e.amp ?? 0.5, n + 3);
    const again = events.find((o) => e.string !== undefined && o.string === e.string && o.at > e.at + 0.05);
    const stop = again ? Math.floor(again.at * sampleRate) : out.length;
    const fade = Math.floor(sampleRate * 0.01);
    for (let i = 0; i < tone.length && start + i < stop; i++) {
      out[start + i] += tone[i] * Math.min(1, (stop - start - i) / fade);
    }
  });
  return out;
}
