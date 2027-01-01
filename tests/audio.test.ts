import { describe, expect, it } from 'vitest';
import { judge } from '../src/audio/judge';
import { FRAME_SIZE, NoteTracker, type Pluck } from '../src/audio/noteTracker';
import { detectPitch, freqToMidi, midiToFreq } from '../src/audio/pitch';
import { mix, pluck } from './synth';

const SR = 48000;

function plucks(signal: Float32Array) {
  const tracker = new NoteTracker(SR);
  const found: Pluck[] = [];
  const hop = SR * 0.02;
  for (let end = FRAME_SIZE; end <= signal.length; end += hop) {
    const pluck = tracker.process(signal.subarray(end - FRAME_SIZE, end), (end / SR) * 1000);
    if (pluck) found.push(pluck);
  }
  return found;
}

const track = (signal: Float32Array) =>
  plucks(signal).map((p) => (p.pitch === null ? null : Math.round(p.pitch)));

describe('detectPitch', () => {
  it.each([40, 45, 50, 55, 59, 64, 72, 76])('finds MIDI %i within 20 cents', (midi) => {
    const signal = pluck(midiToFreq(midi), 0.5, SR);
    const freq = detectPitch(signal.subarray(SR * 0.1, SR * 0.1 + 4096), SR);
    expect(freq).not.toBeNull();
    expect(Math.abs(freqToMidi(freq!) - midi)).toBeLessThan(0.2);
  });

  it('returns null for silence', () => {
    expect(detectPitch(new Float32Array(4096), SR)).toBeNull();
  });
});

describe('NoteTracker', () => {
  const notes = (list: number[], gap: number, amp?: number) =>
    mix(
      list.map((m, i) => ({ at: 0.3 + i * gap, freq: midiToFreq(m), amp })),
      0.3 + list.length * gap + 0.8,
      SR,
    );

  it('reports a ringing note once', () => {
    expect(track(notes([64], 2))).toEqual([64]);
  });

  it('reports each pluck of a repeated note', () => {
    expect(track(notes([64, 64, 64], 0.6))).toEqual([64, 64, 64]);
  });

  it('follows new notes while earlier ones still ring', () => {
    expect(track(notes([64, 65, 67, 60, 62], 0.5))).toEqual([64, 65, 67, 60, 62]);
  });

  it('hears the low strings', () => {
    expect(track(notes([40, 45, 50], 0.7))).toEqual([40, 45, 50]);
  });

  it('ignores room noise', () => {
    expect(track(mix([], 2, SR))).toEqual([]);
  });
});

describe('judging notes plucked together', () => {
  /** Plucks `played` while an earlier G and B ring on, and judges it against `expected`. */
  function verdict(played: number[], expected: number[]) {
    const signal = mix(
      [
        { at: 0.3, freq: midiToFreq(55), amp: 0.3 },
        { at: 0.3, freq: midiToFreq(59), amp: 0.3 },
        ...played.map((m, i) => ({ at: 1 + i * 0.012, freq: midiToFreq(m), amp: 0.4 })),
      ],
      1.6,
      SR,
    );
    return judge(plucks(signal).at(-1)!, expected);
  }

  it.each([
    [[48, 64]],
    [[43, 67]],
    [[45, 60]],
    [[50, 65]],
    [[48, 55, 64]],
    [[40, 56, 59]],
  ])('accepts %j', (notes) => {
    expect(verdict(notes, notes)).toMatchObject({ result: 'correct' });
  });

  it('accepts the same note and pair plucked again while still ringing', () => {
    for (const notes of [[64], [48, 64]]) {
      const signal = mix(
        [0.3, 0.8, 1.3].flatMap((at) =>
          notes.map((m) => ({ at, freq: midiToFreq(m), amp: 0.4, string: m })),
        ),
        1.9,
        SR,
      );
      const found = plucks(signal);
      expect(found).toHaveLength(3);
      expect(judge(found[0], notes).result).toBe('correct');
      for (const pluck of found.slice(1)) {
        expect(judge(pluck, notes, notes).result).toBe('correct');
      }
    }
  });

  it('still rejects a wrong note while the expected one rings', () => {
    for (const wrong of [62, 65, 45]) {
      const signal = mix(
        [
          { at: 0.3, freq: midiToFreq(64), amp: 0.4, string: 1 },
          { at: 0.8, freq: midiToFreq(wrong), amp: 0.4, string: 2 },
        ],
        1.4,
        SR,
      );
      expect(judge(plucks(signal)[1], [64], [64]).result).toBe('wrong');
    }
  });

  it('names the note that is missing', () => {
    expect(verdict([48], [48, 64])).toMatchObject({ result: 'wrong', missing: [64] });
    expect(verdict([64], [48, 64])).toMatchObject({ result: 'wrong', missing: [48] });
  });

  it('rejects a note one fret out', () => {
    expect(verdict([48, 65], [48, 64]).result).toBe('wrong');
    expect(verdict([49, 64], [48, 64]).result).toBe('wrong');
  });

  it('rejects a wrong single note', () => {
    expect(verdict([62], [64]).result).toBe('wrong');
    expect(verdict([45], [64]).result).toBe('wrong'); // 64 is an overtone of 45
  });
});
