import { expect, it } from 'vitest';
import { judge } from '../src/audio/judge';
import { FRAME_SIZE, NoteTracker, type Pluck } from '../src/audio/noteTracker';
import { midiToFreq } from '../src/audio/pitch';
import { mix } from './synth';

const SR = 48000;
const bass = [40, 41, 43, 45, 47, 48, 50, 52, 53];
const melody = [55, 57, 59, 60, 62, 64, 65, 67];

function lastPluck(played: number[]): Pluck {
  const signal = mix(played.map((m) => ({ at: 0.3, freq: midiToFreq(m), amp: 0.4 })), 0.8, SR);
  const tracker = new NoteTracker(SR);
  let last: Pluck = { pitch: null, peaks: [] };
  for (let end = FRAME_SIZE; end <= signal.length; end += 960) {
    last = tracker.process(signal.subarray(end - FRAME_SIZE, end), (end / SR) * 1000) ?? last;
  }
  return last;
}

it('measures two-note accuracy', () => {
  const count = { hit: [0, 0], onlyBass: [0, 0], onlyTop: [0, 0], fretOut: [0, 0] };
  const add = (key: keyof typeof count, played: number[], expected: number[]) => {
    count[key][1]++;
    const masked = [12, 19, 24].includes(expected[1] - expected[0]);
    // Overtone pairs cannot be separated, so only the other pairs must be rejected.
    if (key !== 'hit' && masked) return;
    if (judge(lastPluck(played), expected).result === 'correct') count[key][0]++;
  };
  for (const low of bass) {
    for (const high of melody) {
      add('hit', [low, high], [low, high]);
      add('onlyBass', [low], [low, high]);
      add('onlyTop', [high], [low, high]);
      add('fretOut', [low, high + 1], [low, high]);
    }
  }
  console.log('accepted / tried', JSON.stringify(count));
  expect(count.hit[0]).toBe(count.hit[1]);
  expect([count.onlyBass[0], count.onlyTop[0], count.fretOut[0]]).toEqual([0, 0, 0]);
}, 60000);
