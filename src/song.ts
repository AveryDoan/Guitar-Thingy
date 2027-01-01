import * as alphaTab from '@coderline/alphatab';
import { choosePosition, STANDARD_TUNING } from './fingering';

export interface PracticeNote {
  midi: number;
  string: number; // 1 = high E
  fret: number;
  beat: alphaTab.model.Beat;
  note: alphaTab.model.Note;
}

/** Notes that are plucked together, highest first. */
export interface Step {
  bar: number; // 1-based
  notes: PracticeNote[];
}

export interface Song {
  score: alphaTab.model.Score;
  trackIndex: number;
  steps: Step[];
  warnings: string[];
}

export function parseScore(data: Uint8Array): alphaTab.model.Score {
  return alphaTab.importer.ScoreLoader.loadScoreFromBytes(data, new alphaTab.Settings());
}

export function playableTracks(score: alphaTab.model.Score): number[] {
  return score.tracks
    .map((track, i) => (track.staves.some((s) => !s.isPercussion) ? i : -1))
    .filter((i) => i >= 0);
}

/**
 * Reads the notes to practise from one track, in written order.
 * Adds tab positions to files that have none. This changes `score`, so pass a freshly parsed one.
 */
export function buildSong(
  score: alphaTab.model.Score,
  trackIndex: number,
  octaveDown = false,
): Song {
  const staff = score.tracks[trackIndex].staves.find((s) => !s.isPercussion);
  if (!staff) throw new Error('That track has no pitched notes. Choose another track.');

  const needsTab = !staff.isStringed;
  if (needsTab) {
    // alphaTab lists tunings from the high string down, like STANDARD_TUNING.
    staff.stringTuning.tunings = [...STANDARD_TUNING];
  }
  staff.showTablature = true;
  staff.showStandardNotation = false;

  const steps: Step[] = [];
  const warnings = new Set<string>();
  let hand = 1;

  for (const bar of staff.bars) {
    for (const voice of bar.voices) {
      for (const beat of voice.beats) {
        if (needsTab) {
          const used = new Set<number>();
          for (const note of [...beat.notes].sort((a, b) => b.realValue - a.realValue)) {
            const midi = note.octave * 12 + note.tone - (octaveDown ? 12 : 0);
            const pos = choosePosition(midi, hand);
            if (!pos || used.has(pos.string)) {
              warnings.add('Some notes do not fit on the guitar and were left out.');
              beat.removeNote(note);
              continue;
            }
            used.add(pos.string);
            note.octave = -1;
            note.tone = -1;
            // alphaTab numbers strings from the low E upwards.
            note.string = 7 - pos.string;
            note.fret = pos.fret;
            beat.noteStringLookup.set(note.string, note);
            if (pos.fret > 0) hand = pos.fret;
          }
        }
      }
    }
  }

  // Bars are read in time order across voices; notes starting together form one step.
  for (const bar of staff.bars) {
    const byStart = new Map<number, PracticeNote[]>();
    for (const voice of bar.voices) {
      for (const beat of voice.beats) {
        if (beat.graceType !== alphaTab.model.GraceType.None) continue;
        for (const note of beat.notes) {
          if (note.isTieDestination || note.isDead) continue;
          const start = beat.playbackStart;
          const together = byStart.get(start) ?? [];
          byStart.set(start, together);
          together.push({
            midi: note.realValue,
            string: staff.tuning.length + 1 - note.string,
            fret: note.fret,
            beat,
            note,
          });
        }
      }
    }
    for (const [, notes] of [...byStart.entries()].sort((a, b) => a[0] - b[0])) {
      steps.push({ bar: bar.index + 1, notes: notes.sort((a, b) => b.midi - a.midi) });
    }
  }

  if (steps.length === 0) throw new Error('No notes found in that track. Choose another file or track.');
  // 12, 19 and 24 semitones: the higher note matches an overtone of the lower one.
  const masked = steps.some(({ notes }) =>
    notes.some((high) => notes.some((low) => [12, 19, 24].includes(high.midi - low.midi))),
  );
  if (masked) {
    warnings.add(
      'Some notes played together are an octave or more apart in a way the microphone cannot separate. Check the higher note yourself.',
    );
  }
  if (staff.tuning.join() !== STANDARD_TUNING.join()) {
    warnings.add('This song uses a different tuning from the tuner (E A D G B E).');
  }
  if (staff.capo > 0) warnings.add(`Put a capo on fret ${staff.capo}.`);
  if (score.masterBars.some((b) => b.isRepeatStart || b.isRepeatEnd)) {
    warnings.add('Repeats are not followed yet. Each bar is practised once.');
  }
  return { score, trackIndex, steps, warnings: [...warnings] };
}
