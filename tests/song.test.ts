import * as alphaTab from '@coderline/alphatab';
import { describe, expect, it } from 'vitest';
import { DEMO_DUET_TEX, DEMO_TEX } from '../src/demo';
import { choosePosition } from '../src/fingering';
import { Session } from '../src/session';
import { buildSong, parseScore } from '../src/song';

const xml = (notes: string) =>
  new TextEncoder().encode(
    `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${notes}</measure></part></score-partwise>`,
  );
const note = (step: string, octave: number, extra = '') =>
  `<note>${extra}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><type>quarter</type></note>`;

describe('buildSong', () => {
  it('reads the demo melody', () => {
    const song = buildSong(alphaTab.importer.ScoreLoader.loadAlphaTex(DEMO_TEX), 0);
    expect(song.steps.slice(0, 8).map((s) => s.notes[0].midi)).toEqual([64, 64, 65, 67, 67, 65, 64, 62]);
    expect(song.steps[7]).toMatchObject({ bar: 2, notes: [{ string: 2, fret: 3 }] });
    expect(song.steps).toHaveLength(30);
    expect(song.warnings).toEqual([]);
  });

  it('groups the bass demo into pairs the microphone can separate', () => {
    const song = buildSong(alphaTab.importer.ScoreLoader.loadAlphaTex(DEMO_DUET_TEX), 0);
    expect(song.steps[0].notes.map((n) => n.midi)).toEqual([64, 48]);
    expect(song.steps.filter((s) => s.notes.length === 2)).toHaveLength(5);
    expect(song.warnings).toEqual([]);
  });

  it('reads a Guitar Pro file', () => {
    const settings = new alphaTab.Settings();
    const source = alphaTab.importer.ScoreLoader.loadAlphaTex(DEMO_TEX, settings);
    const gp = new alphaTab.exporter.Gp7Exporter().export(source, settings);
    const song = buildSong(parseScore(gp), 0);
    expect(song.steps).toHaveLength(30);
    expect(song.steps[7].notes[0]).toMatchObject({ midi: 62, string: 2, fret: 3 });
  });

  it('adds tab positions to MusicXML without them', () => {
    const song = buildSong(parseScore(xml(note('E', 4) + note('C', 5) + note('E', 2))), 0);
    expect(song.steps.map(({ notes: [n] }) => [n.midi, n.string, n.fret])).toEqual([
      [64, 1, 0],
      [72, 1, 8],
      [40, 6, 0],
    ]);
  });

  it('can play an octave lower', () => {
    const song = buildSong(parseScore(xml(note('C', 5))), 0, true);
    expect(song.steps[0].notes[0]).toMatchObject({ midi: 60, string: 2, fret: 1 });
  });

  it('keeps a chord together and drops notes below the guitar', () => {
    const song = buildSong(
      parseScore(xml(note('C', 4) + note('E', 4, '<chord/>') + note('C', 2))),
      0,
    );
    expect(song.steps.map((s) => s.notes.map((n) => n.midi))).toEqual([[64, 60]]);
    expect(song.warnings).toHaveLength(1);
  });
});

describe('choosePosition', () => {
  it('prefers open position', () => {
    expect(choosePosition(60, 1)).toEqual({ string: 2, fret: 1 });
  });
  it('rejects notes off the neck', () => {
    expect(choosePosition(39, 1)).toBeNull();
  });
});

describe('Session', () => {
  it('waits for the right note and scores first-time hits', () => {
    const s = new Session([[64], [65], [67, 48]]);
    expect(s.accuracy()).toBeNull();
    s.attempt(true);
    s.attempt(false);
    expect(s.index).toBe(1);
    s.attempt(true);
    s.skip();
    expect(s.done).toBe(true);
    expect(s.accuracy()).toBeCloseTo(1 / 3);
    expect(s.missed()).toEqual([1, 2]);
  });

  it('forgets a note when going back to it', () => {
    const s = new Session([[64]]);
    s.attempt(false);
    s.attempt(true);
    s.back();
    expect(s.wrong[0]).toBe(0);
    expect(s.outcome[0]).toBeNull();
  });
});
