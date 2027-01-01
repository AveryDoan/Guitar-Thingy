/** Open-string MIDI pitches in standard tuning, string 1 (high E) to string 6 (low E). */
export const STANDARD_TUNING = [64, 59, 55, 50, 45, 40];
const MAX_FRET = 19;

export interface Position {
  string: number; // 1 = high E
  fret: number;
}

/** Picks an easy place to play a pitch, staying near the previous fretting-hand position. */
export function choosePosition(midi: number, handFret: number): Position | null {
  let best: Position | null = null;
  let bestCost = Infinity;
  STANDARD_TUNING.forEach((open, i) => {
    const fret = midi - open;
    if (fret < 0 || fret > MAX_FRET) return;
    const reach = fret === 0 ? 0 : Math.abs(fret - handFret);
    const cost = fret + reach * 0.5;
    if (cost < bestCost) {
      bestCost = cost;
      best = { string: i + 1, fret };
    }
  });
  return best;
}
